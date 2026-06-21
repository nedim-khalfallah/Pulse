"""
host/src/data_loader.py — loads all 3 host datasets into a unified schema.

Canonical output columns
------------------------
event_id, process_image, process_image_hash,
cmdline, cmdline_hash, parent_image, parent_image_hash,
parent_cmdline, user_sid,
granted_access, target_image, target_image_hash,
is_lsass_target,
label, is_malicious

Sources
-------
- Splunk Attack Data (existing ml/data/host/splunk_attack_data/)
  Sysmon XML logs with MITRE ATT&CK labels embedded in YAML metadata.
- Mordor / OTRF Security-Datasets (ml_v3/data/host/mordor/)
  JSON-lines files, one Windows event per line. Sysmon events identified
  by Channel == 'Microsoft-Windows-Sysmon/Operational'.
- BETH (ml_v3/data/host/beth/)
  Linux syscall honeypot data. Binary labels only (sus/evil).
  Contributes additional Benign samples and confirms malicious patterns;
  has no attack-type granularity so label='Benign' or 'Unknown'.

Label space
-----------
Host labels map to the MITRE-derived class set used in V2 plus new classes
from Mordor sub-technique resolution:
  Benign, CredentialDumping, Persistence, LateralMovement,
  Execution, ProcessInjection, DefenseEvasion

BETH rows: label='Benign' when evil==0, label=None (dropped) when evil==1
and the attack type is unknown — unless the record can be mapped.
"""
from __future__ import annotations

import gzip
import hashlib
import json
import logging
import pathlib
import re
import xml.etree.ElementTree as ET
from typing import Optional

import numpy as np
import pandas as pd

logger = logging.getLogger(__name__)

_ML_V3_ROOT   = pathlib.Path(__file__).resolve().parents[2]   # …/ml_v3
_ML_V2_ROOT   = _ML_V3_ROOT.parent / "ml"                     # …/ml
DATA_HOST_V2  = _ML_V2_ROOT / "data" / "host"
DATA_HOST_V3  = _ML_V3_ROOT / "data" / "host"

# ── Canonical schema ──────────────────────────────────────────────────────────

CANONICAL_COLS = [
    "event_id",
    "process_image", "process_image_hash",
    "cmdline",       "cmdline_hash",
    "parent_image",  "parent_image_hash",
    "parent_cmdline",
    "user_sid",
    "granted_access",
    "target_image",  "target_image_hash",
    "target_object",            # EID 13 registry key path
    "target_filename",          # EID 11 created file path
    "is_lsass_target",
    "label",         "is_malicious",
]

# ── Label map: tactic folder / MITRE technique → class ───────────────────────

TACTIC_LABEL_MAP: dict[str, str] = {
    "credential_access": "CredentialDumping",
    "persistence":       "Persistence",
    "lateral_movement":  "LateralMovement",
    "execution":         "Execution",
    "defense_evasion":   "DefenseEvasion",
    "process_injection": "ProcessInjection",
    "impact":            "Ransomware",
    "privilege_escalation": "PrivilegeEscalation",
    "collection":         "DataStaging",
    "exfiltration":       "Exfiltration",
}

BENIGN_LABEL     = "Benign"
MALICIOUS_LABELS = set(TACTIC_LABEL_MAP.values())


def _str_hash(s: str) -> int:
    """Deterministic 32-bit hash of a string (for categorical encoding)."""
    if not s or s.lower() in ("", "none", "nan", "-"):
        return 0
    return int(hashlib.md5(s.lower().encode()).hexdigest()[:8], 16)


def _is_lsass(image: str) -> int:
    return 1 if "lsass" in str(image).lower() else 0


def _to_canonical(df: pd.DataFrame) -> pd.DataFrame:
    for col in CANONICAL_COLS:
        if col not in df.columns:
            df[col] = np.nan
    return df[CANONICAL_COLS].copy()


# ── Splunk Attack Data loader ─────────────────────────────────────────────────

# Sysmon XML namespace
_NS = "http://schemas.microsoft.com/win/2004/08/events/event"

# MITRE technique prefix → host label
_MITRE_MAP: dict[str, str] = {
    "T1003": "CredentialDumping",
    "T1055": "ProcessInjection",
    "T1547": "Persistence",
    "T1059": "Execution",
    "T1021": "LateralMovement",
    "T1562": "DefenseEvasion",
    "T1070": "DefenseEvasion",
    "T1486": "Ransomware",
    "T1548": "PrivilegeEscalation",
    "T1134": "PrivilegeEscalation",
    "T1560": "DataStaging",
    "T1074": "DataStaging",
    "T1048": "Exfiltration",
    "T1041": "Exfiltration",
}


