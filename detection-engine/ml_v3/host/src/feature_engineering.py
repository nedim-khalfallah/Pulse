"""
host/src/feature_engineering.py

Builds the numeric feature matrix from the canonical host DataFrame.

Feature groups
--------------
1.  Semantic process name hashes (basename-level, not full-path)
        process_name_hash, parent_name_hash, target_name_hash
2.  Full-path hashes (for cardinality / uniqueness signal)
        process_image_hash, target_image_hash, user_sid_hash
3.  Path-based binary features
        is_system32_path, is_temp_path, is_user_path, path_depth
4.  CommandLine features
        cmdline_length, cmdline_has_encoded, cmdline_has_net_arg
5.  EventID one-hot flags
        is_eid_1, is_eid_3, is_eid_7, is_eid_8, is_eid_10, is_eid_11, is_eid_13
6.  GrantedAccess decomposition
        ga_bit_0 … ga_bit_15  (raw access-rights bits)
        ga_vm_read, ga_all_access, ga_query_limited  (semantic flags)
7.  Target process identity
        is_lsass_target, target_is_browser, target_is_winlogon,
        target_is_explorer, target_is_svchost
8.  Ancestry hash
        ancestry_hash  (parent_name XOR cmdline_hash)
9.  Raw numeric pass-through
        event_id, granted_access
"""
from __future__ import annotations

import hashlib
import logging
import pathlib
import re
from typing import Optional

import numpy as np
import pandas as pd
from sklearn.model_selection import train_test_split
from sklearn.preprocessing import LabelEncoder

from .data_loader import HostDataLoader, CANONICAL_COLS

logger = logging.getLogger(__name__)

_ML_V3_ROOT = pathlib.Path(__file__).resolve().parents[2]
_DATA_DIR   = _ML_V3_ROOT / "data" / "host"
_OUT_DIR    = _ML_V3_ROOT / "data" / "host"

# Sysmon EventIDs of interest
_EID_FLAGS = [1, 3, 7, 8, 10, 11, 13]

# ── Utility ───────────────────────────────────────────────────────────────────

def _str_hash(s: str) -> int:
    """Deterministic 32-bit hash of a string (full path)."""
    if not s or str(s).lower() in ("", "none", "nan", "-"):
        return 0
    return int(hashlib.md5(str(s).lower().encode()).hexdigest()[:8], 16)


def _basename_hash(path_str: str) -> int:
    """Hash of the exe basename only — consistent across path variations.

    'C:\\Windows\\System32\\svchost.exe' and
    'C:\\windows\\system32\\svchost.exe' both → hash('svchost.exe')
    """
    if not path_str or str(path_str).lower() in ("", "none", "nan", "-"):
        return 0
    name = str(path_str).replace("\\", "/").split("/")[-1].lower()
    return int(hashlib.md5(name.encode()).hexdigest()[:8], 16)


_IP_RE   = re.compile(r"\b\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}\b")
_URL_RE  = re.compile(r"https?://", re.IGNORECASE)

_BROWSER_NAMES  = frozenset({"chrome.exe", "firefox.exe", "msedge.exe",
                              "iexplore.exe", "opera.exe", "brave.exe"})
_SYSTEM32_LOWER = "system32"
_TEMP_TOKENS    = ("\\temp\\", "\\appdata\\", "\\downloads\\", "/temp/",
                   "/appdata/", "/downloads/")

# ── Feature builders ──────────────────────────────────────────────────────────

def add_semantic_name_features(df: pd.DataFrame) -> pd.DataFrame:
    """Fix 1: Basename-level hashes so path variations don't break identity."""
    df["process_name_hash"] = df["process_image"].apply(_basename_hash).astype(np.int64)
    df["parent_name_hash"]  = df["parent_image"].apply(_basename_hash).astype(np.int64)
    df["target_name_hash"]  = df["target_image"].apply(_basename_hash).astype(np.int64)
    return df


