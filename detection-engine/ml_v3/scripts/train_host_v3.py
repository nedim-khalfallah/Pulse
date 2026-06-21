"""
detection-engine/ml_v3/scripts/train_host_v3.py
================================================
Tier 3 retrain: host two-stage pipeline V3.

Runs full feature engineering (including new Tier 3 features:
  parent_is_cmd, parent_is_shell, parent_child_mismatch,
  ancestry_depth, has_remote_ip_in_cmdline, is_remote_tool)
then trains Stage-1 (XGBoost binary, CUDA) + Stage-2 (XGBoost
multi-class, CUDA), calibrates, tunes thresholds, and saves artefacts.

Usage (from detection-engine/ directory):
    python ml_v3/scripts/train_host_v3.py
"""
from __future__ import annotations

import json
import logging
import pathlib
import sys
import time

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s  %(levelname)-7s  %(name)s  %(message)s",
    datefmt="%H:%M:%S",
)
logger = logging.getLogger("train_host_v3")

# ── path setup ────────────────────────────────────────────────────────────────
_SCRIPT_DIR  = pathlib.Path(__file__).resolve().parent
_ML_V3_ROOT  = _SCRIPT_DIR.parent
_ENGINE_ROOT = _ML_V3_ROOT.parent

for _p in [str(_ENGINE_ROOT), str(_ML_V3_ROOT), str(_ML_V3_ROOT / "network"), str(_ML_V3_ROOT / "host")]:
    if _p not in sys.path:
        sys.path.insert(0, _p)

import joblib
import numpy as np

from host.src.feature_engineering import build_feature_matrix
from host.src.models import (
    HostStage1Model, HostStage2Direct, save_all_models,
)
from host.src.calibration import PlattCalibrator
from host.src.threshold   import (
    find_binary_threshold, find_per_class_thresholds, apply_thresholds,
)
from host.src.evaluation import full_evaluation


