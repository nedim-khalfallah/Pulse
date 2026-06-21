"""
detection-engine/ml_v3/scripts/train_network_v3.py
====================================================
Tier 3 retrain: network stacked ensemble pipeline V3.

Runs full feature engineering (including new Tier 3 features:
  byte_entropy, payload_ratio, uri_length_proxy, query_string_length_proxy,
  pkt_len_cv) then trains RF + XGB(CUDA) + TabNet(CUDA) base models,
generates OOF meta-features, trains LightGBM meta-learner, Platt-calibrates,
tunes per-class thresholds on PR curves, and saves all artefacts.

Usage (from detection-engine/ directory):
    python -m ml_v3.scripts.train_network_v3
    OR
    python ml_v3/scripts/train_network_v3.py
"""
from __future__ import annotations

import logging
import pathlib
import sys
import time

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s  %(levelname)-7s  %(name)s  %(message)s",
    datefmt="%H:%M:%S",
)
logger = logging.getLogger("train_network_v3")

# ── path setup ────────────────────────────────────────────────────────────────
_SCRIPT_DIR  = pathlib.Path(__file__).resolve().parent
_ML_V3_ROOT  = _SCRIPT_DIR.parent
_ENGINE_ROOT = _ML_V3_ROOT.parent

for _p in [str(_ENGINE_ROOT), str(_ML_V3_ROOT), str(_ML_V3_ROOT / "network"), str(_ML_V3_ROOT / "host")]:
    if _p not in sys.path:
        sys.path.insert(0, _p)

from network.src.feature_engineering import build_feature_matrix, load_processed
from network.src.balancing           import SmoteTomekBalancer
from network.src.models              import (
    NetworkRandomForest, NetworkXGBoost, NetworkTabNet,
    NetworkMetaLearner, generate_meta_features, save_all_models,
)
from network.src.calibration         import PlattCalibrator
from network.src.threshold           import find_per_class_thresholds
from network.src.evaluation          import evaluate_network, save_metadata


