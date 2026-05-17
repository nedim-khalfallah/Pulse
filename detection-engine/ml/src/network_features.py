"""
VetraGuard ML Pipeline — Network Feature Engineering
=====================================================
Loads CIC-IDS-2017 and CSE-CIC-IDS-2018 CSV files,
normalises labels, and engineers the feature vector
used for the network-sensor stacked ensemble.

Key implementation notes
------------------------
* CIC files are Windows-1252 (cp1252) encoded — NOT utf-8.
  Using utf-8 decodes the em-dash (0x96) as mojibake, breaking label matching.
* The 02-20-2018.csv file is 3.8 GB of mostly BENIGN traffic.
  To avoid OOM, large files are read in chunks; attack rows are kept in full
  while benign rows are capped at MAX_BENIGN_PER_FILE.
* tqdm.auto is used so the progress bar works in both VS Code Jupyter and
  terminal without requiring ipywidgets.
"""
from __future__ import annotations

import glob
from pathlib import Path
from typing import List, Tuple

import numpy as np
import pandas as pd
from tqdm.auto import tqdm           # auto-detects notebook vs terminal

from config import NET_CIC2017_DIR, NET_CIC2018_DIR, NETWORK_LABEL_MAP

# Maximum BENIGN rows kept per CSV file when chunked loading.
# Attack rows are ALWAYS kept in full regardless of this limit.
MAX_BENIGN_PER_FILE = 300_000
# Files larger than this threshold (MB) trigger chunked loading.
CHUNK_THRESHOLD_MB  = 500
CHUNK_SIZE          = 100_000        # rows per chunk


# ── Internal loading ──────────────────────────────────────────────────────────

def _load_single_csv(fp: str, max_benign: int = MAX_BENIGN_PER_FILE) -> pd.DataFrame:
    """
    Load one CIC CSV file.
    * Uses cp1252 encoding so em-dashes in labels decode correctly.
    * Files > CHUNK_THRESHOLD_MB use chunked reading with benign downsampling.
    * Strips whitespace from column names and removes repeated header rows.
    """
    size_mb = Path(fp).stat().st_size / (1024 * 1024)

    # ── Small file: read all at once ─────────────────────────────────────────
    if size_mb <= CHUNK_THRESHOLD_MB:
        df = pd.read_csv(fp, low_memory=False, encoding="cp1252")
        df.columns = df.columns.str.strip()
        if "Label" in df.columns:
            df = df[df["Label"].str.strip() != "Label"]   # drop repeated headers
        return df

    # ── Large file: chunked reading with benign cap ───────────────────────────
    attack_parts: list[pd.DataFrame] = []
    benign_parts: list[pd.DataFrame] = []
    benign_collected = 0

    reader = pd.read_csv(
        fp, chunksize=CHUNK_SIZE, low_memory=False, encoding="cp1252"
    )
    for chunk in reader:
        chunk.columns = chunk.columns.str.strip()
        if "Label" in chunk.columns:
            chunk = chunk[chunk["Label"].str.strip() != "Label"]
        if "Label" not in chunk.columns:
            continue

        label_upper = chunk["Label"].str.strip().str.upper()
        is_benign   = label_upper == "BENIGN"

        attack_rows = chunk[~is_benign]
        benign_rows = chunk[is_benign]

        if len(attack_rows):
            attack_parts.append(attack_rows)

        if benign_collected < max_benign:
            n_take = min(len(benign_rows), max_benign - benign_collected)
            benign_parts.append(benign_rows.sample(n=n_take, random_state=42))
            benign_collected += n_take

    parts = attack_parts + benign_parts
    return pd.concat(parts, ignore_index=True) if parts else pd.DataFrame()