def _technique_to_label(technique: str) -> Optional[str]:
    """Map a MITRE technique string (e.g. 'T1003.001') to a class label."""
    t = str(technique).strip().upper()
    # Match T1003 or T1003.001
    m = re.match(r"(T\d+)", t)
    if m:
        return _MITRE_MAP.get(m.group(1))
    return None


def _parse_sysmon_xml_event(xml_text: str) -> Optional[dict]:
    """
    Parse a single Sysmon XML event block.
    Returns a flat dict of relevant fields, or None if not a Sysmon event.
    """
    try:
        root = ET.fromstring(xml_text)
    except ET.ParseError:
        return None

    ns = {"e": _NS}
    system = root.find("e:System", ns)
    if system is None:
        return None

    channel_el = system.find("e:Channel", ns)
    channel = channel_el.text if channel_el is not None else ""
    if "Sysmon" not in channel:
        return None

    eid_el = system.find("e:EventID", ns)
    event_id = int(eid_el.text) if eid_el is not None else -1

    data_el = root.find("e:EventData", ns)
    fields: dict[str, str] = {}
    if data_el is not None:
        for d in data_el.findall("e:Data", ns):
            name = d.get("Name", "")
            fields[name] = (d.text or "").strip()

    return {
        "event_id":       event_id,
        "process_image":  fields.get("Image", ""),
        "cmdline":        fields.get("CommandLine", ""),
        "parent_image":   fields.get("ParentImage", ""),
        "parent_cmdline": fields.get("ParentCommandLine", ""),
        "user_sid":       fields.get("User", ""),
        "granted_access": fields.get("GrantedAccess", ""),
        "target_image":   fields.get("TargetImage", ""),
        "target_object":  fields.get("TargetObject", ""),
        "target_filename":fields.get("TargetFilename", ""),
    }


def _parse_sysmon_xml_event_dict(ev: dict, label: str) -> Optional[dict]:
    """
    Parse an attack-range / Mordor-style JSON event dict into the same
    flat structure returned by _parse_sysmon_xml_event().
    Returns None if the event is not a Sysmon event.
    """
    channel = ev.get("Channel", "") or ev.get("channel", "")
    if "Sysmon" not in str(channel):
        return None

    event_id = ev.get("EventID") or ev.get("event_id")
    edata = ev.get("EventData", ev)
    if not isinstance(edata, dict):
        edata = ev

    return {
        "event_id":       event_id,
        "process_image":  edata.get("Image", ""),
        "cmdline":        edata.get("CommandLine", ""),
        "parent_image":   edata.get("ParentImage", ""),
        "parent_cmdline": edata.get("ParentCommandLine", ""),
        "user_sid":       edata.get("User", ""),
        "granted_access": edata.get("GrantedAccess", ""),
        "target_image":    edata.get("TargetImage", ""),
        "target_object":   edata.get("TargetObject", ""),
        "target_filename": edata.get("TargetFilename", ""),
        "label":           label,
    }


