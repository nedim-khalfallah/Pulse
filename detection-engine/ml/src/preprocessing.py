"""
VetraGuard ML Pipeline — Preprocessing Utilities
=================================================
Shared cleaning, feature selection, train/test split, and SMOTE-Tomek.
Every function prints a one-line status so notebooks are easy to debug.
"""
from __future__ import annotations

import numpy as np
import pandas as pd
from pathlib import Path
from typing import Tuple, List

from sklearn.model_selection import train_test_split
from sklearn.preprocessing import LabelEncoder
from imblearn.combine import SMOTETomek


# ── Cleaning ──────────────────────────────────────────────────────────────────

def clean_dataframe(df: pd.DataFrame, label_col: str = "label") -> pd.DataFrame:
    """
    - Replace ±inf with NaN
    - Drop rows with any NaN
    - Drop duplicate rows
    - Coerce all feature columns to float32
    Prints shape before and after each step.
    """
    print(f"[clean] Input  : {df.shape}")

    df = df.replace([np.inf, -np.inf], np.nan)
    n_nan = df.isna().sum().sum()
    if n_nan:
        print(f"[clean] Dropping {n_nan:,} NaN values")
        df = df.dropna()

    n_before = len(df)
    df = df.drop_duplicates()
    print(f"[clean] Dropped {n_before - len(df):,} duplicate rows")

    feat_cols = [c for c in df.columns if c != label_col]
    df[feat_cols] = df[feat_cols].apply(pd.to_numeric, errors="coerce").astype("float32")
    df = df.dropna(subset=feat_cols)

    print(f"[clean] Output : {df.shape}")
    return df.reset_index(drop=True)


def remove_zero_variance(
    df: pd.DataFrame,
    label_col: str = "label",
) -> Tuple[pd.DataFrame, List[str]]:
    """Drop columns whose variance is exactly zero."""
    feat_cols = [c for c in df.columns if c != label_col]
    var = df[feat_cols].var()
    drop = var[var == 0].index.tolist()
    df = df.drop(columns=drop)
    print(f"[feat-sel] Removed {len(drop)} zero-variance columns: {drop or 'none'}")
    return df, drop


def remove_high_correlation(
    df: pd.DataFrame,
    label_col: str = "label",
    threshold: float = 0.99,
) -> Tuple[pd.DataFrame, List[str]]:
    """Drop one column from each pair with Pearson |r| > threshold."""
    feat_cols = [c for c in df.columns if c != label_col]
    corr = df[feat_cols].corr().abs()
    upper = corr.where(np.triu(np.ones(corr.shape, dtype=bool), k=1))
    drop = [col for col in upper.columns if upper[col].max() > threshold]
    df = df.drop(columns=drop)
    print(f"[feat-sel] Removed {len(drop)} high-corr columns (|r|>{threshold})")
    return df, drop


# ── Encoding & splitting ──────────────────────────────────────────────────────

def encode_labels(
    series: pd.Series,
) -> Tuple[np.ndarray, LabelEncoder]:
    """Fit a LabelEncoder and return encoded array + fitted encoder."""
    le = LabelEncoder()
    y = le.fit_transform(series)
    print(f"[encode] Classes ({len(le.classes_)}): {list(le.classes_)}")
    return y, le


def stratified_split(
    X: np.ndarray,
    y: np.ndarray,
    test_size: float = 0.20,
    random_state: int = 42,
) -> Tuple[np.ndarray, np.ndarray, np.ndarray, np.ndarray]:
    """Stratified train/test split with class distribution printout."""
    X_tr, X_te, y_tr, y_te = train_test_split(
        X, y, test_size=test_size, random_state=random_state, stratify=y
    )
    print(f"[split] Train {X_tr.shape}  |  Test {X_te.shape}")
    unique, counts = np.unique(y_tr, return_counts=True)
    for u, c in zip(unique, counts):
        print(f"  class {u}: {c:,} ({100*c/len(y_tr):.1f}%)")
    return X_tr, X_te, y_tr, y_te


