"""
VetraGuard ML Pipeline — Host Feature Engineering
==================================================
Loads Splunk Attack Data real log files, parses them across
three on-disk formats, engineers host behavioural features,
and assigns MITRE ATT&CK labels from the directory structure.

Actual repo layout after cleanup:
    splunk_attack_data/
        datasets/
            attack_techniques/
                T1003/
                    credential_extraction/
                        mimikatzwindows-sysmon.log   ← Sysmon XML (format='xml')
                        logAllMimikatzModules.log    ← Win Security Evt 4688 text (format='wsecevt')
                T1059/
                    ...

Supported formats
-----------------
xml       : Sysmon XML  (<Event xmlns='…'>)
wsecevt   : Windows Security Event Log key=value text (EventCode=4688)
json      : JSON-lines Sysmon export (less common)
"""
from __future__ import annotations

import json
import math
import re
import xml.etree.ElementTree as ET
from pathlib import Path
from typing import Dict, Iterator, List, Optional

import mmh3
import numpy as np
import pandas as pd
from tqdm.auto import tqdm

from config import (
    HOST_SPLUNK_DIR,
    SHELL_PROCESSES,
    SYSMON_EVENT_MAP,
    technique_to_label,
)

# Actual data lives under datasets/attack_techniques/
_ATTACK_TECHNIQUES_DIR = HOST_SPLUNK_DIR / "datasets" / "attack_techniques"

# XML namespace used in Windows Event Log XML
_NS = "http://schemas.microsoft.com/win/2004/08/events/event"


# ── File discovery ────────────────────────────────────────────────────────────

def discover_log_files(root: Path = _ATTACK_TECHNIQUES_DIR) -> pd.DataFrame:
    """
    Walk root directory and return a DataFrame with columns:
        file_path | technique_id | label | format (xml|wsecevt|json|unknown)

    Labels are derived from the first path component relative to root that
    matches a T\\d{4} pattern.  Skips LFS pointer stubs and files < 200 bytes.
    """
    records = []
    for fp in sorted(root.rglob("*.log")) + sorted(root.rglob("*.json")):
        # Skip tiny files (LFS pointers are ≈130 bytes)
        if fp.stat().st_size < 200:
            continue

        parts = fp.relative_to(root).parts
        technique_id = None
        for part in parts:
            if re.match(r"T\d{4}", part, re.IGNORECASE):
                technique_id = part.upper()
                break
        if technique_id is None:
            continue  # not under a T-code folder — skip

        fmt = _detect_format(fp)
        if fmt == "lfs":
            continue  # still a pointer

        records.append({
            "file_path"    : fp,
            "technique_id" : technique_id,
            "label"        : technique_to_label(technique_id),
            "format"       : fmt,
        })

    df = pd.DataFrame(records)
    print(f"[discover] Root       : {root}")
    print(f"[discover] Log files  : {len(df)}")
    if len(df):
        print(f"[discover] Formats    : {df['format'].value_counts().to_dict()}")
        print("[discover] Technique breakdown:")
        for t, n in df["technique_id"].value_counts().items():
            lbl = technique_to_label(t)
            print(f"  {t:20s}: {n:3d} file(s)  ->  {lbl}")
    return df


def _detect_format(fp: Path) -> str:
    """
    Peek at the first non-empty line to decide format.
    Returns: 'xml' | 'wsecevt' | 'json' | 'lfs' | 'unknown'
    """
    try:
        with fp.open("r", encoding="utf-8", errors="replace") as fh:
            for line in fh:
                line = line.strip()
                if not line:
                    continue
                if "git-lfs.github.com" in line:
                    return "lfs"
                if line.startswith("<"):
                    return "xml"
                if line.startswith("{"):
                    return "json"
                # Windows Security Event Log text format starts with a date stamp
                # e.g. "09/17/2020 06:59:02 PM"
                if re.match(r"\d{2}/\d{2}/\d{4}", line):
                    return "wsecevt"
                # Or "LogName=Security"
                if line.startswith("LogName="):
                    return "wsecevt"
                return "unknown"
    except Exception:
        pass
    return "unknown"


# ── Sysmon XML parsing ────────────────────────────────────────────────────────