def main():
    t_total = time.perf_counter()
    logger.info("=" * 60)
    logger.info("Host V3 Tier 3 Retrain")
    logger.info("=" * 60)

    data_dir   = _ML_V3_ROOT / "data"   / "host"
    models_dir = _ML_V3_ROOT / "models" / "host"

    # ── 1. Feature engineering ────────────────────────────────────────────────
    logger.info("[1/5] Running feature engineering (includes Tier 3 features)...")
    t0 = time.perf_counter()
    (X_train, X_val, X_test,
     y_train, y_val, y_test,
     feature_names, le_bin, le_mc) = build_feature_matrix(out_dir=data_dir)
    logger.info("      Feature eng done in %.0fs  features=%d  train=%d  val=%d  test=%d",
                time.perf_counter()-t0, len(feature_names),
                len(X_train), len(X_val), len(X_test))

    y_train_mc  = y_train["label"].values
    y_val_mc    = y_val["label"].values
    y_test_mc   = y_test["label"].values
    y_train_bin = y_train["is_malicious"].values
    y_val_bin   = y_val["is_malicious"].values

    # ── 2. Stage-1 (binary) ───────────────────────────────────────────────────
    logger.info("[2/5] Stage 1 — XGBoost binary (Benign vs Malicious) on CUDA...")
    t0 = time.perf_counter()
    s1 = HostStage1Model()
    s1.fit(X_train.values, y_train_bin, X_val=X_val.values, y_val=y_val_bin)
    logger.info("      Stage 1 done in %.0fs", time.perf_counter()-t0)

    # Stage-1 Platt calibration + threshold
    s1_cal = PlattCalibrator()
    s1_cal.fit(s1.model, X_val.values, y_val_bin)
    s1_val_proba = s1_cal.predict_proba(X_val.values)[:, 1]
    best_thr = find_binary_threshold(y_val_bin, s1_val_proba)
    logger.info("      Stage 1 threshold: %.4f", best_thr)

    # ── 3. Stage-2 (multi-class) ──────────────────────────────────────────────
    logger.info("[3/5] Stage 2 — XGBoost multi-class on CUDA (malicious events only)...")
    t0 = time.perf_counter()

    # Filter to malicious-only rows for Stage 2
    mal_train_mask = y_train_bin == 1
    mal_val_mask   = y_val_bin   == 1
    X_train_mal = X_train.values[mal_train_mask]
    y_train_mal = y_train_mc[mal_train_mask]
    X_val_mal   = X_val.values[mal_val_mask]
    y_val_mal   = y_val_mc[mal_val_mask]

    # Remap labels to 0-based contiguous for Stage-2
    unique_mal_labels = np.unique(y_train_mal)
    label_remap = {old: new for new, old in enumerate(unique_mal_labels)}
    y_train_mal_r = np.array([label_remap[l] for l in y_train_mal])
    y_val_mal_r   = np.array([label_remap.get(l, 0) for l in y_val_mal])
    n_classes_s2  = len(unique_mal_labels)
    stage2_class_names = [le_mc.classes_[i] for i in unique_mal_labels]

    s2 = HostStage2Direct()
    s2.model.set_params(num_class=n_classes_s2)
    s2.fit(X_train_mal, y_train_mal_r, X_val=X_val_mal, y_val=y_val_mal_r)
    logger.info("      Stage 2 done in %.0fs  classes=%d", time.perf_counter()-t0, n_classes_s2)

    # ── 4. Calibration + threshold tuning ─────────────────────────────────────
    logger.info("[4/5] Calibrating Stage 2 on val set + tuning thresholds...")
    s2_cal = PlattCalibrator()
    s2_cal.fit(s2.model, X_val_mal, y_val_mal_r)
    cal_val_proba = s2_cal.predict_proba(X_val_mal)
    thresholds = find_per_class_thresholds(y_val_mal_r, cal_val_proba, stage2_class_names)
    logger.info("      Thresholds: %s", thresholds)

    # ── 5. Save artefacts ─────────────────────────────────────────────────────
    logger.info("[5/5] Saving artefacts to %s ...", models_dir)
    save_all_models(s1, out_dir=models_dir, stage2_direct=s2)

    s1_dir = models_dir / "stage1"
    s2_dir = models_dir / "stage2"
    s1_dir.mkdir(parents=True, exist_ok=True)
    s2_dir.mkdir(parents=True, exist_ok=True)

    joblib.dump(s1_cal, s1_dir / "host_stage1_calibrator.joblib")
    joblib.dump(s2_cal, s2_dir / "host_stage2_calibrator.joblib")

    import json
    with open(s2_dir / "host_stage2_thresholds.json", "w") as f:
        json.dump(thresholds, f, indent=2)
    with open(s2_dir / "stage2_class_names.json", "w") as f:
        json.dump(stage2_class_names, f, indent=2)
    with open(s1_dir / "stage1_threshold.json", "w") as f:
        json.dump({"threshold": best_thr}, f, indent=2)

    joblib.dump(le_mc,  data_dir / "host_label_encoder.joblib")
    joblib.dump(le_bin, data_dir / "host_binary_encoder.joblib")

    # ── Evaluation ───────────────────────────────────────────────────────────
    logger.info("Evaluating on test set...")
    s1_test_proba = s1_cal.predict_proba(X_test.values)[:, 1]
    mal_test_mask = s1_test_proba >= best_thr

    benign_label = le_mc.transform(["Benign"])[0]
    y_pred_full  = np.full(len(X_test), benign_label, dtype=int)

    if mal_test_mask.sum() > 0:
        X_test_mal   = X_test.values[mal_test_mask]
        s2_proba_cal = s2_cal.predict_proba(X_test_mal)
        s2_pred_local = apply_thresholds(s2_proba_cal, thresholds, stage2_class_names)
        s2_pred_full  = np.array([
            le_mc.transform([stage2_class_names[p]])[0] for p in s2_pred_local
        ])
        y_pred_full[mal_test_mask] = s2_pred_full

    full_evaluation(
        y_true=y_test_mc,
        y_pred=y_pred_full,
        class_names=le_mc.classes_,
        out_dir=_ML_V3_ROOT / "outputs" / "host",
    )

    logger.info("=" * 60)
    logger.info("Host V3 Tier 3 retrain COMPLETE in %.0fs", time.perf_counter()-t_total)
    logger.info("=" * 60)


if __name__ == "__main__":
    main()
