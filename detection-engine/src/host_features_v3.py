"""
VetraGuard Detection Engine — V3 Host Feature Extractor (inference-time)
=========================================================================
Converts a single VetraGuard host telemetry event dict into the 49-column
float32 feature vector expected by the V3 two-stage host pipeline.

Mirrors ml_v3/host/src/feature_engineering.py::build_numeric_frame() but
requires only hashlib + re + numpy — no pandas, sklearn, or training deps.

Feature groups (49 total)
--------------------------
1.  Raw numerics:          event_id, granted_access, is_lsass_target
2.  Basename hashes:       process_name_hash, parent_name_hash, target_name_hash
3.  Full-path hashes:      process_image_hash, cmdline_hash, parent_image_hash,
                           target_image_hash, user_sid_hash, ancestry_hash
4.  Path flags:            is_system32_path, is_temp_path, is_user_path, path_depth
5.  CommandLine:           cmdline_length, cmdline_has_encoded, cmdline_has_net_arg
6.  EventID one-hot:       is_eid_{1,3,7,8,10,11,13}
7.  GrantedAccess bits:    ga_bit_0 … ga_bit_15
8.  GrantedAccess semantic: ga_vm_read, ga_all_access, ga_query_limited
9.  Target identity:       target_is_browser, target_is_winlogon,
                           target_is_explorer, target_is_svchost
"""

import hashlib
import re
from typing import Any, Dict, List

import numpy as np

# ── Feature name list — order MUST match training-time NUMERIC_FEATURES ────────

V3_HOST_FEATURE_NAMES: List[str] = [
    # 1. Raw numerics
    "event_id", "granted_access", "is_lsass_target",
    # 2. Basename hashes / category
    "process_category", "parent_name_hash", "target_name_hash",
    # 3. Full-path hashes
    "process_image_hash", "cmdline_hash",
    "parent_image_hash", "target_image_hash",
    "user_sid_hash", "ancestry_hash",
    # 4. Path flags
    "is_system32_path", "is_temp_path", "is_user_path", "path_depth",
    # 5. CommandLine
    "cmdline_length", "cmdline_has_encoded", "cmdline_has_net_arg",
    # 6. EventID one-hot
    "is_eid_1", "is_eid_3", "is_eid_7", "is_eid_8",
    "is_eid_10", "is_eid_11", "is_eid_13",
    # 7. GrantedAccess bits
    *[f"ga_bit_{b}" for b in range(16)],
    # 8. GrantedAccess semantic
    "ga_vm_read", "ga_all_access", "ga_query_limited",
    # 9. Target identity
    "target_is_browser", "target_is_winlogon",
    "target_is_explorer", "target_is_svchost",
    # 10. Tier 3.2: CredentialDumping features
    "parent_is_cmd", "parent_is_shell", "parent_child_mismatch", "ancestry_depth",
    # 11. Tier 3.3: LateralMovement features
    "has_remote_ip_in_cmdline", "is_remote_tool",
    # 12. Sprint 5 additions
    "is_system_account", "is_local_admin", "is_network_svc",
    "reg_category",
    "is_exec_ext", "is_archive_ext", "is_ransom_ext",
]

# ── Constants ──────────────────────────────────────────────────────────────────

_EID_FLAGS      = [1, 3, 7, 8, 10, 11, 13]
_SYSTEM32_LOWER = "system32"
_TEMP_TOKENS    = ("\\temp\\", "\\appdata\\", "\\downloads\\",
                   "/temp/", "/appdata/", "/downloads/")
_BROWSER_NAMES  = frozenset({
    "chrome.exe", "firefox.exe", "msedge.exe",
    "iexplore.exe", "opera.exe", "brave.exe",
})

_IP_RE  = re.compile(r"\b\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}\b")
_UNC_RE = re.compile(r"\\\\[a-zA-Z0-9_.-]+\\", re.IGNORECASE)
_URL_RE = re.compile(r"https?://", re.IGNORECASE)