class SplunkLoader:
    """
    Loads Sysmon events from Splunk Attack Data.

    Actual directory structure:
        splunk_attack_data/
          datasets/
            attack_techniques/
              T1003/            ← technique ID → maps to label via _MITRE_MAP
                <variant>/
                  *.log         ← Sysmon XML events (any filename)
                  *.json        ← attack-range JSON format (optional)
              T1003.001/
                ...
              T1055/
                ...

    The technique ID in the folder name (T1003, T1055, etc.) determines the label.
    Sub-techniques (T1003.001) are resolved to their parent (T1003).
    Non-Windows categories (cisco_*, m365_*, etc.) are skipped automatically.
    """

    # Only process the attack_techniques category
    _CATEGORY = "attack_techniques"

    def load(
        self,
        path: pathlib.Path = DATA_HOST_V2 / "splunk_attack_data",
    ) -> pd.DataFrame:
        attack_dir = path / "datasets" / self._CATEGORY
        if not attack_dir.exists():
            raise FileNotFoundError(attack_dir)

        records = []
        for technique_dir in sorted(attack_dir.iterdir()):
            if not technique_dir.is_dir():
                continue
            label = _technique_to_label(technique_dir.name)
            if label is None:
                continue   # e.g. T1078 not in our map — skip

            # Walk all variants under this technique
            for log_fp in sorted(technique_dir.rglob("*.log")):
                records.extend(self._parse_log(log_fp, label))
            for json_fp in sorted(technique_dir.rglob("*.json")):
                records.extend(self._parse_json(json_fp, label))

        if not records:
            logger.warning("SplunkLoader: no Sysmon records found under %s", attack_dir)
            return _to_canonical(pd.DataFrame())

        df = pd.DataFrame(records)
        return self._finalise(df)

    @staticmethod
    def _parse_log(log_path: pathlib.Path, label: str) -> list[dict]:
        """Parse a Sysmon XML log file (events separated by </Event>).

        Does a 4 KB header check first — files without XML Event tags
        (Mimikatz text logs, SnapAttack JSON, etc.) are skipped immediately,
        avoiding reading the full 1.6 GB of non-XML Splunk log files.
        """
        try:
            head = log_path.read_bytes()[:4096].decode("utf-8", errors="replace")
            if "<Event" not in head and "</Event>" not in head:
                return []   # Not Sysmon XML — skip
        except Exception:
            return []

        records = []
        try:
            with open(log_path, encoding="utf-8", errors="replace") as f:
                buf = ""
                for line in f:
                    buf += line
                    if "</Event>" in buf:
                        chunks = buf.split("</Event>")
                        for chunk in chunks[:-1]:
                            ev = _parse_sysmon_xml_event((chunk + "</Event>").strip())
                            if ev:
                                ev["label"] = label
                                records.append(ev)
                        buf = chunks[-1]
        except Exception as e:
            logger.warning("SplunkLoader: error reading %s: %s", log_path.name, e)
        return records

    @staticmethod
    def _parse_json(json_path: pathlib.Path, label: str,
                    max_records: int = 3_000) -> list[dict]:
        """Parse attack-range JSON: streams line-by-line with a record cap."""
        records = []
        try:
            with open(json_path, encoding="utf-8", errors="replace") as f:
                for line in f:
                    if len(records) >= max_records:
                        break
                    line = line.strip()
                    if not line or line in ("[", "]"):
                        continue
                    # Strip trailing comma (JSON array format)
                    if line.endswith(","):
                        line = line[:-1]
                    try:
                        ev = json.loads(line)
                        rec = _parse_sysmon_xml_event_dict(ev, label)
                        if rec:
                            records.append(rec)
                    except json.JSONDecodeError:
                        continue
        except Exception as e:
            logger.warning("SplunkLoader: error reading JSON %s: %s", json_path.name, e)
        return records

    @staticmethod
    def _finalise(df: pd.DataFrame) -> pd.DataFrame:
        df["process_image_hash"] = df["process_image"].apply(_str_hash)
        df["cmdline_hash"]       = df["cmdline"].apply(_str_hash)
        df["parent_image_hash"]  = df["parent_image"].apply(_str_hash)
        df["target_image_hash"]  = df["target_image"].apply(_str_hash)
        df["is_lsass_target"]    = df["target_image"].apply(_is_lsass)
        df["granted_access"]     = df["granted_access"].apply(
            lambda x: int(x, 16) if re.match(r"0x[0-9a-fA-F]+", str(x)) else np.nan
        )
        df["is_malicious"] = 1
        df["event_id"] = pd.to_numeric(df["event_id"], errors="coerce")
        logger.info("SplunkLoader: %d events", len(df))
        return _to_canonical(df)


# ── Mordor / OTRF Security-Datasets loader ────────────────────────────────────

