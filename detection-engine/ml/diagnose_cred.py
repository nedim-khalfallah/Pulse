"""
Investigate why the CredentialDumping features aren't firing.
Check: format distribution per class, field fill rates, confusion.
"""
import sys
sys.path.insert(0, "src")
import pandas as pd
import numpy as np
import joblib, json
from pathlib import Path
from sklearn.metrics import confusion_matrix

BASE = Path(".")

# -- 1. Check new feature fill rates in the test parquet
te = pd.read_parquet(BASE / "data/host_test.parquet")
meta = json.load(open(BASE / "models/host_metadata.json"))
classes = meta["classes"]

print("=== TEST PARQUET — feature fill rates per class ===")
new_feats = ["is_lsass_target","granted_access_high","is_cred_dump_tool",
             "creates_dmp_file","is_process_access","is_remote_thread"]

for cls_idx, cls_name in enumerate(classes):
    rows = te[te["label"] == cls_idx]
    if len(rows) == 0: continue
    flags = []
    for f in new_feats:
        if f in rows.columns:
            pct = 100 * rows[f].sum() / len(rows)
            flags.append(f"{f}={pct:.1f}%")
    print(f"  {cls_name:25s} ({len(rows):5,}):  {' | '.join(flags)}")

# -- 2. Where are CredentialDumping test samples being predicted?
print("\n=== CredentialDumping confusion (what does it get predicted as?) ===")
feat_cols = meta["features"]
X_te = te[feat_cols].values.astype("float32")
y_te = te["label"].values.astype(int)

rf       = joblib.load(BASE / "models/host_rf.joblib")
xgb      = joblib.load(BASE / "models/host_xgb.joblib")
meta_clf = joblib.load(BASE / "models/host_meta.joblib")

rf_p  = rf.predict_proba(X_te)
xgb_p = xgb.predict_proba(X_te)
y_pred = meta_clf.predict(np.hstack([rf_p, xgb_p]))

cred_idx = classes.index("CredentialDumping")
cred_mask = y_te == cred_idx
cred_preds = y_pred[cred_mask]
print(f"True CredentialDumping: {cred_mask.sum()} samples")
print("Predicted as:")
for cls_idx, cls_name in enumerate(classes):
    n = (cred_preds == cls_idx).sum()
    if n > 0:
        print(f"  {cls_name:25s}: {n:>5,}  ({100*n/len(cred_preds):.1f}%)")

# -- 3. Check manifest format for CredentialDumping
from host_features import discover_log_files
manifest = discover_log_files()
cred_manifest = manifest[manifest["label"] == "CredentialDumping"]
print(f"\n=== CredentialDumping log file formats ===")
print(cred_manifest["format"].value_counts().to_string())
