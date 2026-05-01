"""
Per-class F1 breakdown for both trained models.
Uses the parquet test sets to get a realistic picture of where macro-F1 is being lost.
"""
import json
import numpy as np
import pandas as pd
import joblib
from pathlib import Path
from sklearn.metrics import classification_report, f1_score

BASE = Path(".")

pipelines = [
    ("NETWORK", "data/network_test.parquet",  "models/network_metadata.json",
                "models/network_rf.joblib",    "models/network_xgb.joblib",
                "models/network_meta.joblib"),
    ("HOST",    "data/host_test.parquet",     "models/host_metadata.json",
                "models/host_rf.joblib",       "models/host_xgb.joblib",
                "models/host_meta.joblib"),
]

for name, test_p, meta_p, rf_p, xgb_p, meta_clf_p in pipelines:
    print(f"\n{'='*60}")
    print(f"  {name} PIPELINE — per-class breakdown")
    print(f"{'='*60}")

    try:
        te    = pd.read_parquet(BASE / test_p)
        meta  = json.load(open(BASE / meta_p))
        rf    = joblib.load(BASE / rf_p)
        xgb   = joblib.load(BASE / xgb_p)
        meta_clf = joblib.load(BASE / meta_clf_p)

        classes    = meta["classes"]
        feat_cols  = meta["features"]

        X_te = te[feat_cols].values.astype("float32")
        y_te = te["label"].values.astype(int)

        # Stack OOF proba for meta-learner input
        rf_proba  = rf.predict_proba(X_te)
        xgb_proba = xgb.predict_proba(X_te)
        X_meta    = np.hstack([rf_proba, xgb_proba])
        y_pred    = meta_clf.predict(X_meta)

        macro_f1 = f1_score(y_te, y_pred, average="macro")
        weighted_f1 = f1_score(y_te, y_pred, average="weighted")
        print(f"\n  Macro-F1    : {macro_f1:.4f}")
        print(f"  Weighted-F1 : {weighted_f1:.4f}")
        print()
        print(classification_report(y_te, y_pred, target_names=classes, digits=3))

        # Highlight classes with < 50 test samples (unreliable F1)
        unique, counts = np.unique(y_te, return_counts=True)
        rare = [(classes[c], n) for c, n in zip(unique, counts) if n < 50]
        if rare:
            print("  NOTE — classes with <50 test samples (F1 unreliable):")
            for cname, n in rare:
                print(f"    {cname}: {n} samples")

    except Exception as e:
        print(f"  ERROR: {e}")
        import traceback; traceback.print_exc()