_SHELL_NAMES = frozenset({"cmd.exe", "powershell.exe", "pwsh.exe",
                          "wscript.exe", "cscript.exe", "mshta.exe"})
_REMOTE_TOOLS = frozenset({"psexec.exe", "psexec64.exe", "wmic.exe",
                           "winrs.exe", "winrm.cmd", "sc.exe",
                           "net.exe", "net1.exe", "at.exe",
                           "schtasks.exe", "reg.exe", "regsvr32.exe"})


# ── Hashing helpers ────────────────────────────────────────────────────────────

def _md5_int(s: str) -> int:
    """32-bit deterministic hash of a string (full path)."""
    if not s or str(s).lower() in ("", "none", "nan", "-"):
        return 0
    return int(hashlib.md5(str(s).lower().encode()).hexdigest()[:8], 16)


def _basename_md5(path_str: str) -> int:
    """MD5 hash of the basename only — path-variation agnostic."""
    if not path_str or str(path_str).lower() in ("", "none", "nan", "-"):
        return 0
    name = str(path_str).replace("\\", "/").split("/")[-1].lower()
    return int(hashlib.md5(name.encode()).hexdigest()[:8], 16)


def _basename(path_str: str) -> str:
    return str(path_str).replace("\\", "/").split("/")[-1].lower() if path_str else ""


# ── Main inference function ────────────────────────────────────────────────────

