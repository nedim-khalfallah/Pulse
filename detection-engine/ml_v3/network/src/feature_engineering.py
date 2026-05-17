"""
network/src/feature_engineering.py

Full feature engineering pipeline for the network pipeline V3.

Public API
----------
build_feature_matrix(loader, split, top_k, corr_threshold, var_threshold,
                     random_state, out_dir)
    → (X_train, X_val, X_test, y_train, y_val, y_test, feature_names)

Side-effects
------------
Saves to out_dir (default data/network/):
  X_train.parquet, X_val.parquet, X_test.parquet
  y_train.parquet, y_val.parquet, y_test.parquet
  network_features.json        ← list of selected feature column names
  network_label_encoder.joblib ← fitted LabelEncoder
  imputer.joblib               ← fitted SimpleImputer (median)
"""
from __future__ import annotations

import json
import logging
import pathlib
from typing import Optional

import joblib
import numpy as np
import pandas as pd
from sklearn.ensemble import RandomForestClassifier
from sklearn.impute import SimpleImputer
from sklearn.model_selection import train_test_split
from sklearn.preprocessing import LabelEncoder

logger = logging.getLogger(__name__)

_ML_V3_ROOT = pathlib.Path(__file__).resolve().parents[2]
_DEFAULT_OUT = _ML_V3_ROOT / "data" / "network"


# ── Low-variance filter ───────────────────────────────────────────────────────

def drop_low_variance(
    train: pd.DataFrame,
    val: pd.DataFrame,
    test: pd.DataFrame,
    threshold: float = 0.01,
) -> tuple[pd.DataFrame, pd.DataFrame, pd.DataFrame, list[str]]:
    """
    Drop columns whose variance on the training set is below `threshold`.
    Returns updated (train, val, test, dropped_cols).
    Fit only on train; apply to all splits.
    """
    numeric = train.select_dtypes(include=[np.number])
    variances = numeric.var()
    low_var = variances[variances < threshold].index.tolist()
    if low_var:
        logger.info("drop_low_variance: dropping %d cols: %s", len(low_var), low_var)
    train = train.drop(columns=low_var, errors="ignore")
    val   = val.drop(columns=low_var, errors="ignore")
    test  = test.drop(columns=low_var, errors="ignore")
    return train, val, test, low_var


# ── Correlation filter ────────────────────────────────────────────────────────

def drop_highly_correlated(
    train: pd.DataFrame,
    val: pd.DataFrame,
    test: pd.DataFrame,
    threshold: float = 0.98,
) -> tuple[pd.DataFrame, pd.DataFrame, pd.DataFrame, list[str]]:
    """
    For each pair of numeric columns with |Pearson r| > threshold (computed on
    train only), drop the column with lower mean absolute correlation to all
    other features (keeps the more 'independent' one).
    """
    numeric_cols = train.select_dtypes(include=[np.number]).columns.tolist()
    corr = train[numeric_cols].corr().abs()
    upper = corr.where(np.triu(np.ones(corr.shape), k=1).astype(bool))
    to_drop = [col for col in upper.columns if any(upper[col] > threshold)]
    if to_drop:
        logger.info("drop_highly_correlated: dropping %d cols: %s", len(to_drop), to_drop)
    train = train.drop(columns=to_drop, errors="ignore")
    val   = val.drop(columns=to_drop, errors="ignore")
    test  = test.drop(columns=to_drop, errors="ignore")
    return train, val, test, to_drop


# ── Importance-based feature selection ───────────────────────────────────────

def importance_selection(
    X_train: pd.DataFrame,
    y_train: pd.Series,
    top_k: int = 30,
    random_state: int = 42,
) -> list[str]:
    """
    Fit a lightweight Random Forest on a stratified subsample and return
    the top-K features by mean impurity decrease (feature importance).

    Uses a subsample (max 50K rows) for speed.
    Returns list of selected column names, ordered by importance descending.
    """
    sample_size = min(50_000, len(X_train))
    idx = np.random.RandomState(random_state).choice(
        len(X_train), size=sample_size, replace=False
    )
    X_s = X_train.iloc[idx]
    y_s = y_train.iloc[idx]

    rf = RandomForestClassifier(
        n_estimators=100,
        max_depth=10,
        n_jobs=-1,
        random_state=random_state,
    )
    rf.fit(X_s, y_s)

    importances = pd.Series(rf.feature_importances_, index=X_train.columns)
    selected = importances.nlargest(min(top_k, len(importances))).index.tolist()
    logger.info(
        "importance_selection: top %d features: %s",
        len(selected),
        selected[:10],
    )
    return selected


