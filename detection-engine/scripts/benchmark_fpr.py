"""
detection-engine/scripts/benchmark_fpr.py
==========================================
Task 2.1 — Per-Class False Positive Rate Benchmarking (GPU-accelerated batch)

Bypasses the per-event MLDetector.predict() loop.
Runs the full benign subset of X_test.parquet through the stacked ensemble
in a SINGLE BATCH PER MODEL, taking full advantage of GPU (XGBoost + TabNet).

Pipeline (mirrors _predict_network exactly):
  1. RF.predict_proba(X)         — CPU batch  (1 call, not N)
  2. XGB.predict_proba(X)        — CUDA       (automatic)
  3. TabNet.predict_proba(X)     — CUDA       (PyTorch)
  4. Stack meta features  →  calibrator.predict_proba(X_meta)
  5. apply_thresholds            — vectorised numpy

FPR_class = rows where predicted class == cls AND true label == Benign
          / total benign rows

Usage (from detection-engine/ directory):
    python scripts/benchmark_fpr.py
"""

from __future__ import annotations

import json
import pathlib
import sys
import time
import warnings

warnings.filterwarnings("ignore", category=UserWarning, module="sklearn")
warnings.filterwarnings("ignore", category=UserWarning, module="pytorch_tabnet")
warnings.filterwarnings("ignore", category=UserWarning, module="xgboost")

_SCRIPT_DIR  = pathlib.Path(__file__).resolve().parent
_ENGINE_ROOT = _SCRIPT_DIR.parent
sys.path.insert(0, str(_ENGINE_ROOT / "src"))
sys.path.insert(0, str(_ENGINE_ROOT / "ml_v3" / "network"))  # for network.src.*

import joblib
import numpy as np
import pandas as pd


