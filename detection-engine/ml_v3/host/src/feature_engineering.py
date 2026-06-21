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
_UNC_RE  = re.compile(r"\\\\[a-zA-Z0-9_.-]+\\", re.IGNORECASE)   # UNC path \\host\\share
_URL_RE  = re.compile(r"https?://", re.IGNORECASE)

_BROWSER_NAMES  = frozenset({"chrome.exe", "firefox.exe", "msedge.exe",
                              "iexplore.exe", "opera.exe", "brave.exe"})
_SHELL_NAMES    = frozenset({"cmd.exe", "powershell.exe", "pwsh.exe",
                              "wscript.exe", "cscript.exe", "mshta.exe"})
_REMOTE_TOOLS   = frozenset({"psexec.exe", "psexec64.exe", "wmic.exe",
                              "winrs.exe", "winrm.cmd", "sc.exe",
                              "net.exe", "net1.exe", "at.exe",
                              "schtasks.exe", "reg.exe", "regsvr32.exe"})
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
    # PROCESS_ALL_ACCESS (0x1FFFFF on modern Windows)
    df["ga_all_access"]    = ((ga & 0x1FFFFF) == 0x1FFFFF).astype(np.uint8)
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


# ── Tier 3: CredentialDumping (3.2) + LateralMovement (3.3) features ─────────

def add_parent_shell_features(df: pd.DataFrame) -> pd.DataFrame:
    """
    Tier 3.2 (CredentialDumping): Shell-parent context features.

    parent_is_cmd    — parent process is a known shell (cmd, powershell, etc.).
                       Credential dumping often spawns from a shell session.
    parent_is_shell  — alias flag (1 if any known shell, superset of parent_is_cmd).
    parent_child_mismatch — unusual parent spawning a process that accesses LSASS.
                       Fires when parent is a shell AND target_is_lsass == 1
                       AND process is NOT lsass itself.  Strong CredentialDumping
                       indicator.
    """
    def _basename(s: str) -> str:
        return str(s).replace("\\", "/").split("/")[-1].lower() if s else ""

    parent_base = df["parent_image"].apply(_basename)
    is_shell = parent_base.isin(_SHELL_NAMES).astype(np.uint8)
    df["parent_is_cmd"]   = (parent_base == "cmd.exe").astype(np.uint8)
    df["parent_is_shell"] = is_shell

    # parent_child_mismatch: shell parent + LSASS target + not lsass itself
    is_lsass_tgt = pd.to_numeric(df.get("is_lsass_target", 0), errors="coerce").fillna(0).astype(int)
    proc_base    = df["process_image"].apply(_basename)
    df["parent_child_mismatch"] = (
        (is_shell == 1) & (is_lsass_tgt == 1) & (proc_base != "lsass.exe")
    ).astype(np.uint8)
    return df


def add_ancestry_depth(df: pd.DataFrame) -> pd.DataFrame:
    """
    Tier 3.2: Proxy ancestry depth from command-line complexity.

    ancestry_depth — number of pipe characters, semicolons, or '&&' in the
                     command line (proxy for chained/scripted invocation depth).
                     Long chains imply multi-hop shell ancestry typical in
                     credential-dumping toolchains.
    """
    def _depth(s: str) -> int:
        sl = str(s).lower() if s else ""
        return sl.count("|") + sl.count(";") + sl.count("&&") + sl.count("invoke-")
    df["ancestry_depth"] = df["cmdline"].apply(_depth).astype(np.int16)
    return df


def add_lateral_movement_features(df: pd.DataFrame) -> pd.DataFrame:
    """
    Tier 3.3 (LateralMovement): Remote-access indicator features.

    has_remote_ip_in_cmdline — IP address or UNC path (\\\\host\\share) appears
                               in the command line.  Psexec, wmic /node:, net use
                               all trigger this.
    is_remote_tool           — process or parent basename is a known lateral-
                               movement tool (psexec, wmic, winrs, sc, net, etc.).
    """
    def _basename(s: str) -> str:
        return str(s).replace("\\", "/").split("/")[-1].lower() if s else ""

    def _has_remote(s: str) -> int:
        sl = str(s) if s else ""
        return int(bool(_IP_RE.search(sl)) or bool(_UNC_RE.search(sl)))

    df["has_remote_ip_in_cmdline"] = df["cmdline"].apply(_has_remote).astype(np.uint8)

    proc_base   = df["process_image"].apply(_basename)
    parent_base = df["parent_image"].apply(_basename)
    df["is_remote_tool"] = (
        proc_base.isin(_REMOTE_TOOLS) | parent_base.isin(_REMOTE_TOOLS)
    ).astype(np.uint8)
    return df


def add_user_sid_hash(df: pd.DataFrame) -> pd.DataFrame:
    """Hash of the user_sid column."""
    def _h(s: str) -> int:
        if not s or str(s).lower() in ("", "nan", "none"):
            return 0
        return int(hashlib.md5(str(s).lower().encode()).hexdigest()[:8], 16)
    df["user_sid_hash"] = df["user_sid"].apply(_h).astype(np.int64)
    return df


def add_process_category(df: pd.DataFrame) -> pd.DataFrame:
    """Replace process_name_hash with process_category ordinal."""
    def _get_category(image):
        if not image or str(image).lower() in ("", "none", "nan", "-"):
            return 0
        base = str(image).replace("\\", "/").split("/")[-1].lower()
        if base in _BROWSER_NAMES:
            return 1
        if base in {"lsass.exe", "winlogon.exe", "services.exe", "svchost.exe", "csrss.exe", "smss.exe", "wininit.exe", "lsm.exe"}:
            return 2
        if base in {"explorer.exe", "taskmgr.exe", "control.exe"}:
            return 3
        if base in {"language_server.exe", "python.exe", "git.exe", "node.exe", "devenv.exe"}:
            return 4
        if base in _REMOTE_TOOLS:
            return 5
        if base in _SHELL_NAMES:
            return 6
        return 0
    df["process_category"] = df["process_image"].apply(_get_category).astype(np.uint8)
    return df