def main():
    t_total = time.perf_counter()
    logger.info("=" * 60)
    logger.info("Network V3 Tier 3 Retrain")
    logger.info("=" * 60)

    data_dir   = _ML_V3_ROOT / "data"   / "network"
    models_dir = _ML_V3_ROOT / "models" / "network"

    # ── 1. Feature engineering ────────────────────────────────────────────────
    logger.info("[1/7] Running feature engineering (top_k=40, includes Tier 3 features)...")
    t0 = time.perf_counter()
    X_train, X_val, X_test, y_train, y_val, y_test, features = build_feature_matrix(
        out_dir=data_dir,
        top_k=40,
        var_threshold=0.0001,
    )
    logger.info("      Feature eng done in %.0fs  features=%d  train=%d  val=%d  test=%d",
                time.perf_counter()-t0, len(features), len(X_train), len(X_val), len(X_test))

    n_classes = int(y_train.nunique())
    logger.info("      n_classes=%d", n_classes)

    # ── 2. Class balancing ────────────────────────────────────────────────────
    logger.info("[2/7] SMOTE-Tomek balancing (cap=30000)...")
    t0 = time.perf_counter()
    import joblib as jl
    le = jl.load(data_dir / "network_label_encoder.joblib")
    balancer = SmoteTomekBalancer(max_samples_per_class=30_000, label_encoder=le)
    X_bal, y_bal = balancer.fit_resample(X_train, y_train)
    logger.info("      Balanced shape: %s  (%.0fs)", X_bal.shape, time.perf_counter()-t0)

    # ── 3. Base models ────────────────────────────────────────────────────────
    logger.info("[3/7] Training base models (RF CPU + XGBoost CUDA + TabNet CUDA)...")
    rf     = NetworkRandomForest()
    xgb    = NetworkXGBoost(n_classes=n_classes)
    tabnet = None
    try:
        tabnet = NetworkTabNet(n_classes=n_classes)
        base_models = [rf, xgb, tabnet]
        logger.info("      TabNet: enabled (CUDA)")
    except ImportError as e:
        logger.warning("      TabNet skipped: %s", e)
        base_models = [rf, xgb]

    # ── 4. OOF meta-feature generation ───────────────────────────────────────
    logger.info("[4/7] Generating OOF meta-features (5-fold)...")
    t0 = time.perf_counter()
    X_meta_train, X_meta_val = generate_meta_features(
        base_models, X_bal, y_bal, n_splits=5,
        X_val=X_val.values, y_val=y_val.values,
    )
    logger.info("      OOF done in %.0fs  meta_shape=%s", time.perf_counter()-t0, X_meta_train.shape)

    # Retrain final base models on full balanced set for artefact saving
    logger.info("      Retraining final base models on full balanced set...")
    t0 = time.perf_counter()
    rf.fit(X_bal, y_bal)
    xgb.fit(X_bal.values, y_bal.values, X_val=X_val.values, y_val=y_val.values)
    if tabnet:
        tabnet.fit(X_bal.values, y_bal.values, X_val=X_val.values, y_val=y_val.values)
    logger.info("      Final base model fit done in %.0fs", time.perf_counter()-t0)

    # ── 5. Meta-learner ───────────────────────────────────────────────────────
    logger.info("[5/7] Training LightGBM meta-learner...")
    t0 = time.perf_counter()
    meta = NetworkMetaLearner()
    meta.fit(X_meta_train, y_bal.values)
    logger.info("      Meta-learner done in %.1fs", time.perf_counter()-t0)

    # ── 6. Platt calibration ──────────────────────────────────────────────────
    logger.info("[6/7] Platt calibration on val set...")
    t0 = time.perf_counter()
    cal = PlattCalibrator()
    cal.fit(meta, X_meta_val, y_val.values)
    logger.info("      Calibration done in %.1fs", time.perf_counter()-t0)

    # ── 7. Per-class threshold tuning ────────────────────────────────────────
    logger.info("[7/7] Tuning per-class thresholds on val set (PR-curve maximisation)...")
    import joblib as jl
    le = jl.load(data_dir / "network_label_encoder.joblib")
    thresholds = find_per_class_thresholds(
        cal,
        X_meta_val,
        y_val.values,
        class_names=list(le.classes_),
    )

    # ── Save artefacts ────────────────────────────────────────────────────────
    logger.info("Saving artefacts to %s ...", models_dir)
    import joblib, json
    save_all_models(rf, xgb, meta, out_dir=models_dir, tabnet=tabnet)
    joblib.dump(cal, models_dir / "network_calibrator.joblib")
    with open(models_dir / "network_thresholds.json", "w") as f:
        json.dump(thresholds, f, indent=2)

    # ── Evaluation ───────────────────────────────────────────────────────────
    logger.info("Running evaluation on test set...")
    import joblib as jl
    le = jl.load(data_dir / "network_label_encoder.joblib")

    # Build test meta-features via final base models
    X_test_arr = X_test.values
    n_models = len(base_models)
    X_meta_test = []
    for m in [rf, xgb] + ([tabnet] if tabnet else []):
        X_meta_test.append(m.predict_proba(X_test_arr))
    import numpy as np
    X_meta_test_arr = np.hstack(X_meta_test)
    cal_test_proba  = cal.predict_proba(X_meta_test_arr)

    report_dict, macro_f1, weighted_f1 = evaluate_network(
        calibrator=cal,
        thresholds=thresholds,
        X_test_meta=X_meta_test_arr,
        y_test=y_test.values,
        class_names=list(le.classes_),
        out_dir=models_dir,
    )

    save_metadata(
        feature_names=features,
        class_names=list(le.classes_),
        thresholds=thresholds,
        macro_f1=macro_f1,
        weighted_f1=weighted_f1,
        pipeline_version="v3",
        out_dir=models_dir,
    )

    logger.info("=" * 60)
    logger.info("Network V3 Tier 3 retrain COMPLETE in %.0fs", time.perf_counter()-t_total)
    logger.info("=" * 60)


if __name__ == "__main__":
    main()