def _parse_xml_file(fp: Path) -> Iterator[dict]:
    """
    Yield raw event dicts from a Sysmon XML log file.
    Handles:
      - One <Event> per line (most common in Splunk Attack Data)
      - Multi-event wrapped in <Events>…</Events>
    """
    text = fp.read_text(encoding="utf-8", errors="replace")

    # Fast path: one bare <Event> per line
    for line in text.splitlines():
        line = line.strip()
        if not line.startswith("<Event"):
            continue
        try:
            yield _extract_sysmon_dict(ET.fromstring(line))
        except ET.ParseError:
            pass

    # If nothing yielded yet, try wrapped document
    if not text.strip().startswith("<Event"):
        wrapped = text.strip()
        if not wrapped.startswith("<?xml") and not wrapped.startswith("<Events"):
            wrapped = f"<Events>{wrapped}</Events>"
        try:
            root_el = ET.fromstring(wrapped)
            for evt in (root_el.findall(f"{{{_NS}}}Event") or root_el.findall("Event")):
                yield _extract_sysmon_dict(evt)
        except ET.ParseError:
            pass


def _extract_sysmon_dict(event_el: ET.Element) -> dict:
    """Pull relevant fields from a <Event> Sysmon XML element into a flat dict."""
    def find(tag: str) -> Optional[ET.Element]:
        el = event_el.find(f"{{{_NS}}}{tag}")
        return el if el is not None else event_el.find(tag)

    system     = find("System")
    event_data = find("EventData")

    event_id = -1
    timestamp = ""
    computer  = ""
    if system is not None:
        eid_el = (system.find(f"{{{_NS}}}EventID") or system.find("EventID"))
        if eid_el is not None:
            try:
                event_id = int(eid_el.text or -1)
            except ValueError:
                pass
        tc_el = (system.find(f"{{{_NS}}}TimeCreated") or system.find("TimeCreated"))
        if tc_el is not None:
            timestamp = tc_el.get("SystemTime", "")
        comp_el = (system.find(f"{{{_NS}}}Computer") or system.find("Computer"))
        if comp_el is not None:
            computer = comp_el.text or ""

    data: dict = {"event_id": event_id, "timestamp": timestamp, "computer": computer}
    if event_data is not None:
        for child in event_data:
            name = child.get("Name", child.tag)
            data[name] = child.text or ""
    return data


# ── Windows Security Event Log 4688 text parser ───────────────────────────────

def _parse_wsecevt_file(fp: Path) -> Iterator[dict]:
    """
    Parse Windows Security Event Log text files (EventCode=4688 — Process Creation).

    Format is key-value pairs per event, separated by blank lines.
    Example:
        09/17/2020 06:59:02 PM
        LogName=Security
        EventCode=4688
        ...
        Message=A new process has been created.
            New Process Name:   C:\\Windows\\System32\\cmd.exe
            Process Command Line:   cmd.exe /c whoami
            Creator Process Name:   C:\\Windows\\explorer.exe
            ...
    We synthesise a Sysmon-compatible dict with event_id=1 for 4688 events.
    """
    text = fp.read_text(encoding="utf-8", errors="replace")

    # Split into blocks separated by blank lines then a timestamp
    # A new event starts at a line matching MM/DD/YYYY
    blocks: list[list[str]] = []
    current: list[str] = []
    for line in text.splitlines():
        if re.match(r"\d{2}/\d{2}/\d{4}", line.strip()):
            if current:
                blocks.append(current)
            current = [line]
        else:
            current.append(line)
    if current:
        blocks.append(current)

    for block in blocks:
        rec: dict[str, str] = {}
        msg_mode = False
        for line in block:
            stripped = line.strip()
            if not stripped:
                continue
            if "=" in stripped and not msg_mode:
                key, _, val = stripped.partition("=")
                rec[key.strip()] = val.strip()
            elif stripped.startswith("Message="):
                msg_mode = True
            elif msg_mode:
                # Key: Value inside the Message block (indented)
                if ":" in stripped:
                    k, _, v = stripped.partition(":")
                    rec[f"msg_{k.strip().replace(' ', '_')}"] = v.strip()

        event_code_str = rec.get("EventCode", "-1")
        try:
            event_code = int(event_code_str)
        except ValueError:
            continue

        # Only process EventCode 4688 (Process Creation) — maps to Sysmon EID 1
        if event_code != 4688:
            continue

        # Map 4688 fields → Sysmon-compatible field names
        image        = rec.get("msg_New_Process_Name", "")
        parent_image = rec.get("msg_Creator_Process_Name", "")
        cmdline      = rec.get("msg_Process_Command_Line", "")
        user_account = rec.get("msg_Account_Name", "")
        user_domain  = rec.get("msg_Account_Domain", "")
        computer     = rec.get("ComputerName", "")
        ts_raw       = block[0].strip() if block else ""  # "MM/DD/YYYY HH:MM:SS AM/PM"

        # Convert timestamp to ISO-like for our hour extractor
        try:
            from datetime import datetime
            ts_dt = datetime.strptime(ts_raw, "%m/%d/%Y %I:%M:%S %p")
            timestamp = ts_dt.strftime("%Y-%m-%dT%H:%M:%S")
        except ValueError:
            timestamp = ""

        yield {
            "event_id"      : 1,          # treat as ProcessCreate (EID 1)
            "timestamp"     : timestamp,
            "computer"      : computer,
            "Image"         : image,
            "CommandLine"   : cmdline,
            "ParentImage"   : parent_image,
            "User"          : f"{user_domain}\\{user_account}" if user_domain else user_account,
            "IntegrityLevel": "high" if "High Mandatory" in block.__str__() else "",
            "TargetFilename": "",
            "TargetObject"  : "",
        }