class MordorLoader:
    """
    Loads Mordor JSONL files from ml_v3/data/host/mordor/windows/<tactic>/host/

    Sysmon events are identified by Channel == 'Microsoft-Windows-Sysmon/Operational'.
    Label is derived from the tactic subfolder name.
    Files can be plain JSON, JSONL, or gzip-compressed.

    Caps are applied to avoid spending minutes on 186 MB files:
    - max_sysmon_per_file : stop reading a single file once this many Sysmon
                            events have been collected from it.
    - max_per_tactic      : stop adding records for a tactic once this many
                            total Sysmon events have been collected for it.
    """

    SYSMON_CHANNEL  = "Microsoft-Windows-Sysmon/Operational"
    MAX_PER_FILE    = 5_000
    MAX_PER_TACTIC  = 20_000   # raised from 8K — more variety for minority tactics

    def load(
        self,
        path: pathlib.Path = DATA_HOST_V3 / "mordor",
    ) -> pd.DataFrame:
        json_files = sorted(path.rglob("*.json")) + sorted(path.rglob("*.json.gz"))
        if not json_files:
            raise FileNotFoundError(f"No JSON files found under {path}")
        logger.info("MordorLoader: found %d JSON files", len(json_files))

        # tactic → list of records (capped per-tactic)
        tactic_records: dict[str, list] = {}

        for jf in json_files:
            tactic = self._tactic_from_path(jf, path)
            label  = TACTIC_LABEL_MAP.get(tactic)
            if label is None:
                continue

            existing = tactic_records.get(tactic, [])
            if len(existing) >= self.MAX_PER_TACTIC:
                logger.debug("MordorLoader: tactic cap reached for %s — skipping %s",
                             tactic, jf.name)
                continue

            remaining = self.MAX_PER_TACTIC - len(existing)
            new_recs  = self._parse_json(
                jf, label,
                max_records=min(self.MAX_PER_FILE, remaining),
            )
            tactic_records.setdefault(tactic, []).extend(new_recs)

        records = [r for recs in tactic_records.values() for r in recs]

        if not records:
            logger.warning("MordorLoader: no Sysmon records found")
            return _to_canonical(pd.DataFrame())

        df = pd.DataFrame(records)
        return self._finalise(df)

    @staticmethod
    def _tactic_from_path(jf: pathlib.Path, root: pathlib.Path) -> str:
        """Return the tactic name (e.g. 'credential_access') from the file path."""
        rel = jf.relative_to(root)
        # Structure: windows/<tactic>/host/<scenario>/<file>.json
        parts = rel.parts
        if len(parts) >= 2:
            return parts[1].lower()
        return "unknown"

    def _parse_json(self, jf: pathlib.Path, label: str,
                    max_records: int = 5_000,
                    max_lines: int = 50_000) -> list[dict]:
        """
        Parse a Mordor JSONL file.  Stops early when either:
        - max_records Sysmon events have been collected, OR
        - max_lines total lines have been scanned.

        Most Mordor files mix Sysmon with Security/System/Application events.
        max_lines prevents spending minutes on 186 MB files that yield few Sysmon rows.
        """
        records = []
        lines_read = 0
        try:
            opener = gzip.open if jf.suffix == ".gz" else open
            with opener(jf, "rt", encoding="utf-8", errors="replace") as f:
                for line in f:
                    if len(records) >= max_records or lines_read >= max_lines:
                        break
                    lines_read += 1
                    line = line.strip()
                    if not line:
                        continue
                    try:
                        ev = json.loads(line)
                    except json.JSONDecodeError:
                        continue
                    rec = self._extract_fields(ev, label)
                    if rec:
                        records.append(rec)
        except Exception as e:
            logger.warning("MordorLoader: error reading %s: %s", jf.name, e)
        return records

    def _extract_fields(self, ev: dict, label: str) -> Optional[dict]:
        channel = ev.get("Channel", "") or ev.get("channel", "")
        if self.SYSMON_CHANNEL not in str(channel):
            return None

        event_id = ev.get("EventID") or ev.get("event_id")

        # EventData may be nested under 'EventData' or flat in the top-level dict
        edata = ev.get("EventData", ev)
        if isinstance(edata, dict):
            image         = edata.get("Image", "")
            cmdline       = edata.get("CommandLine", "")
            parent_image  = edata.get("ParentImage", "")
            parent_cmd    = edata.get("ParentCommandLine", "")
            user          = edata.get("User", "")
            granted       = edata.get("GrantedAccess", "")
            target        = edata.get("TargetImage", "")
        else:
            image = cmdline = parent_image = parent_cmd = user = granted = target = ""

        target_obj = edata.get("TargetObject", "") if isinstance(edata, dict) else ""
        target_fn  = edata.get("TargetFilename", "") if isinstance(edata, dict) else ""
        return {
            "event_id":        event_id,
            "process_image":   image,
            "cmdline":         cmdline,
            "parent_image":    parent_image,
            "parent_cmdline":  parent_cmd,
            "user_sid":        user,
            "granted_access":  granted,
            "target_image":    target,
            "target_object":   target_obj,
            "target_filename": target_fn,
            "label":           label,
        }

    @staticmethod
    def _finalise(df: pd.DataFrame) -> pd.DataFrame:
        df["process_image_hash"] = df["process_image"].apply(_str_hash)
        df["cmdline_hash"]       = df["cmdline"].apply(_str_hash)
        df["parent_image_hash"]  = df["parent_image"].apply(_str_hash)
        df["target_image_hash"]  = df["target_image"].apply(_str_hash)
        df["is_lsass_target"]    = df["target_image"].apply(_is_lsass)
        df["granted_access"]     = df["granted_access"].apply(
            lambda x: int(x, 16) if re.match(r"0x[0-9a-fA-F]+", str(x)) else np.nan
        )
        df["is_malicious"] = 1
        df["event_id"] = pd.to_numeric(df["event_id"], errors="coerce")
        logger.info("MordorLoader: %d Sysmon events", len(df))
        return _to_canonical(df)