def add_path_features(df: pd.DataFrame) -> pd.DataFrame:
    """Fix 2: Path-based binary / numeric features from the process image path."""
    def _path_vec(s: str):
        sl = str(s).lower() if s else ""
        is_sys32 = int(_SYSTEM32_LOWER in sl)
        is_temp  = int(any(t in sl for t in _TEMP_TOKENS))
        is_user  = int("\\users\\" in sl and not is_sys32)
        depth    = sl.replace("/", "\\").count("\\")
        return is_sys32, is_temp, is_user, depth

    vecs = df["process_image"].apply(_path_vec)
    df["is_system32_path"] = vecs.apply(lambda x: x[0]).astype(np.uint8)
    df["is_temp_path"]     = vecs.apply(lambda x: x[1]).astype(np.uint8)
    df["is_user_path"]     = vecs.apply(lambda x: x[2]).astype(np.uint8)
    df["path_depth"]       = vecs.apply(lambda x: x[3]).astype(np.int16)
    return df


def add_cmdline_features(df: pd.DataFrame) -> pd.DataFrame:
    """Fix 2 (cont.): CommandLine-derived features."""
    def _cmd_vec(s: str):
        sl = str(s).lower() if s else ""
        length       = len(sl)
        has_encoded  = int("-enc" in sl or "-encodedcommand" in sl or
                           "-e " in sl or "frombase64string" in sl)
        has_net      = int(bool(_IP_RE.search(sl)) or bool(_URL_RE.search(sl)))
        return length, has_encoded, has_net

    vecs = df["cmdline"].apply(_cmd_vec)
    df["cmdline_length"]      = vecs.apply(lambda x: x[0]).astype(np.int32)
    df["cmdline_has_encoded"] = vecs.apply(lambda x: x[1]).astype(np.uint8)
    df["cmdline_has_net_arg"] = vecs.apply(lambda x: x[2]).astype(np.uint8)
    return df


def add_granted_access_semantic(df: pd.DataFrame) -> pd.DataFrame:
    """Fix 3: Named access-right flags on top of the raw ga_bit_* columns."""
    ga = pd.to_numeric(df["granted_access"], errors="coerce").fillna(0).to_numpy(dtype=np.int64)
    # PROCESS_VM_READ (0x0010) — used by Mimikatz / LSASS dumpers
    df["ga_vm_read"]       = ((ga & 0x0010) != 0).astype(np.uint8)
    # PROCESS_ALL_ACCESS (0x1F1FFF on modern Windows)
    df["ga_all_access"]    = ((ga & 0x1F1FFF) == 0x1F1FFF).astype(np.uint8)
    # PROCESS_QUERY_LIMITED_INFORMATION (0x1000) — common in recon
    df["ga_query_limited"] = ((ga & 0x1000) != 0).astype(np.uint8)
    return df


def add_target_identity_features(df: pd.DataFrame) -> pd.DataFrame:
    """Fix 4: Binary flags for high-value target processes."""
    def _basename(s: str) -> str:
        return str(s).replace("\\", "/").split("/")[-1].lower() if s else ""

    tgt = df["target_image"].apply(_basename)
    df["target_is_browser"]  = tgt.isin(_BROWSER_NAMES).astype(np.uint8)
    df["target_is_winlogon"] = (tgt == "winlogon.exe").astype(np.uint8)
    df["target_is_explorer"] = (tgt == "explorer.exe").astype(np.uint8)
    df["target_is_svchost"]  = (tgt == "svchost.exe").astype(np.uint8)
    return df


def decompose_granted_access(df: pd.DataFrame) -> pd.DataFrame:
    """Decomposes the 32-bit GrantedAccess into 16 binary ga_bit_* columns."""
    ga = pd.to_numeric(df["granted_access"], errors="coerce").fillna(0).to_numpy(dtype=np.int64)
    for bit in range(16):
        df[f"ga_bit_{bit}"] = ((ga >> bit) & 1).astype(np.uint8)
    return df