# ── JSON parsing ──────────────────────────────────────────────────────────────

def _parse_json_file(fp: Path) -> Iterator[dict]:
    """Yield raw event dicts from JSON-lines Sysmon export files."""
    with fp.open("r", encoding="utf-8", errors="replace") as fh:
        for line in fh:
            line = line.strip()
            if not line:
                continue
            try:
                obj = json.loads(line)
                if "result" in obj:
                    obj = obj["result"]
                event_id = int(obj.get("EventID", obj.get("event_id", -1)))
                yield {
                    "event_id"      : event_id,
                    "timestamp"     : obj.get("_time", obj.get("timestamp", "")),
                    "computer"      : obj.get("ComputerName", obj.get("computer", "")),
                    "Image"         : obj.get("Image", ""),
                    "CommandLine"   : obj.get("CommandLine", ""),
                    "ParentImage"   : obj.get("ParentImage", ""),
                    "User"          : obj.get("User", ""),
                    "IntegrityLevel": obj.get("IntegrityLevel", ""),
                    "TargetFilename": obj.get("TargetFilename", ""),
                    "TargetObject"  : obj.get("TargetObject", ""),
                    "SourceImage"   : obj.get("SourceImage", ""),
                    "GrantedAccess" : obj.get("GrantedAccess", ""),
                    "QueryName"     : obj.get("QueryName", ""),
                }
            except (json.JSONDecodeError, ValueError):
                continue


# ── Routing ───────────────────────────────────────────────────────────────────

_PARSERS = {
    "xml"     : _parse_xml_file,
    "wsecevt" : _parse_wsecevt_file,
    "json"    : _parse_json_file,
    "unknown" : _parse_xml_file,  # try XML as fallback
}

# EventIDs we accept from any format (set 1 covers both Sysmon EID 1 and 4688 mapped to 1)
_ACCEPTED_EIDS = set(SYSMON_EVENT_MAP.keys()) | {1}


# ── Loading all files ─────────────────────────────────────────────────────────