# ── BETH loader ───────────────────────────────────────────────────────────────

class BETHLoader:
    """
    Loads BETH honeypot data.

    BETH provides Linux syscall events with two binary labels:
      'sus'  — suspicious (soft label, noisy)
      'evil' — confirmed malicious (hard label)

    Strategy:
      evil == 0  → label = 'Benign',  is_malicious = 0
      evil == 1  → dropped (no attack-type granularity available)

    BETH contributes to Stage-1 (benign vs. malicious) training via the
    Benign samples, improving generalisation beyond clean-room simulations.

    Column mapping (BETH → canonical)
    ----------------------------------
    eventId        → event_id
    processId      → _pid (used only for ancestry chain; not a canonical col)
    parentProcessId→ (used for parent hash derivation)
    processName    → process_image
    args           → cmdline
    userId         → user_sid
    """

    def load(
        self,
        path: pathlib.Path = DATA_HOST_V3 / "beth",
        splits: list[str] = ("labelled_training_data.csv",
                             "labelled_testing_data.csv",
                             "labelled_validation_data.csv"),
    ) -> pd.DataFrame:
        parts = []
        for fname in splits:
            fp = path / fname
            if not fp.exists():
                # Try per-host files if pre-split files are missing
                for alt in path.glob("labelled_2021may-*.csv"):
                    if "dns" not in alt.name:
                        parts.append(pd.read_csv(alt, low_memory=False))
                break
            parts.append(pd.read_csv(fp, low_memory=False))

        if not parts:
            raise FileNotFoundError(f"No BETH CSVs found in {path}")

        raw = pd.concat(parts, ignore_index=True)
        return self._normalise(raw)

    @staticmethod
    def _normalise(raw: pd.DataFrame) -> pd.DataFrame:
        # Keep only confirmed benign rows (evil == 0)
        if "evil" in raw.columns:
            raw = raw[raw["evil"] == 0].copy()
        elif "sus" in raw.columns:
            raw = raw[raw["sus"] == 0].copy()

        out = pd.DataFrame()
        out["event_id"]     = pd.to_numeric(raw.get("eventId", raw.get("event_id")), errors="coerce")
        out["process_image"]= raw.get("processName", pd.Series([""] * len(raw))).astype(str)
        out["cmdline"]      = raw.get("args", pd.Series([""] * len(raw))).astype(str)
        out["user_sid"]     = raw.get("userId", pd.Series([""] * len(raw))).astype(str)

        # Parent process: BETH has parentProcessId but not parent name;
        # we can only hash the PID as a proxy
        ppid = raw.get("parentProcessId", pd.Series([0] * len(raw)))
        out["parent_image"]      = ppid.astype(str)
        out["parent_image_hash"] = ppid.astype(str).apply(_str_hash)

        out["process_image_hash"] = out["process_image"].apply(_str_hash)
        out["cmdline_hash"]       = out["cmdline"].apply(_str_hash)
        out["target_image"]       = ""
        out["target_image_hash"]  = 0
        out["is_lsass_target"]    = 0
        out["granted_access"]     = np.nan
        out["parent_cmdline"]     = ""
        out["label"]              = BENIGN_LABEL
        out["is_malicious"]       = 0

        logger.info("BETHLoader: %d benign rows", len(out))
        return _to_canonical(out)


# ── Benign Windows Sysmon extractor ──────────────────────────────────────────