def build_host_feature_vector_v3(
    event: Dict[str, Any],
    feature_names: List[str] = V3_HOST_FEATURE_NAMES,
) -> np.ndarray:
    """
    Convert a VetraGuard host telemetry event dict → float32 vector aligned
    to the V3 training-time feature schema.

    Accepts both Sysmon-style keys (process_image, parent_image, GrantedAccess)
    and VetraGuard normalised keys (process_name, parent_process_name).
    All fields default to 0 / empty string when absent.
    """
    # ── Pull raw strings ───────────────────────────────────────────────────────
    event_id_raw      = event.get("event_id", -1)
    process_image     = str(event.get("process_image",  event.get("process_name", "")) or "")
    parent_image      = str(event.get("parent_image",   event.get("parent_process_name", "")) or "")
    target_image      = str(event.get("target_image",   event.get("TargetImage", "")) or "")
    cmdline           = str(event.get("cmdline",        event.get("CommandLine", "")) or "")
    user_sid          = str(event.get("user_sid",       event.get("user", "")) or "")
    granted_access_s  = str(event.get("granted_access", event.get("GrantedAccess", "0")) or "0")

    try:
        event_id = int(event_id_raw)
    except (ValueError, TypeError):
        event_id = -1

    # Parse hex or decimal granted_access
    try:
        ga_s = granted_access_s.strip().lower()
        granted_access = int(ga_s, 16) if ga_s.startswith("0x") else int(ga_s)
    except (ValueError, TypeError):
        granted_access = 0

    # ── is_lsass_target ───────────────────────────────────────────────────────
    is_lsass_target = int(
        "lsass" in target_image.lower() or "lsass" in process_image.lower()
    )

    # ── Hashes ────────────────────────────────────────────────────────────────
    # ── process_category ──────────────────────────────────────────────────────
    proc_base = _basename(process_image)
    if proc_base in _BROWSER_NAMES:
        process_category = 1
    elif proc_base in {"lsass.exe", "winlogon.exe", "services.exe", "svchost.exe", "csrss.exe", "smss.exe", "wininit.exe", "lsm.exe"}:
        process_category = 2
    elif proc_base in {"explorer.exe", "taskmgr.exe", "control.exe"}:
        process_category = 3
    elif proc_base in {"language_server.exe", "python.exe", "git.exe", "node.exe", "devenv.exe"}:
        process_category = 4
    elif proc_base in _REMOTE_TOOLS:
        process_category = 5
    elif proc_base in _SHELL_NAMES:
        process_category = 6
    else:
        process_category = 0

    # ── user_privilege features ──────────────────────────────────────────────
    s_sid = user_sid.lower()
    is_system_account = int("s-1-5-18" in s_sid or "system" in s_sid)
    is_network_svc    = int("s-1-5-20" in s_sid or "network service" in s_sid)
    is_local_admin    = int(s_sid.endswith("-500") or "-500" in s_sid or "administrator" in s_sid or "s-1-5-32-544" in s_sid)

    # ── reg_category features ───────────────────────────────────────────────
    tobj_s = str(event.get("target_object", event.get("TargetObject", "")) or "").lower()
    if not tobj_s or tobj_s in ("none", "nan", "-"):
        reg_category = 0
    elif "\\run\\" in tobj_s or "\\runonce\\" in tobj_s:
        reg_category = 1
    elif "currentcontrolset\\services\\" in tobj_s:
        reg_category = 2
    elif "\\lsa\\" in tobj_s or "\\sam\\" in tobj_s:
        reg_category = 3
    elif "\\policies\\" in tobj_s:
        reg_category = 4
    elif "\\winlogon\\" in tobj_s:
        reg_category = 5
    else:
        reg_category = 0

    # ── file_extension features ──────────────────────────────────────────────
    tfn_s = str(event.get("target_filename", event.get("TargetFilename", "")) or "").lower()
    _EXEC_EXTS   = {".exe", ".dll", ".sys", ".bat", ".cmd", ".ps1", ".vbs", ".js", ".scr", ".msi", ".pif", ".hta", ".cpl"}
    _ARCHIVE_EXTS = {".zip", ".rar", ".7z", ".tar", ".gz", ".cab", ".bz2"}
    _RANSOM_EXTS  = {".locked", ".crypt", ".crypto", ".enc", ".lock", ".ryuk", ".wanacry", ".mamba"}
    
    if not tfn_s or tfn_s in ("none", "nan", "-"):
        is_exec_ext = 0
        is_archive_ext = 0
        is_ransom_ext = 0
    else:
        dot_idx = tfn_s.rfind(".")
        ext = tfn_s[dot_idx:] if dot_idx != -1 else ""
        is_exec_ext    = int(ext in _EXEC_EXTS)
        is_archive_ext = int(ext in _ARCHIVE_EXTS)
        is_ransom_ext  = int(ext in _RANSOM_EXTS)

    # ── Hashes ────────────────────────────────────────────────────────────────
    parent_name_hash   = _basename_md5(parent_image)
    target_name_hash   = _basename_md5(target_image)
    process_image_hash = _md5_int(process_image)
    cmdline_hash       = _md5_int(cmdline)
    parent_image_hash  = _md5_int(parent_image)
    target_image_hash  = _md5_int(target_image)
    user_sid_hash      = _md5_int(user_sid)
    ancestry_hash      = int(parent_name_hash ^ cmdline_hash)

    # ── Path flags ────────────────────────────────────────────────────────────
    pl = process_image.lower()
    is_system32_path = int(_SYSTEM32_LOWER in pl)
    is_temp_path     = int(any(t in pl for t in _TEMP_TOKENS))
    is_user_path     = int("\\users\\" in pl and not is_system32_path)
    path_depth       = pl.replace("/", "\\").count("\\")

    # ── CommandLine features ──────────────────────────────────────────────────
    cl = cmdline.lower()
    cmdline_length      = len(cl)
    cmdline_has_encoded = int(
        "-enc" in cl or "-encodedcommand" in cl
        or "-e " in cl or "frombase64string" in cl
    )
    cmdline_has_net_arg = int(bool(_IP_RE.search(cl)) or bool(_URL_RE.search(cl)))

    # ── EventID one-hot ───────────────────────────────────────────────────────
    eid_flags = {e: int(event_id == e) for e in _EID_FLAGS}

    # ── GrantedAccess bit decomposition ──────────────────────────────────────
    ga_bits = {f"ga_bit_{b}": int((granted_access >> b) & 1) for b in range(16)}

    ga_vm_read       = int((granted_access & 0x0010) != 0)
    ga_all_access    = int((granted_access & 0x1FFFFF) == 0x1FFFFF)
    ga_query_limited = int((granted_access & 0x1000) != 0)

    # ── Target process identity ───────────────────────────────────────────────
    tgt_base = _basename(target_image)
    target_is_browser  = int(tgt_base in _BROWSER_NAMES)
    target_is_winlogon = int(tgt_base == "winlogon.exe")
    target_is_explorer = int(tgt_base == "explorer.exe")
    target_is_svchost  = int(tgt_base == "svchost.exe")

    # ── Tier 3.2: CredentialDumping features ─────────────────────────────
    parent_base = _basename(parent_image)
    is_shell = int(parent_base in _SHELL_NAMES)
    parent_is_cmd = int(parent_base == "cmd.exe")
    parent_is_shell = is_shell
    
    parent_child_mismatch = int(
        is_shell == 1 and is_lsass_target == 1 and proc_base != "lsass.exe"
    )
    
    cl_lower = cmdline.lower()
    ancestry_depth = (
        cl_lower.count("|") + cl_lower.count(";") + cl_lower.count("&&") + cl_lower.count("invoke-")
    )

    # ── Tier 3.3: LateralMovement features ──────────────────────────────
    has_remote_ip_in_cmdline = int(
        bool(_IP_RE.search(cmdline)) or bool(_UNC_RE.search(cmdline))
    )
    is_remote_tool = int(
        proc_base in _REMOTE_TOOLS or parent_base in _REMOTE_TOOLS
    )

    # ── Assemble ──────────────────────────────────────────────────────────────
    feat_map: Dict[str, float] = {
        "event_id":            float(event_id),
        "granted_access":      float(granted_access),
        "is_lsass_target":     float(is_lsass_target),
        "process_category":    float(process_category),
        "parent_name_hash":    float(parent_name_hash),
        "target_name_hash":    float(target_name_hash),
        "process_image_hash":  float(process_image_hash),
        "cmdline_hash":        float(cmdline_hash),
        "parent_image_hash":   float(parent_image_hash),
        "target_image_hash":   float(target_image_hash),
        "user_sid_hash":       float(user_sid_hash),
        "ancestry_hash":       float(ancestry_hash),
        "is_system32_path":    float(is_system32_path),
        "is_temp_path":        float(is_temp_path),
        "is_user_path":        float(is_user_path),
        "path_depth":          float(path_depth),
        "cmdline_length":      float(cmdline_length),
        "cmdline_has_encoded": float(cmdline_has_encoded),
        "cmdline_has_net_arg": float(cmdline_has_net_arg),
        **{f"is_eid_{e}": float(eid_flags[e]) for e in _EID_FLAGS},
        **{k: float(v) for k, v in ga_bits.items()},
        "ga_vm_read":          float(ga_vm_read),
        "ga_all_access":       float(ga_all_access),
        "ga_query_limited":    float(ga_query_limited),
        "target_is_browser":   float(target_is_browser),
        "target_is_winlogon":  float(target_is_winlogon),
        "target_is_explorer":  float(target_is_explorer),
        "target_is_svchost":   float(target_is_svchost),
        "parent_is_cmd":            float(parent_is_cmd),
        "parent_is_shell":          float(parent_is_shell),
        "parent_child_mismatch":    float(parent_child_mismatch),
        "ancestry_depth":           float(ancestry_depth),
        "has_remote_ip_in_cmdline": float(has_remote_ip_in_cmdline),
        "is_remote_tool":           float(is_remote_tool),
        "is_system_account":        float(is_system_account),
        "is_local_admin":           float(is_local_admin),
        "is_network_svc":           float(is_network_svc),
        "reg_category":             float(reg_category),
        "is_exec_ext":              float(is_exec_ext),
        "is_archive_ext":           float(is_archive_ext),
        "is_ransom_ext":            float(is_ransom_ext),
    }

    return np.array([feat_map.get(f, 0.0) for f in feature_names], dtype=np.float32)