def load_sysmon_events(file_manifest: pd.DataFrame) -> pd.DataFrame:
    """
    Parse every log file in the manifest and return a unified DataFrame
    of host events with ground-truth labels.
    Prints per-format and per-EventID counts for easy debugging.
    """
    all_records: list = []
    skipped = 0
    fmt_counts: dict = {}

    for _, row in tqdm(file_manifest.iterrows(), total=len(file_manifest), desc="Parsing logs"):
        fp: Path  = row["file_path"]
        label: str = row["label"]
        fmt: str   = row["format"]
        parser = _PARSERS.get(fmt, _parse_xml_file)
        n_before = len(all_records)
        try:
            for evt in parser(fp):
                if evt.get("event_id") not in _ACCEPTED_EIDS:
                    continue
                evt["label"] = label
                all_records.append(evt)
        except Exception as exc:
            print(f"  WARN [{fp.name}]: {exc}")
            skipped += 1
        fmt_counts[fmt] = fmt_counts.get(fmt, 0) + (len(all_records) - n_before)

    df = pd.DataFrame(all_records)
    print(f"\n[load] Total events parsed : {len(df):,}  (files skipped: {skipped})")
    print(f"[load] Events by format    : {fmt_counts}")
    if len(df):
        print("[load] EventID breakdown:")
        for eid, n in df["event_id"].value_counts().items():
            label_name = SYSMON_EVENT_MAP.get(eid, "ProcessCreate" if eid == 1 else "?")
            print(f"  EID {eid:2d} ({label_name:22s}): {n:>8,}")
        print("[load] Label distribution:")
        for lbl, n in df["label"].value_counts().items():
            print(f"  {lbl:30s}: {n:>8,}")
    return df


# ── Feature Engineering ───────────────────────────────────────────────────────

def _proc_name(path: str) -> str:
    """Extract lowercase filename from a full image path."""
    return Path(path).name.lower() if path else ""


def _jaccard_trigrams(s1: str, s2: str) -> float:
    """Character trigram Jaccard similarity between two strings."""
    if len(s1) < 3 or len(s2) < 3:
        return 0.0
    t1 = {s1[i: i + 3] for i in range(len(s1) - 2)}
    t2 = {s2[i: i + 3] for i in range(len(s2) - 2)}
    return len(t1 & t2) / len(t1 | t2)


_INTEGRITY_ORD = {"low": 1, "medium": 2, "high": 3, "system": 4}
_ACTION_ORD    = {"create": 1, "write": 2, "modify": 2, "delete": 3,
                  "rename": 4, "read": 5, "execute": 6, "open": 7, "set": 2}


# ── CredentialDumping-specific constants ─────────────────────────────────────
# GrantedAccess bitmasks used by LSASS dumpers (mimikatz, procdump, comsvcs)
_SUSPICIOUS_ACCESS: set[str] = {
    "0x1010", "0x1410", "0x1430", "0x143a", "0x1f3fff",
    "0x001fffff", "0x1fffff", "0x40", "0x1438", "0x147a",
}
# Known credential-dumping tool filenames (lowercase)
_CRED_DUMP_TOOLS: set[str] = {
    "mimikatz.exe", "mimikatz64.exe",
    "procdump.exe", "procdump64.exe",
    "comsvcs.dll",
    "wce.exe", "pwdump.exe", "gsecdump.exe", "fgdump.exe",
    "lsassy.exe", "nanodump.exe", "pypykatz.exe",
    "mimilib.dll", "sekurlsa.dll",
}