# ── Tier 3: SQLInjection + Fuzzing features ───────────────────────────────────

def add_flow_entropy_features(df: pd.DataFrame) -> pd.DataFrame:
    """
    Tier 3 (3.1 + 3.4): Derived entropy / payload-ratio features.

    byte_entropy           — Shannon entropy proxy of the byte size ratio.
                             High-entropy = malformed/fuzzed payloads or
                             encoded SQL.  Formula: -p*log2(p) - (1-p)*log2(1-p)
                             where p = src_bytes/(src_bytes+dst_bytes+1).
    payload_ratio          — src_bytes / (dst_bytes + 1).  SQLi and fuzzing
                             typically send many small requests; this ratio
                             distinguishes request-heavy from response-heavy flows.
    uri_length_proxy       — proxy for URI length: clipped log of src_bytes
                             for TCP ACK-only flows (flag_syn==0, flag_ack==1).
                             Real URI length is populated by the DPI sensor at
                             inference time; this proxy fires for training data.
    query_string_length_proxy — proxy for query-string complexity: number of
                             payload bytes above 128 (small threshold separates
                             simple GETs from parameterised requests).
    pkt_len_cv             — coefficient of variation of packet lengths
                             (pkt_len_std / (pkt_len_mean + 1e-9)).  High CV
                             is a Fuzzing signature (random-length probes).
    """
    df = df.copy()
    sb = pd.to_numeric(df.get("src_bytes", 0), errors="coerce").fillna(0).clip(lower=0)
    db = pd.to_numeric(df.get("dst_bytes", 0), errors="coerce").fillna(0).clip(lower=0)
    total = sb + db + 1.0
    p = (sb / total).clip(1e-9, 1 - 1e-9)
    df["byte_entropy"]   = -(p * np.log2(p) + (1 - p) * np.log2(1 - p))
    df["payload_ratio"]  = sb / (db + 1.0)

    # URI length proxy — only for established TCP flows
    is_tcp_est = (
        (df.get("flag_syn",  pd.Series(0, index=df.index)).fillna(0) == 0) &
        (df.get("flag_ack",  pd.Series(0, index=df.index)).fillna(0) == 1) &
        (df.get("proto_tcp", pd.Series(0, index=df.index)).fillna(0) == 1)
    )
    df["uri_length_proxy"] = 0.0
    df.loc[is_tcp_est, "uri_length_proxy"] = np.log1p(sb[is_tcp_est])

    # Query string length proxy
    df["query_string_length_proxy"] = (sb - 128).clip(lower=0)

    # Packet-size coefficient of variation  (Fuzzing)
    pm = pd.to_numeric(df.get("pkt_len_mean", 0), errors="coerce").fillna(0)
    ps = pd.to_numeric(df.get("pkt_len_std",  0), errors="coerce").fillna(0)
    df["pkt_len_cv"] = ps / (pm + 1e-9)

    return df



def encode_proto(
    train: pd.DataFrame,
    val: pd.DataFrame,
    test: pd.DataFrame,
    categories: Optional[list[str]] = None,
) -> tuple[pd.DataFrame, pd.DataFrame, pd.DataFrame]:
    """
    One-hot encode the 'proto' column. Fit on train categories; unseen
    values in val/test become all-zero rows.
    Drop the original 'proto' column.
    """
    if "proto" not in train.columns:
        return train, val, test

    if categories is None:
        categories = train["proto"].dropna().unique().tolist()

    for df_name, df in [("train", train), ("val", val), ("test", test)]:
        dummies = pd.get_dummies(
            df["proto"].fillna("other"),
            prefix="proto",
        )
        # Align to training categories
        for cat in categories:
            col = f"proto_{cat}"
            if col not in dummies.columns:
                dummies[col] = 0
        # Drop any unseen categories that appeared in val/test
        extra = [c for c in dummies.columns if c not in [f"proto_{c}" for c in categories]]
        dummies.drop(columns=extra, errors="ignore", inplace=True)
        if df_name == "train":
            train = pd.concat([df.drop(columns=["proto"]), dummies], axis=1)
        elif df_name == "val":
            val = pd.concat([df.drop(columns=["proto"]), dummies], axis=1)
        else:
            test = pd.concat([df.drop(columns=["proto"]), dummies], axis=1)

    return train, val, test