def _load_csv_dir(directory: Path, desc: str) -> pd.DataFrame:
    """Load all files from a directory and concatenate them."""
    files = sorted(glob.glob(str(directory / "*.csv")))
    if not files:
        raise FileNotFoundError(
            f"No CSV files found in {directory}.\n"
            f"Place your {desc} CSV files there and re-run."
        )
    print(f"\n[{desc}] Found {len(files)} file(s):")
    dfs = []
    for fp in tqdm(files, desc=f"Loading {desc}"):
        size_mb = Path(fp).stat().st_size / (1024 * 1024)
        try:
            df = _load_single_csv(fp)
            method = "chunked" if size_mb > CHUNK_THRESHOLD_MB else "full"
            print(f"  {Path(fp).name:55s}  {len(df):>10,} rows  [{size_mb:,.0f} MB, {method}]")
            dfs.append(df)
        except Exception as exc:
            print(f"  WARN: could not load {Path(fp).name}: {exc}")

    result = pd.concat(dfs, ignore_index=True)
    print(f"[{desc}] Total: {len(result):,} rows, {result.shape[1]} columns")
    return result


# ── Public loaders ────────────────────────────────────────────────────────────

def load_cic2017() -> pd.DataFrame:
    """Load all CIC-IDS-2017 CSV files from NET_CIC2017_DIR."""
    return _load_csv_dir(NET_CIC2017_DIR, "CIC-2017")


def load_cic2018() -> pd.DataFrame:
    """Load all CSE-CIC-IDS-2018 CSV files from NET_CIC2018_DIR."""
    return _load_csv_dir(NET_CIC2018_DIR, "CIC-2018")


# ── Label normalisation ───────────────────────────────────────────────────────

def normalize_labels(df: pd.DataFrame, label_col: str = "Label") -> pd.DataFrame:
    """
    Normalise raw CIC label strings to canonical class names using NETWORK_LABEL_MAP.
    Strips whitespace, uppercases, maps via dict, tags unmapped as 'Other'.

    Note: cp1252 encoding ensures em-dash–containing labels (e.g.
    'Web Attack – Brute Force') decode as U+2013, matching the map keys.
    """
    if label_col not in df.columns:
        raise KeyError(
            f"Column '{label_col}' not found. Available: {df.columns.tolist()}"
        )

    df["label"] = (
        df[label_col]
        .str.strip()
        .str.upper()
        .map(NETWORK_LABEL_MAP)
        .fillna("Other")
    )

    print(f"[labels] Distribution after normalisation:")
    for cls, n in df["label"].value_counts().items():
        print(f"  {cls:25s}: {n:>10,} ({100 * n / len(df):5.2f}%)")
    return df


# ── Dataset merging ───────────────────────────────────────────────────────────

def merge_cic_datasets(df17: pd.DataFrame, df18: pd.DataFrame) -> pd.DataFrame:
    """
    Align column sets to their intersection and concatenate.
    Both DataFrames must already have a 'label' column.
    """
    common = list(set(df17.columns) & set(df18.columns))
    assert "label" in common, "'label' must exist in both DataFrames before merging"
    merged = pd.concat([df17[common], df18[common]], ignore_index=True)
    print(
        f"[merge] CIC-2017 {len(df17):,}  +  CIC-2018 {len(df18):,}  "
        f"=  {len(merged):,} rows across {len(common)} common columns"
    )
    return merged


# ── Metadata column removal ───────────────────────────────────────────────────

_META_COLS = {
    "Label",                             # original CIC column — safe to drop after normalisation
    "Flow ID", "Source IP", "Source Port",
    "Destination IP", "Destination Port",
    "Protocol", "Timestamp",
    "Src IP", "Dst IP", "Src Port", "Dst Port",
    "Unnamed: 0",
}


def drop_meta_columns(df: pd.DataFrame) -> pd.DataFrame:
    """Remove non-feature identity / routing columns."""
    to_drop = [c for c in df.columns if c in _META_COLS or c.startswith("Unnamed")]
    df = df.drop(columns=to_drop, errors="ignore")
    print(f"[drop-meta] Dropped {len(to_drop)} metadata columns: {to_drop}")
    return df


# ── Helpers ───────────────────────────────────────────────────────────────────

def get_feature_columns(df: pd.DataFrame, label_col: str = "label") -> List[str]:
    """Return all column names except the label column."""
    return [c for c in df.columns if c != label_col]


def build_network_feature_vector(
    event: dict,
    feature_names: List[str],
) -> np.ndarray:
    """
    Convert a VetraGuard network telemetry event dict to a float32 vector.
    Used by ml_engine.py at inference time.
    """
    return np.array(
        [float(event.get(f, 0.0)) for f in feature_names],
        dtype=np.float32,
    )