class BenignSysmonExtractor:
    """
    Extracts likely-benign Windows Sysmon events from Mordor scenario files.

    Attack scenario JSONL files contain background activity from legitimate
    Windows system processes (svchost.exe, explorer.exe, …) running
    concurrently with the attacker.  These background events have the same
    Sysmon feature structure as malicious events, making Stage-1 binary
    classification a genuine learning problem rather than an OS-detection task.

    Selection heuristics
    --------------------
    An event is labelled Benign if ALL of the following hold:
    1. Channel == Microsoft-Windows-Sysmon/Operational
    2. EventID NOT in MALICIOUS_EIDS  (8=CreateRemoteThread, 10=ProcessAccess)
    3. Process image basename (lowercase) in KNOWN_SAFE_PROCESSES
    4. is_lsass_target == 0

    Caps
    ----
    MAX_PER_FILE : stop collecting from a single file once this many benign
                   events have been found (avoids spending time on large files).
    MAX_TOTAL    : total benign events across all files.
    """

    SYSMON_CHANNEL = "Microsoft-Windows-Sysmon/Operational"

    # EventIDs that are exclusively or near-exclusively malicious in attack scenarios
    MALICIOUS_EIDS: frozenset = frozenset({8, 10})

    # Common Windows system processes that are legitimate by definition
    KNOWN_SAFE_PROCESSES: frozenset = frozenset({
        "svchost.exe", "explorer.exe", "services.exe", "lsm.exe",
        "winlogon.exe", "smss.exe", "csrss.exe", "wininit.exe",
        "audiodg.exe", "spoolsv.exe", "taskhostw.exe", "fontdrvhost.exe",
        "dwm.exe", "sihost.exe", "runtimebroker.exe", "searchindexer.exe",
        "searchhost.exe", "msmpeng.exe", "nissrv.exe", "dllhost.exe",
        "conhost.exe", "wermgr.exe", "msiexec.exe", "tiworker.exe",
        "trustedinstaller.exe", "wuauclt.exe", "backgroundtaskhost.exe",
    })

    MAX_PER_FILE = 1_500
    MAX_LINES    = 50_000
    MAX_TOTAL    = 40_000

    def load(
        self,
        path: pathlib.Path = DATA_HOST_V3 / "mordor",
    ) -> pd.DataFrame:
        json_files = sorted(path.rglob("*.json")) + sorted(path.rglob("*.json.gz"))
        if not json_files:
            raise FileNotFoundError(f"No JSON files found under {path}")
        logger.info("BenignSysmonExtractor: scanning %d files", len(json_files))

        raw: list[dict] = []
        for jf in json_files:
            if len(raw) >= self.MAX_TOTAL:
                break
            remaining = self.MAX_TOTAL - len(raw)
            raw.extend(
                self._extract(jf, min(self.MAX_PER_FILE, remaining))
            )

        if not raw:
            logger.warning("BenignSysmonExtractor: no benign Sysmon events found")
            return _to_canonical(pd.DataFrame())

        df = pd.DataFrame(raw)
        df["process_image_hash"] = df["process_image"].apply(_str_hash)
        df["cmdline_hash"]       = df["cmdline"].apply(_str_hash)
        df["parent_image_hash"]  = df["parent_image"].apply(_str_hash)
        df["target_image_hash"]  = df["target_image"].apply(_str_hash)
        df["is_lsass_target"]    = df["target_image"].apply(_is_lsass)
        df["granted_access"]     = df["granted_access"].apply(
            lambda x: int(x, 16) if re.match(r"0x[0-9a-fA-F]+", str(x)) else np.nan
        )
        df["is_malicious"] = 0
        df["label"]        = BENIGN_LABEL
        df["event_id"]     = pd.to_numeric(df["event_id"], errors="coerce")
        logger.info("BenignSysmonExtractor: %d benign Sysmon events", len(df))
        return _to_canonical(df)

    def _extract(
        self,
        jf: pathlib.Path,
        max_records: int,
    ) -> list[dict]:
        records: list[dict] = []
        lines_read = 0
        try:
            opener = gzip.open if jf.suffix == ".gz" else open
            with opener(jf, "rt", encoding="utf-8", errors="replace") as f:
                for line in f:
                    if len(records) >= max_records or lines_read >= self.MAX_LINES:
                        break
                    lines_read += 1
                    line = line.strip()
                    if not line:
                        continue
                    try:
                        ev = json.loads(line)
                    except json.JSONDecodeError:
                        continue

                    # Must be Sysmon channel
                    channel = ev.get("Channel", "") or ev.get("channel", "")
                    if self.SYSMON_CHANNEL not in str(channel):
                        continue

                    event_id = int(ev.get("EventID", 0) or 0)
                    if event_id in self.MALICIOUS_EIDS:
                        continue

                    edata = ev.get("EventData", ev)
                    if not isinstance(edata, dict):
                        edata = ev

                    image = str(edata.get("Image", "") or "")
                    # basename, lowercase for matching
                    proc_name = image.replace("\\", "/").split("/")[-1].lower()
                    if proc_name not in self.KNOWN_SAFE_PROCESSES:
                        continue

                    target = str(edata.get("TargetImage", "") or "")
                    if _is_lsass(target):
                        continue

                    records.append({
                        "event_id":        event_id,
                        "process_image":   image,
                        "cmdline":         edata.get("CommandLine", ""),
                        "parent_image":    edata.get("ParentImage", ""),
                        "parent_cmdline":  edata.get("ParentCommandLine", ""),
                        "user_sid":        edata.get("User", ""),
                        "granted_access":  edata.get("GrantedAccess", ""),
                        "target_image":    target,
                        "target_object":   edata.get("TargetObject", ""),
                        "target_filename": edata.get("TargetFilename", ""),
                    })
        except Exception as e:
            logger.warning("BenignSysmonExtractor: error in %s: %s", jf.name, e)
        return records