# ── Proxy payload feature derivation ─────────────────────────────────────────

def add_proxy_payload_features(df: pd.DataFrame) -> pd.DataFrame:
    """
    Derive partial proxy values for the payload-derived feature columns
    from available canonical features.

    Current proxies (from datasets that provide partial HTTP signal):
    - http_method_enc: set to 1.0 for rows where flag_syn==0 and flag_ack==1
      and src_bytes > 0 (established TCP connection likely carrying HTTP);
      otherwise left as NaN.

    uri_length, query_string_entropy, header_count remain NaN — they require
    real packet inspection (populated by the network sensor at inference time).

    If http_method_enc is already non-NaN (populated by the UNSW proxy in
    data_loader), the existing value is preserved.
    """
    df = df.copy()
    # Only fill NaN rows — preserve any existing values from UNSW proxy
    mask_nan = df["http_method_enc"].isna()
    if mask_nan.any():
        # Heuristic: established TCP flows carrying data are likely HTTP
        likely_http = (
            (df.get("flag_syn", pd.Series(0, index=df.index)) == 0) &
            (df.get("flag_ack", pd.Series(0, index=df.index)) == 1) &
            (df.get("src_bytes", pd.Series(0, index=df.index)) > 200)
        )
        df.loc[mask_nan & likely_http, "http_method_enc"] = 1.0
    return df


# ── Main orchestrator ─────────────────────────────────────────────────────────