def extract_host_features(df: pd.DataFrame) -> pd.DataFrame:
    """
    Convert raw event DataFrame -> ML-ready feature matrix (23 features + label).

    Original 17 features:
      proc_name_hash, parent_name_hash, pc_similarity,
      cmdline_len, is_shell_proc, is_lol_parent,
      integrity_level, action_ord,
      obj_process, obj_file, obj_registry, obj_network, obj_module,
      hour_sin, hour_cos, is_privileged, path_depth

    New CredentialDumping features (+6):
      is_lsass_target    -- TargetImage or Image contains lsass.exe
      granted_access_high-- GrantedAccess in known LSASS dump bitmasks
      is_cred_dump_tool  -- process name is a known credential dump tool
      creates_dmp_file   -- TargetFilename ends in .dmp/.dump/.bin
      is_process_access  -- EventID 10 (ProcessAccess, used by LSASS read)
      is_remote_thread   -- EventID 8 (CreateRemoteThread, injection-based dump)
    """
    feats = pd.DataFrame(index=df.index)

    def col(name: str) -> pd.Series:
        return df[name].fillna("") if name in df.columns else pd.Series("", index=df.index)

    image        = col("Image")
    parent_image = col("ParentImage")
    cmdline      = col("CommandLine")
    integrity    = col("IntegrityLevel").str.lower()
    file_path    = col("TargetFilename")
    user         = col("User").str.upper()
    event_id     = df["event_id"] if "event_id" in df.columns else pd.Series(-1, index=df.index)
    target_image = col("TargetImage")
    granted_acc  = col("GrantedAccess").str.lower().str.strip()

    proc_names   = image.apply(_proc_name)
    parent_names = parent_image.apply(_proc_name)

    # ── Original 17 features ──────────────────────────────────────────────────
    feats["proc_name_hash"]  = proc_names.apply(
        lambda n: mmh3.hash(n, signed=False) % (2 ** 20)).astype("float32")
    feats["parent_name_hash"] = parent_names.apply(
        lambda n: mmh3.hash(n, signed=False) % (2 ** 20)).astype("float32")
    feats["pc_similarity"]   = pd.Series(
        [_jaccard_trigrams(c, p) for c, p in zip(proc_names, parent_names)],
        index=df.index, dtype="float32")
    feats["cmdline_len"]     = cmdline.str.len().clip(upper=1000).astype("float32")
    feats["is_shell_proc"]   = proc_names.isin(SHELL_PROCESSES).astype("float32")
    feats["is_lol_parent"]   = parent_names.isin(SHELL_PROCESSES).astype("float32")
    feats["integrity_level"] = integrity.map(_INTEGRITY_ORD).fillna(0).astype("float32")
    feats["action_ord"]      = pd.Series(0.0, index=df.index, dtype="float32")

    for flag_name, eid in [("obj_process", 1), ("obj_network", 3),
                            ("obj_module",  7), ("obj_file",   11),
                            ("obj_registry", 12)]:
        feats[flag_name] = (event_id == eid).astype("float32")

    def _hour(ts: str) -> float:
        try:
            return float(ts[11:13])
        except (IndexError, ValueError):
            return 0.0

    hours = col("timestamp").apply(_hour)
    feats["hour_sin"] = hours.apply(lambda h: math.sin(2 * math.pi * h / 24)).astype("float32")
    feats["hour_cos"] = hours.apply(lambda h: math.cos(2 * math.pi * h / 24)).astype("float32")
    feats["is_privileged"] = user.str.contains("SYSTEM|ADMINISTRATOR", na=False).astype("float32")
    feats["path_depth"]    = file_path.str.count(r"[/\\]").clip(upper=15).astype("float32")

    # ── New CredentialDumping features (#18-23) ───────────────────────────────
    # 18. Target process is LSASS (ProcessAccess / CreateRemoteThread target)
    feats["is_lsass_target"] = (
        target_image.str.lower().str.contains("lsass", na=False)
        | image.str.lower().str.contains("lsass", na=False)
    ).astype("float32")

    # 19. GrantedAccess bitmask matches known LSASS dumper patterns
    feats["granted_access_high"] = granted_acc.isin(_SUSPICIOUS_ACCESS).astype("float32")

    # 20. Process image is a known credential dump tool
    feats["is_cred_dump_tool"] = proc_names.isin(_CRED_DUMP_TOOLS).astype("float32")

    # 21. File created with a dump extension (.dmp, .dump, .bin)
    feats["creates_dmp_file"] = (
        file_path.str.lower()
        .str.contains(r"\.(dmp|dump|bin)$", regex=True, na=False)
    ).astype("float32")

    # 22. EventID 10 — ProcessAccess (the primary mechanism for LSASS reads)
    feats["is_process_access"] = (event_id == 10).astype("float32")

    # 23. EventID 8 — CreateRemoteThread (injection-based credential theft)
    feats["is_remote_thread"] = (event_id == 8).astype("float32")

    # ── CommandLine keyword features (#24-29) ─────────────────────────────────
    # Lowercase command line for all keyword checks
    cmdline_lc = cmdline.str.lower().fillna("")

    # 24. Credential dumping keywords in command line
    #     Targets: mimikatz commands, DCSync, NTDS, procdump, comsvcs minidump
    _cred_kws = (
        r"sekurlsa|lsadump|dcsync|ntds\.dit|minidump|comsvcs"
        r"|hashdump|wce\s|lsass\.dmp|procdump|dumpcreds"
    )
    feats["has_cred_keywords"] = (
        cmdline_lc.str.contains(_cred_kws, regex=True, na=False)
    ).astype("float32")

    # 25. Persistence keywords in command line
    #     Targets: registry Run key, scheduled tasks, startup folder modifications
    _pers_kws = (
        r"reg\s+add|schtasks|currentversion\\run|startup"
        r"|new-scheduledtask|register-scheduledtask"
        r"|set-itemproperty.*run"
    )
    feats["has_persistence_keywords"] = (
        cmdline_lc.str.contains(_pers_kws, regex=True, na=False)
    ).astype("float32")

    # 26. Encoded / obfuscated command (PowerShell -EncodedCommand or -enc)
    _enc_kws = r"-encodedcommand|-enc\s+[a-z0-9+/]{20}|frombase64string"
    feats["has_encoded_cmd"] = (
        cmdline_lc.str.contains(_enc_kws, regex=True, na=False)
    ).astype("float32")

    # 27. Download / staging keywords (execution via download)
    _dl_kws = (
        r"downloadstring|downloadfile|webclient|invoke-webrequest"
        r"|wget\s|curl\s|bitsadmin|certutil.*-url"
    )
    feats["has_download"] = (
        cmdline_lc.str.contains(_dl_kws, regex=True, na=False)
    ).astype("float32")

    # 28. Shannon entropy of command line (high = obfuscated/encoded payload)
    def _entropy(s: str) -> float:
        if not s:
            return 0.0
        from collections import Counter
        freq = Counter(s)
        total = len(s)
        return -sum((c / total) * math.log2(c / total) for c in freq.values())

    feats["cmdline_entropy"] = (
        cmdline.apply(_entropy).clip(upper=8).astype("float32")
    )

    # 29. Process injection / shellcode keywords
    _inj_kws = (
        r"virtualallocex|writeprocessmemory|createremotethread"
        r"|shellcode|inject|reflective|loadlibrary"
    )
    feats["has_injection_keywords"] = (
        cmdline_lc.str.contains(_inj_kws, regex=True, na=False)
    ).astype("float32")

    feats["label"] = df["label"].values
    print(f"[features] Matrix  : {feats.shape}  (29 features + label)")
    print(f"[features] Labels  : {feats['label'].value_counts().to_dict()}")
    # Fill rates for new features
    new_feats = [
        "is_lsass_target", "granted_access_high", "is_cred_dump_tool",
        "creates_dmp_file", "is_process_access", "is_remote_thread",
        "has_cred_keywords", "has_persistence_keywords", "has_encoded_cmd",
        "has_download", "cmdline_entropy", "has_injection_keywords",
    ]
    print("[features] Key feature fill rates:")
    for f in new_feats:
        if f == "cmdline_entropy":
            print(f"  {f:30s}: mean={feats[f].mean():.2f}  max={feats[f].max():.2f}")
        else:
            pct = 100 * feats[f].sum() / max(len(feats), 1)
            print(f"  {f:30s}: {int(feats[f].sum()):>7,}  ({pct:.2f}%)")
    return feats.reset_index(drop=True)