def add_event_id_flags(df: pd.DataFrame) -> pd.DataFrame:
    """One-hot encodes the Sysmon EventID column."""
    eid = pd.to_numeric(df["event_id"], errors="coerce").fillna(-1).astype(int)
    for e in _EID_FLAGS:
        df[f"is_eid_{e}"] = (eid == e).astype(np.uint8)
    return df


def encode_ancestry_chain(df: pd.DataFrame) -> pd.DataFrame:
    """Ancestry hash using basename hashes (consistent across path variations)."""
    ph = pd.to_numeric(df.get("parent_name_hash", 0), errors="coerce").fillna(0).astype(np.int64)
    ch = pd.to_numeric(df["cmdline_hash"], errors="coerce").fillna(0).astype(np.int64)
    df["ancestry_hash"] = (ph ^ ch).astype(np.int64)
    return df


def add_user_sid_hash(df: pd.DataFrame) -> pd.DataFrame:
    """Hash of the user_sid column."""
    def _h(s: str) -> int:
        if not s or str(s).lower() in ("", "nan", "none"):
            return 0
        return int(hashlib.md5(str(s).lower().encode()).hexdigest()[:8], 16)
    df["user_sid_hash"] = df["user_sid"].apply(_h).astype(np.int64)
    return df


def build_numeric_frame(df: pd.DataFrame) -> pd.DataFrame:
    """
    Apply ALL feature builders and return a purely numeric DataFrame.
    Now includes 47+ features (up from 32) with semantic signal.
    """
    df = df.copy()

    # Apply all builders in order
    df = add_semantic_name_features(df)   # Fix 1
    df = add_path_features(df)            # Fix 2
    df = add_cmdline_features(df)         # Fix 2
    df = decompose_granted_access(df)     # existing
    df = add_granted_access_semantic(df)  # Fix 3
    df = add_target_identity_features(df) # Fix 4
    df = add_event_id_flags(df)           # existing
    df = encode_ancestry_chain(df)        # updated to use basename hash
    df = add_user_sid_hash(df)            # existing

    NUMERIC_FEATURES = [
        # ── Raw numerics ────────────────────────────────────────────
        "event_id", "granted_access", "is_lsass_target",
        # ── Fix 1: Basename-level semantic hashes ────────────────────
        "process_name_hash", "parent_name_hash", "target_name_hash",
        # ── Original full-path hashes (kept for cardinality signal) ──
        "process_image_hash", "cmdline_hash",
        "parent_image_hash", "target_image_hash",
        "user_sid_hash", "ancestry_hash",
        # ── Fix 2: Path-based features ───────────────────────────────
        "is_system32_path", "is_temp_path", "is_user_path", "path_depth",
        "cmdline_length", "cmdline_has_encoded", "cmdline_has_net_arg",
        # ── EventID flags ────────────────────────────────────────────
        *[f"is_eid_{e}" for e in _EID_FLAGS],
        # ── GrantedAccess raw bits ────────────────────────────────────
        *[f"ga_bit_{b}" for b in range(16)],
        # ── Fix 3: GrantedAccess semantic flags ──────────────────────
        "ga_vm_read", "ga_all_access", "ga_query_limited",
        # ── Fix 4: Target process identity ──────────────────────────
        "target_is_browser", "target_is_winlogon",
        "target_is_explorer", "target_is_svchost",
    ]

    out = pd.DataFrame(index=df.index)
    for col in NUMERIC_FEATURES:
        if col in df.columns:
            out[col] = pd.to_numeric(df[col], errors="coerce").fillna(0)
        else:
            out[col] = 0.0

    return out


# ── Orchestrator ──────────────────────────────────────────────────────────────

