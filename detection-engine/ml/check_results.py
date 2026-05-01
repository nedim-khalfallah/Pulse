import pandas as pd
import numpy as np
import json
from pathlib import Path

BASE = Path(".")

pairs = [
    ("NETWORK", "data/network_train.parquet", "data/network_test.parquet",
                "models/network_metadata.json"),
    ("HOST",    "data/host_train.parquet",    "data/host_test.parquet",
                "models/host_metadata.json"),
]

for name, train_p, test_p, meta_p in pairs:
    print(f"\n{'='*55}")
    print(f"  {name} PIPELINE")
    print(f"{'='*55}")
    try:
        tr = pd.read_parquet(BASE / train_p)
        te = pd.read_parquet(BASE / test_p)
        print(f"  Train shape : {tr.shape}")
        print(f"  Test  shape : {te.shape}")

        lbl_col = "label"
        print("\n  Train class counts (encoded):")
        for cls, n in sorted(tr[lbl_col].value_counts().items()):
            print(f"    class {cls}: {n:>7,}")
        print("\n  Test class counts (encoded):")
        for cls, n in sorted(te[lbl_col].value_counts().items()):
            print(f"    class {cls}: {n:>7,}")
    except Exception as e:
        print(f"  Parquet ERROR: {e}")

    try:
        with open(BASE / meta_p) as f:
            meta = json.load(f)
        print(f"\n  macro_F1 (test) : {meta.get('macro_f1_test', 'N/A')}")
        print(f"  Alert threshold : {meta.get('threshold', 'N/A')}")
        print(f"  Classes         : {meta.get('classes', [])}")
        print(f"  Features used   : {len(meta.get('features', []))}")
        print(f"  Trained at      : {meta.get('trained_at', 'N/A')}")
    except Exception as e:
        print(f"  Metadata ERROR: {e}")