# ── Inference-time vector ─────────────────────────────────────────────────────

HOST_FEATURE_NAMES: List[str] = [
    # Original 17
    "proc_name_hash", "parent_name_hash", "pc_similarity",
    "cmdline_len", "is_shell_proc", "is_lol_parent",
    "integrity_level", "action_ord",
    "obj_process", "obj_file", "obj_registry", "obj_network", "obj_module",
    "hour_sin", "hour_cos",
    "is_privileged", "path_depth",
    # CredentialDumping / LSASS features (+6)
    "is_lsass_target", "granted_access_high", "is_cred_dump_tool",
    "creates_dmp_file", "is_process_access", "is_remote_thread",
    # CommandLine keyword features (+6)
    "has_cred_keywords", "has_persistence_keywords", "has_encoded_cmd",
    "has_download", "cmdline_entropy", "has_injection_keywords",
]


def build_host_feature_vector(event: dict, feature_names: List[str]) -> np.ndarray:
    """
    Convert a VetraGuard host telemetry event dict → fixed float32 feature vector.
    Mirrors extract_host_features() for inference-time use in ml_engine.py.
    """
    proc_name   = _proc_name(event.get("process_name", ""))
    parent_name = _proc_name(event.get("parent_process_name", ""))
    cmdline     = event.get("cmdline", "")
    integrity   = event.get("privilege_level", "").lower()
    user        = event.get("user", "").upper()
    file_path   = event.get("file_path", "")
    ts          = event.get("timestamp", "")
    event_id    = int(event.get("event_id", -1))

    try:
        hour = float(ts[11:13])
    except (IndexError, ValueError):
        hour = 0.0

    target_image = event.get("target_image", event.get("TargetImage", "")).lower()
    granted_acc  = event.get("granted_access", event.get("GrantedAccess", "")).lower().strip()

    feat_map = {
        # Original 17
        "proc_name_hash"  : mmh3.hash(proc_name, signed=False) % (2 ** 20),
        "parent_name_hash": mmh3.hash(parent_name, signed=False) % (2 ** 20),
        "pc_similarity"   : _jaccard_trigrams(proc_name, parent_name),
        "cmdline_len"     : min(len(cmdline), 1000),
        "is_shell_proc"   : float(proc_name in SHELL_PROCESSES),
        "is_lol_parent"   : float(parent_name in SHELL_PROCESSES),
        "integrity_level" : _INTEGRITY_ORD.get(integrity, 0),
        "action_ord"      : 0.0,
        "obj_process"     : float(event_id == 1),
        "obj_file"        : float(event_id == 11),
        "obj_registry"    : float(event_id == 12),
        "obj_network"     : float(event_id == 3),
        "obj_module"      : float(event_id == 7),
        "hour_sin"        : math.sin(2 * math.pi * hour / 24),
        "hour_cos"        : math.cos(2 * math.pi * hour / 24),
        "is_privileged"   : float("SYSTEM" in user or "ADMINISTRATOR" in user),
        "path_depth"      : min(file_path.count("/") + file_path.count("\\"), 15),
        # CredentialDumping / LSASS features
        "is_lsass_target"    : float("lsass" in target_image or "lsass" in proc_name),
        "granted_access_high": float(granted_acc in _SUSPICIOUS_ACCESS),
        "is_cred_dump_tool"  : float(proc_name in _CRED_DUMP_TOOLS),
        "creates_dmp_file"   : float(file_path.lower().endswith((".dmp", ".dump", ".bin"))),
        "is_process_access"  : float(event_id == 10),
        "is_remote_thread"   : float(event_id == 8),
        # CommandLine keyword features
        "has_cred_keywords"       : float(bool(re.search(
            r"sekurlsa|lsadump|dcsync|ntds\.dit|minidump|comsvcs"
            r"|hashdump|wce\s|lsass\.dmp|procdump|dumpcreds",
            cmdline.lower()))) if cmdline else 0.0,
        "has_persistence_keywords": float(bool(re.search(
            r"reg\s+add|schtasks|currentversion\\run|startup"
            r"|new-scheduledtask|register-scheduledtask",
            cmdline.lower()))) if cmdline else 0.0,
        "has_encoded_cmd"         : float(bool(re.search(
            r"-encodedcommand|-enc\s+[a-z0-9+/]{20}|frombase64string",
            cmdline.lower()))) if cmdline else 0.0,
        "has_download"            : float(bool(re.search(
            r"downloadstring|downloadfile|webclient|invoke-webrequest"
            r"|wget\s|curl\s|bitsadmin|certutil.*-url",
            cmdline.lower()))) if cmdline else 0.0,
        "cmdline_entropy"         : min(__import__('math').log2(max(
            len(set(cmdline)), 1)) if cmdline else 0.0, 8.0),
        "has_injection_keywords"  : float(bool(re.search(
            r"virtualallocex|writeprocessmemory|createremotethread"
            r"|shellcode|inject|reflective",
            cmdline.lower()))) if cmdline else 0.0,
    }
    return np.array([feat_map.get(f, 0.0) for f in feature_names], dtype=np.float32)