def add_user_privilege_features(df: pd.DataFrame) -> pd.DataFrame:
    """Add user privilege context features: is_system_account, is_local_admin, is_network_svc."""
    def _priv_vec(sid):
        s = str(sid).lower() if sid else ""
        is_system = int("s-1-5-18" in s or "system" in s)
        is_network = int("s-1-5-20" in s or "network service" in s)
        is_admin = int(s.endswith("-500") or "-500" in s or "administrator" in s or "s-1-5-32-544" in s)
        return is_system, is_admin, is_network

    vecs = df["user_sid"].apply(_priv_vec)
    df["is_system_account"] = vecs.apply(lambda x: x[0]).astype(np.uint8)
    df["is_local_admin"]     = vecs.apply(lambda x: x[1]).astype(np.uint8)
    df["is_network_svc"]     = vecs.apply(lambda x: x[2]).astype(np.uint8)
    return df


def add_registry_features(df: pd.DataFrame) -> pd.DataFrame:
    """Add registry key semantic category ordinal reg_category."""
    _RUN_RE      = re.compile(r"\\run\\|\\runonce\\", re.IGNORECASE)
    _SERVICES_RE = re.compile(r"currentcontrolset\\services\\", re.IGNORECASE)
    _LSA_SAM_RE  = re.compile(r"\\lsa\\|\\sam\\", re.IGNORECASE)
    _POLICIES_RE = re.compile(r"\\policies\\", re.IGNORECASE)
    _WINLOGON_RE = re.compile(r"\\winlogon\\", re.IGNORECASE)

    def _get_reg_cat(obj):
        s = str(obj).lower() if obj else ""
        if not s or s in ("none", "nan", "-"):
            return 0
        if _RUN_RE.search(s):
            return 1
        if _SERVICES_RE.search(s):
            return 2
        if _LSA_SAM_RE.search(s):
            return 3
        if _POLICIES_RE.search(s):
            return 4
        if _WINLOGON_RE.search(s):
            return 5
        return 0

    df["reg_category"] = df["target_object"].apply(_get_reg_cat).astype(np.uint8)
    return df


def add_file_extension_features(df: pd.DataFrame) -> pd.DataFrame:
    """Add file creation extension features: is_exec_ext, is_archive_ext, is_ransom_ext."""
    _EXEC_EXTS   = {".exe", ".dll", ".sys", ".bat", ".cmd", ".ps1", ".vbs", ".js", ".scr", ".msi", ".pif", ".hta", ".cpl"}
    _ARCHIVE_EXTS = {".zip", ".rar", ".7z", ".tar", ".gz", ".cab", ".bz2"}
    _RANSOM_EXTS  = {".locked", ".crypt", ".crypto", ".enc", ".lock", ".ryuk", ".wanacry", ".mamba"}

    def _ext_vec(filename):
        s = str(filename).lower() if filename else ""
        if not s or s in ("none", "nan", "-"):
            return 0, 0, 0
        ext = pathlib.Path(s).suffix
        is_exec    = int(ext in _EXEC_EXTS)
        is_archive = int(ext in _ARCHIVE_EXTS)
        is_ransom  = int(ext in _RANSOM_EXTS)
        return is_exec, is_archive, is_ransom

    vecs = df["target_filename"].apply(_ext_vec)
    df["is_exec_ext"]    = vecs.apply(lambda x: x[0]).astype(np.uint8)
    df["is_archive_ext"] = vecs.apply(lambda x: x[1]).astype(np.uint8)
    df["is_ransom_ext"]  = vecs.apply(lambda x: x[2]).astype(np.uint8)
    return df


def build_numeric_frame(df: pd.DataFrame) -> pd.DataFrame:
    """
    Apply ALL feature builders and return a purely numeric DataFrame.
    Now includes 61 features with semantic signal.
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
    # Tier 3 additions
    df = add_parent_shell_features(df)    # Tier 3.2: CredentialDumping
    df = add_ancestry_depth(df)           # Tier 3.2: CredentialDumping
    df = add_lateral_movement_features(df) # Tier 3.3: LateralMovement
    # Sprint 5 additions
    df = add_process_category(df)
    df = add_user_privilege_features(df)
    df = add_registry_features(df)
    df = add_file_extension_features(df)

    NUMERIC_FEATURES = [
        # ── Raw numerics ────────────────────────────────────────────
        "event_id", "granted_access", "is_lsass_target",
        # ── Fix 1: Basename-level semantic hashes / category ────────
        "process_category", "parent_name_hash", "target_name_hash",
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
        # ── Fix 4: Target process identity ──────────────────────────────────
        "target_is_browser", "target_is_winlogon",
        "target_is_explorer", "target_is_svchost",
        # ── Tier 3.2: CredentialDumping features ─────────────────────────────
        "parent_is_cmd", "parent_is_shell", "parent_child_mismatch",
        "ancestry_depth",
        # ── Tier 3.3: LateralMovement features ──────────────────────────────
        "has_remote_ip_in_cmdline", "is_remote_tool",
        # ── Sprint 5 additions ──────────────────────────────────────
        "is_system_account", "is_local_admin", "is_network_svc",
        "reg_category",
        "is_exec_ext", "is_archive_ext", "is_ransom_ext",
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