def build_feature_matrix(
    loader=None,
    split: tuple[float, float, float] = (0.60, 0.20, 0.20),
    top_k: int = 30,            # reverted: Tier 3 entropy features caused regression
    corr_threshold: float = 0.98,
    var_threshold: float = 0.01,
    random_state: int = 42,
    out_dir: pathlib.Path = _DEFAULT_OUT,
) -> tuple[pd.DataFrame, pd.DataFrame, pd.DataFrame,
           pd.Series,    pd.Series,    pd.Series,    list[str]]:
    """
    Full feature engineering pipeline. Loads data (if loader is None,
    creates a default NetworkDataLoader), processes, splits, saves Parquet.

    Parameters
    ----------
    loader       : NetworkDataLoader instance, or None (creates default)
    split        : (train_frac, val_frac, test_frac)
    top_k        : max features to keep after importance selection
    corr_threshold: Pearson |r| threshold for correlation filter
    var_threshold : variance threshold for low-variance filter
    random_state : seed for all random operations
    out_dir      : directory to save processed Parquet files

    Returns
    -------
    X_train, X_val, X_test, y_train, y_val, y_test, feature_names
    """
    out_dir = pathlib.Path(out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)

    # ── 1. Load all datasets ─────────────────────────────────────────────────
    if loader is None:
        from network.src.data_loader import NetworkDataLoader
        loader = NetworkDataLoader()

    logger.info("Loading all network datasets ...")
    df = loader.load_all()
    logger.info("Raw combined shape: %s", df.shape)
    logger.info("Label distribution:\n%s", df["label"].value_counts().to_string())

    # ── 2. Separate features and labels ─────────────────────────────────────
    label_col = "label"
    X = df.drop(columns=[label_col])
    y_raw = df[label_col]

    # ── 3. Encode labels ─────────────────────────────────────────────────────
    le = LabelEncoder()
    y = pd.Series(le.fit_transform(y_raw), index=y_raw.index, name="label")
    joblib.dump(le, out_dir / "network_label_encoder.joblib")
    logger.info("Classes: %s", list(le.classes_))

    # ── 4. Proxy payload features ────────────────────────────────────────────
    X = add_proxy_payload_features(X)
    # NOTE: add_flow_entropy_features() reverted — caused regression (SQLInjection 0.22→0.14)

    # ── 5. Train / val / test split ──────────────────────────────────────────
    train_frac, val_frac, test_frac = split
    assert abs(train_frac + val_frac + test_frac - 1.0) < 1e-6

    X_train, X_tmp, y_train, y_tmp = train_test_split(
        X, y,
        test_size=(val_frac + test_frac),
        stratify=y,
        random_state=random_state,
    )
    val_relative = val_frac / (val_frac + test_frac)
    X_val, X_test, y_val, y_test = train_test_split(
        X_tmp, y_tmp,
        test_size=(1 - val_relative),
        stratify=y_tmp,
        random_state=random_state,
    )
    logger.info(
        "Split sizes — train: %d | val: %d | test: %d",
        len(X_train), len(X_val), len(X_test),
    )

    # ── 6. Proto one-hot encoding (fit on train categories) ──────────────────
    X_train, X_val, X_test = encode_proto(X_train, X_val, X_test)

    # ── 7. NaN imputation (fit on train) ─────────────────────────────────────
    imputer = SimpleImputer(strategy="median", keep_empty_features=True)
    X_train_arr = imputer.fit_transform(X_train)
    X_val_arr   = imputer.transform(X_val)
    X_test_arr  = imputer.transform(X_test)
    X_train = pd.DataFrame(X_train_arr, columns=X_train.columns, index=X_train.index)
    X_val   = pd.DataFrame(X_val_arr,   columns=X_val.columns,   index=X_val.index)
    X_test  = pd.DataFrame(X_test_arr,  columns=X_test.columns,  index=X_test.index)
    joblib.dump(imputer, out_dir / "imputer.joblib")

    # ── 8. Low-variance filter (fit on train) ────────────────────────────────
    X_train, X_val, X_test, _ = drop_low_variance(
        X_train, X_val, X_test, threshold=var_threshold
    )

    # ── 9. Correlation filter (fit on train) ─────────────────────────────────
    X_train, X_val, X_test, _ = drop_highly_correlated(
        X_train, X_val, X_test, threshold=corr_threshold
    )

    # ── 10. Importance-based feature selection ───────────────────────────────
    selected = importance_selection(X_train, y_train, top_k=top_k, random_state=random_state)
    X_train = X_train[selected]
    X_val   = X_val[selected]
    X_test  = X_test[selected]

    # ── 11. Save feature list ────────────────────────────────────────────────
    with open(out_dir / "network_features.json", "w") as f:
        json.dump(selected, f, indent=2)
    logger.info("Saved %d selected features to network_features.json", len(selected))

    # ── 12. Save Parquet files ───────────────────────────────────────────────
    X_train.to_parquet(out_dir / "X_train.parquet", index=False)
    X_val.to_parquet(out_dir  / "X_val.parquet",   index=False)
    X_test.to_parquet(out_dir / "X_test.parquet",  index=False)
    y_train.reset_index(drop=True).to_frame().to_parquet(out_dir / "y_train.parquet", index=False)
    y_val.reset_index(drop=True).to_frame().to_parquet(out_dir   / "y_val.parquet",   index=False)
    y_test.reset_index(drop=True).to_frame().to_parquet(out_dir  / "y_test.parquet",  index=False)
    logger.info("Parquet files saved to %s", out_dir)

    return X_train, X_val, X_test, y_train, y_val, y_test, selected


def load_processed(
    out_dir: pathlib.Path = _DEFAULT_OUT,
) -> tuple[pd.DataFrame, pd.DataFrame, pd.DataFrame,
           pd.Series,    pd.Series,    pd.Series,    list[str]]:
    """Load previously saved Parquet splits and feature list."""
    out_dir = pathlib.Path(out_dir)
    with open(out_dir / "network_features.json") as f:
        features = json.load(f)
    X_train = pd.read_parquet(out_dir / "X_train.parquet")
    X_val   = pd.read_parquet(out_dir / "X_val.parquet")
    X_test  = pd.read_parquet(out_dir / "X_test.parquet")
    y_train = pd.read_parquet(out_dir / "y_train.parquet")["label"]
    y_val   = pd.read_parquet(out_dir / "y_val.parquet")["label"]
    y_test  = pd.read_parquet(out_dir / "y_test.parquet")["label"]
    return X_train, X_val, X_test, y_train, y_val, y_test, features