# ── Event-level relabeling ────────────────────────────────────────────────────

def relabel_events(df: pd.DataFrame) -> pd.DataFrame:
    """
    Apply event-level MITRE ATT&CK relabeling rules to malicious rows only.

    Replaces scenario-folder labels (which tag every event in a capture with
    the same tactic regardless of what the event actually represents) with
    content-based labels derived from EventID, GrantedAccess, target_object,
    and target_filename fields.

    Benign rows (is_malicious == 0) are never relabeled.

    Rules
    -----
    R1  EID 10 + LSASS target + PROCESS_VM_READ  -> CredentialDumping
    R2  EID 10 + LSASS target + ALL_ACCESS        -> CredentialDumping
    R3  EID 8  (CreateRemoteThread)               -> ProcessInjection
    R4  EID 13 + Run/RunOnce registry key         -> Persistence
    R5  EID 13 + Services registry key            -> Persistence
    R6  EID 11 + Startup or Tasks folder          -> Persistence
    R7  EID 1  + known lateral-movement tool      -> LateralMovement
    R8  EID 3  + known lateral-movement tool      -> LateralMovement
    R10 EID 1  generic (not R7)                   -> Execution
    R11 EID 10 + non-LSASS target                 -> Execution
    Fallback: keep scenario-level label
    """
    import re as _re

    _RUN_PAT      = _re.compile(r"\\run\\|\\runonce\\", _re.IGNORECASE)
    _SERVICES_PAT = _re.compile(r"currentcontrolset\\services\\", _re.IGNORECASE)
    _STARTUP_PAT  = _re.compile(r"\\startup\\|\\tasks\\", _re.IGNORECASE)

    _LATERAL_PROCS = frozenset({
        "psexec.exe", "psexecsvc.exe", "wmic.exe", "winrs.exe",
        "mstsc.exe", "crackmapexec", "evil-winrm",
    })
    _LATERAL_TERMS = (
        "psexec", "invoke-wmimethod", "invoke-command", "winrm",
        "wmiexec", "enter-pssession", "new-pssession", "ipc$", "admin$",
    )

    df = df.copy()
    mal = df["is_malicious"] == 1
    if not mal.any():
        return df

    eid    = df["event_id"].fillna(-1).astype(int)
    ga_num = pd.to_numeric(df["granted_access"], errors="coerce").fillna(0).astype(np.int64)
    GA_VM_READ    = (ga_num & 0x0010) != 0
    GA_ALL_ACCESS = (ga_num & 0x1F1FFF) == 0x1F1FFF

    def _bn(s):
        return str(s).replace("\\", "/").split("/")[-1].lower() if s else ""

    proc_bn  = df["process_image"].apply(_bn)
    cmdline  = df["cmdline"].fillna("").astype(str).str.lower()
    tobj_l   = df["target_object"].fillna("").str.lower()
    tfn_l    = df["target_filename"].fillna("").str.lower()
    lsass    = df["is_lsass_target"].fillna(0).astype(int)

    r1  = mal & (eid == 10) & (lsass == 1) & GA_VM_READ
    r2  = mal & (eid == 10) & (lsass == 1) & GA_ALL_ACCESS & ~r1
    r3  = mal & (eid == 8)
    r4  = mal & (eid == 13) & tobj_l.apply(lambda s: bool(_RUN_PAT.search(s)) if s else False)
    r5  = mal & (eid == 13) & tobj_l.apply(lambda s: bool(_SERVICES_PAT.search(s)) if s else False) & ~r4
    r6  = mal & (eid == 11) & tfn_l.apply(lambda s: bool(_STARTUP_PAT.search(s)) if s else False)
    r7  = mal & (eid == 1)  & (
        proc_bn.isin(_LATERAL_PROCS) |
        cmdline.apply(lambda c: any(t in c for t in _LATERAL_TERMS))
    )
    r8  = mal & (eid == 3)  & proc_bn.isin(_LATERAL_PROCS)
    r10 = mal & (eid == 1)  & ~r7
    r11 = mal & (eid == 10) & (lsass == 0) & ~r1 & ~r2

    new_lbl = df["label"].copy()
    new_lbl[r1]  = "CredentialDumping"
    new_lbl[r2]  = "CredentialDumping"
    new_lbl[r3]  = "ProcessInjection"
    new_lbl[r4]  = "Persistence"
    new_lbl[r5]  = "Persistence"
    new_lbl[r6]  = "Persistence"
    new_lbl[r7]  = "LateralMovement"
    new_lbl[r8]  = "LateralMovement"
    new_lbl[r10] = "Execution"
    new_lbl[r11] = "Execution"
    df["label"]  = new_lbl

    stats = {
        "R1_cred_vm_read": int(r1.sum()), "R2_cred_all_access": int(r2.sum()),
        "R3_injection": int(r3.sum()), "R4_persist_run": int(r4.sum()),
        "R5_persist_svc": int(r5.sum()), "R6_persist_file": int(r6.sum()),
        "R7_lateral_proc": int(r7.sum()), "R8_lateral_net": int(r8.sum()),
        "R10_exec_generic": int(r10.sum()), "R11_exec_nolsass": int(r11.sum()),
    }
    logger.info("relabel_events: %s", stats)
    logger.info(
        "relabel_events: label distribution after\n%s",
        df["label"].value_counts().to_string(),
    )
    return df