def main() -> None:
    print("=" * 60)
    print("Task 2.1 - Per-Class Network FPR Benchmark (GPU batch)")
    print("=" * 60)

    _NET_DATA   = _ENGINE_ROOT / "ml_v3" / "data"    / "network"
    _NET_MODELS = _ENGINE_ROOT / "ml_v3" / "models"  / "network"

    # ── 1. Load feature matrix + labels ───────────────────────────────────────
    print("\n[1/6] Loading test split from parquet...")
    X_test = pd.read_parquet(_NET_DATA / "X_test.parquet")
    y_test = pd.read_parquet(_NET_DATA / "y_test.parquet").squeeze()
    le     = joblib.load(_NET_DATA / "network_label_encoder.joblib")

    class_names = list(le.classes_)
    y_str = pd.Series(le.inverse_transform(y_test.astype(int)), index=y_test.index)

    benign_mask = y_str == "Benign"
    X_benign    = X_test[benign_mask].reset_index(drop=True).values.astype(np.float32)
    n_benign    = len(X_benign)
    print(f"      Total test rows : {len(X_test):,}")
    print(f"      Benign rows     : {n_benign:,}")

    # ── 2. Load models ────────────────────────────────────────────────────────
    print("\n[2/6] Loading models...")
    t0 = time.perf_counter()
    rf        = joblib.load(_NET_MODELS / "network_rf.joblib")
    xgb       = joblib.load(_NET_MODELS / "network_xgb.joblib")
    calibrator = joblib.load(_NET_MODELS / "network_calibrator.joblib")
    with open(_NET_MODELS / "network_metadata.json")  as f: meta       = json.load(f)
    with open(_NET_MODELS / "network_thresholds.json") as f: thresholds = json.load(f)

    try:
        from pytorch_tabnet.tab_model import TabNetClassifier
        tabnet = TabNetClassifier()
        tabnet.load_model(str(_NET_MODELS / "network_tabnet.zip"))
        has_tabnet = True
        print("      TabNet loaded (CUDA)")
    except Exception as e:
        tabnet     = None
        has_tabnet = False
        print(f"      TabNet skipped: {e}")

    print(f"      Models loaded in {time.perf_counter()-t0:.1f}s")

    # ── 3. RF batch inference (CPU) ───────────────────────────────────────────
    print(f"\n[3/6] RF.predict_proba on {n_benign:,} rows (CPU batch)...")
    t0 = time.perf_counter()
    rf_proba = rf.predict_proba(X_benign)          # (N, n_classes)
    print(f"      Done in {time.perf_counter()-t0:.1f}s  shape={rf_proba.shape}")

    # ── 4. XGBoost batch inference (CUDA) ─────────────────────────────────────
    print(f"\n[4/6] XGBoost.predict_proba on {n_benign:,} rows (GPU)...")
    t0 = time.perf_counter()
    try:
        import xgboost as xgb_lib
        dmatrix   = xgb_lib.DMatrix(X_benign)
        xgb_raw   = xgb.get_booster().predict(dmatrix, output_margin=False)
        # XGB booster returns (N, n_classes) raw probabilities for multi-class
        if xgb_raw.ndim == 1:
            # Might be binary — reshape
            xgb_proba = np.column_stack([1 - xgb_raw, xgb_raw])
        else:
            xgb_proba = xgb_raw
        print(f"      Done in {time.perf_counter()-t0:.1f}s  shape={xgb_proba.shape}")
    except Exception as e:
        print(f"      XGBoost DMatrix failed ({e}), falling back to predict_proba...")
        xgb_proba = xgb.predict_proba(X_benign)
        print(f"      Done in {time.perf_counter()-t0:.1f}s  shape={xgb_proba.shape}")

    # ── 5. TabNet batch inference (CUDA) ──────────────────────────────────────
    if has_tabnet:
        print(f"\n[5/6] TabNet.predict_proba on {n_benign:,} rows (GPU)...")
        t0 = time.perf_counter()
        try:
            tabnet_proba = tabnet.predict_proba(X_benign)
            print(f"      Done in {time.perf_counter()-t0:.1f}s  shape={tabnet_proba.shape}")
        except Exception as e:
            print(f"      TabNet inference failed: {e}  — using zero placeholder")
            tabnet_proba = np.zeros((n_benign, len(class_names)), dtype=np.float32)
    else:
        print("\n[5/6] TabNet skipped — using zero placeholder.")
        tabnet_proba = np.zeros((n_benign, len(class_names)), dtype=np.float32)

    # ── 6. Stack meta features and calibrate ──────────────────────────────────
    print("\n[6/6] Stacking meta features -> calibrator -> thresholds...")

    # Align column counts (guard against class-count mismatches)
    n_cls = len(class_names)
    def _pad(arr, ncols):
        if arr.shape[1] == ncols:
            return arr
        out = np.zeros((arr.shape[0], ncols), dtype=np.float32)
        out[:, :arr.shape[1]] = arr[:, :ncols]
        return out

    rf_proba     = _pad(rf_proba,     n_cls)
    xgb_proba    = _pad(xgb_proba,    n_cls)
    tabnet_proba = _pad(tabnet_proba, n_cls)

    X_meta = np.hstack([rf_proba, xgb_proba, tabnet_proba])   # (N, 3*n_cls)

    # Calibrator is a PlattCalibrator wrapping CalibratedClassifierCV
    cal_proba = calibrator.predict_proba(X_meta)               # (N, n_cls)

    # Apply per-class thresholds (vectorised)
    # For each row: suppress Benign column, find argmax of attack classes, check threshold
    benign_idx = class_names.index("Benign")
    non_benign = [i for i in range(n_cls) if i != benign_idx]

    attack_proba = cal_proba[:, non_benign]                    # (N, n_cls-1)
    top_attack_idx = np.argmax(attack_proba, axis=1)           # index into non_benign list
    top_attack_cls_idx = np.array([non_benign[i] for i in top_attack_idx])
    top_attack_prob    = attack_proba[np.arange(n_benign), top_attack_idx]

    # Apply threshold: a prediction fires only if prob >= class threshold
    predicted_cls = np.full(n_benign, "Benign", dtype=object)
    for i in range(n_benign):
        cls  = class_names[top_attack_cls_idx[i]]
        prob = float(top_attack_prob[i])
        thr  = thresholds.get(cls, 0.5)
        if prob >= thr:
            predicted_cls[i] = cls

    # ── Compute FPR per class ─────────────────────────────────────────────────
    fp_total  = int(np.sum(predicted_cls != "Benign"))
    overall_fpr = fp_total / n_benign if n_benign else 0.0

    print(f"\n      Total benign events   : {n_benign:,}")
    print(f"      Total false positives : {fp_total:,}")
    print(f"      Overall FPR           : {overall_fpr*100:.2f}%\n")

    print(f"{'Class':<20} {'FP Count':>10} {'FPR (%)':>10}  Flag")
    print("-" * 50)

    fpr_table = []
    for cls in sorted(class_names):
        if cls == "Benign":
            continue
        count = int(np.sum(predicted_cls == cls))
        fpr   = count / n_benign if n_benign else 0.0
        flag  = "  !" if fpr > 0.05 else ""
        print(f"{cls:<20} {count:>10} {fpr*100:>9.2f}%{flag}")
        fpr_table.append({
            "class":        cls,
            "fp_count":     count,
            "fpr":          round(fpr, 6),
            "fpr_pct":      round(fpr * 100, 4),
            "exceeds_5pct": fpr > 0.05,
        })

    print("-" * 50)
    print(f"{'OVERALL':<20} {fp_total:>10} {overall_fpr*100:>9.2f}%")

    # ── Save JSON ─────────────────────────────────────────────────────────────
    out = {
        "n_benign_events": n_benign,
        "total_fp":        fp_total,
        "overall_fpr":     round(overall_fpr, 6),
        "overall_fpr_pct": round(overall_fpr * 100, 4),
        "per_class":       fpr_table,
        "method":          "batch_gpu — RF(CPU)+XGB(CUDA)+TabNet(CUDA) single batch call",
    }
    out_path = _SCRIPT_DIR / "benchmark_fpr_results.json"
    with open(out_path, "w") as f:
        json.dump(out, f, indent=2)
    print(f"\nResults saved to: {out_path}")


if __name__ == "__main__":
    main()