def build_feature_matrix(
    loader: Optional[HostDataLoader] = None,
    split: tuple[float, float, float] = (0.6, 0.2, 0.2),
    random_state: int = 42,
    out_dir: pathlib.Path = _OUT_DIR,
) -> tuple:
    """
    Full host feature pipeline.

    Returns
    -------
    X_train, X_val, X_test : pd.DataFrame
    y_train, y_val, y_test : pd.DataFrame
    feature_names          : list[str]
    le_binary              : LabelEncoder
    le_multiclass          : LabelEncoder
    """
    if loader is None:
        loader = HostDataLoader()

    logger.info("Loading all host datasets ...")
    df = loader.load_all()
    logger.info("Raw combined shape: %s", df.shape)
    logger.info("Label distribution:\n%s", df["label"].value_counts().to_string())

    X = build_numeric_frame(df)
    feature_names = list(X.columns)
    logger.info("Feature count: %d", len(feature_names))

    # Binary label
    le_bin = LabelEncoder()
    y_bin  = pd.DataFrame(
        {"label": le_bin.fit_transform(df["is_malicious"].fillna(0).astype(int))},
        index=df.index,
    )

    # Multi-class label
    le_mc = LabelEncoder()
    y_mc  = pd.DataFrame(
        {"label": le_mc.fit_transform(df["label"].astype(str))},
        index=df.index,
    )

    # Stratified 60/20/20 split
    train_idx, temp_idx = train_test_split(
        X.index, test_size=(1 - split[0]),
        stratify=y_mc["label"], random_state=random_state,
    )
    val_ratio = split[1] / (split[1] + split[2])
    val_idx, test_idx = train_test_split(
        temp_idx, test_size=(1 - val_ratio),
        stratify=y_mc.loc[temp_idx, "label"], random_state=random_state,
    )

    X_train, X_val, X_test = X.loc[train_idx], X.loc[val_idx], X.loc[test_idx]
    y_train = y_mc.loc[train_idx].copy()
    y_val   = y_mc.loc[val_idx].copy()
    y_test  = y_mc.loc[test_idx].copy()
    y_train["is_malicious"] = y_bin.loc[train_idx, "label"]
    y_val  ["is_malicious"] = y_bin.loc[val_idx,   "label"]
    y_test ["is_malicious"] = y_bin.loc[test_idx,  "label"]

    out_dir = pathlib.Path(out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    X_train.to_parquet(out_dir / "X_train.parquet")
    X_val  .to_parquet(out_dir / "X_val.parquet")
    X_test .to_parquet(out_dir / "X_test.parquet")
    y_train.to_parquet(out_dir / "y_train.parquet")
    y_val  .to_parquet(out_dir / "y_val.parquet")
    y_test .to_parquet(out_dir / "y_test.parquet")

    import json, joblib
    with open(out_dir / "host_features.json", "w") as f:
        json.dump(feature_names, f)
    joblib.dump(le_mc,  out_dir / "host_label_encoder.joblib")
    joblib.dump(le_bin, out_dir / "host_binary_encoder.joblib")

    logger.info("Saved splits to %s", out_dir)
    logger.info("Splits — train: %d  val: %d  test: %d",
                len(X_train), len(X_val), len(X_test))
    return X_train, X_val, X_test, y_train, y_val, y_test, feature_names, le_bin, le_mc


def load_processed(data_dir: pathlib.Path = _OUT_DIR) -> tuple:
    """Load previously saved processed splits from disk."""
    import json, joblib
    X_train = pd.read_parquet(data_dir / "X_train.parquet")
    X_val   = pd.read_parquet(data_dir / "X_val.parquet")
    X_test  = pd.read_parquet(data_dir / "X_test.parquet")
    y_train = pd.read_parquet(data_dir / "y_train.parquet")
    y_val   = pd.read_parquet(data_dir / "y_val.parquet")
    y_test  = pd.read_parquet(data_dir / "y_test.parquet")
    with open(data_dir / "host_features.json") as f:
        features = json.load(f)
    le_mc  = joblib.load(data_dir / "host_label_encoder.joblib")
    le_bin = joblib.load(data_dir / "host_binary_encoder.joblib")
    return X_train, X_val, X_test, y_train, y_val, y_test, features, le_bin, le_mc