def unify_schema(frames: list[pd.DataFrame]) -> pd.DataFrame:
    """Concatenate loader outputs, apply event-level relabeling, and log class distribution."""
    combined = pd.concat(frames, ignore_index=True)
    combined.dropna(subset=["label"], inplace=True)
    combined.reset_index(drop=True, inplace=True)
    logger.info(
        "unify_schema (host): %d rows before relabeling\n%s",
        len(combined),
        combined["label"].value_counts().to_string(),
    )
    combined = relabel_events(combined)
    logger.info(
        "unify_schema (host): %d rows after relabeling\n%s",
        len(combined),
        combined["label"].value_counts().to_string(),
    )
    return combined


# ── Convenience orchestrator ──────────────────────────────────────────────────


class HostDataLoader:
    """
    Loads and unifies all host datasets in one call.

    Benign source
    -------------
    By default, the benign class comes from BenignSysmonExtractor — real
    Windows Sysmon background process events extracted from Mordor scenario
    files.  This ensures both classes share the same Sysmon feature structure,
    preventing the Linux/Windows structural leakage that would occur if BETH
    (Linux syscall data) were used as the benign baseline.

    BETHLoader is kept for reference / ablation but excluded by default.
    """

    def __init__(
        self,
        include_splunk:  bool = True,
        include_mordor:  bool = True,
        include_benign:  bool = True,   # BenignSysmonExtractor
        include_beth:    bool = False,  # disabled — causes leakage
    ):
        self.flags = dict(
            splunk=include_splunk,
            mordor=include_mordor,
            benign=include_benign,
            beth=include_beth,
        )

    def load_all(self) -> pd.DataFrame:
        loader_map = {
            "splunk": SplunkLoader,
            "mordor": MordorLoader,
            "benign": BenignSysmonExtractor,
            "beth":   BETHLoader,
        }
        frames = []
        for key, cls in loader_map.items():
            if self.flags.get(key):
                logger.info("Loading host/%s ...", key)
                try:
                    frames.append(cls().load())
                except Exception as e:
                    logger.error("host/%s failed: %s", key, e)
        return unify_schema(frames)