# Maximum samples kept per class before SMOTE oversampling.
# Classes smaller than this are kept in full (SMOTE synthesises from them).
# Classes larger than this are undersampled down to this cap.
# With 11 classes × 30K = 330K rows before SMOTE → fast runtime (~5 min).
_PER_CLASS_CAP = 30_000


def smote_tomek_balance(
    X_train: np.ndarray,
    y_train: np.ndarray,
    random_state: int = 42,
    per_class_cap: int = _PER_CLASS_CAP,
) -> tuple[np.ndarray, np.ndarray]:
    """
    Apply SMOTE-Tomek to the training set with automatic large-dataset handling.

    Strategy (two phases):
      Phase 1 — Undersample: any class with > per_class_cap samples is capped
                at per_class_cap via RandomUnderSampler. Classes smaller than
                the cap are kept in full so SMOTE can synthesise from them.
      Phase 2 — SMOTE-Tomek: oversample minority classes to match the largest
                (capped) class; Tomek links remove borderline samples.

    For a 5M-row network dataset (11 classes) this reduces Phase-2 input to
    ~160 K rows and completes in < 5 minutes instead of hours.
    """
    from imblearn.under_sampling import RandomUnderSampler
    from imblearn.combine import SMOTETomek

    n_total = len(y_train)
    classes, counts = np.unique(y_train, return_counts=True)
    n_classes = len(classes)

    print(f"[balance] Input   : {X_train.shape}  —  {n_classes} classes")
    for cls, cnt in zip(classes, counts):
        flag = "→ will cap" if cnt > per_class_cap else "   keep all"
        print(f"  class {cls}: {cnt:>8,}  {flag}")

    # ── Phase 1: cap every oversized class ────────────────────────────────────
    sampling_strategy = {
        int(cls): per_class_cap
        for cls, cnt in zip(classes, counts)
        if cnt > per_class_cap
    }

    if sampling_strategy:
        total_after = sum(
            min(int(cnt), per_class_cap) for cnt in counts
        )
        print(
            f"\n[balance] Capping {len(sampling_strategy)} oversized class(es) "
            f"to {per_class_cap:,} each.  "
            f"Rows after cap: {total_after:,}"
        )
        rus = RandomUnderSampler(
            sampling_strategy=sampling_strategy,
            random_state=random_state,
        )
        X_train, y_train = rus.fit_resample(X_train, y_train)
        print(f"[balance] After undersample : {X_train.shape}")
    else:
        print("[balance] All classes within cap — skipping undersample phase.")

    # ── Phase 2: SMOTE-Tomek  ─────────────────────────────────────────────────
    print(f"[balance] Running SMOTE-Tomek on {len(y_train):,} rows ...")
    smt = SMOTETomek(random_state=random_state, n_jobs=-1)
    X_bal, y_bal = smt.fit_resample(X_train, y_train)

    classes_out, counts_out = np.unique(y_bal, return_counts=True)
    print(f"[balance] Output  : {X_bal.shape}")
    for cls, cnt in zip(classes_out, counts_out):
        print(f"  class {cls}: {cnt:>8,}")

    return X_bal, y_bal




# ── Persistence helpers ───────────────────────────────────────────────────────

def save_parquet(
    X: np.ndarray,
    y: np.ndarray,
    feature_names: List[str],
    path: Path,
) -> None:
    """Save feature matrix + label array to a Parquet file."""
    df = pd.DataFrame(X, columns=feature_names)
    df["label"] = y
    df.to_parquet(path, index=False)
    print(f"[save] {path}  ({df.shape[0]:,} rows, {df.shape[1]-1} features)")


def load_parquet(
    path: Path,
    label_col: str = "label",
) -> Tuple[np.ndarray, np.ndarray, List[str]]:
    """Load a Parquet file saved by save_parquet. Returns X, y, feature_names."""
    df = pd.read_parquet(path)
    feature_names = [c for c in df.columns if c != label_col]
    X = df[feature_names].values.astype("float32")
    y = df[label_col].values.astype(int)
    print(f"[load] {path}  shape={df.shape}")
    return X, y, feature_names
