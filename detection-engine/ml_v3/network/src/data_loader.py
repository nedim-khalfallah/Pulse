"""
network/src/data_loader.py — loads all 5 network datasets into a unified schema.

Canonical output columns
------------------------
duration, proto, src_pkts, dst_pkts, src_bytes, dst_bytes,
rate, pkt_len_mean, pkt_len_std, iat_mean, iat_std,
flag_fin, flag_syn, flag_rst, flag_psh, flag_ack, flag_urg,
http_method_enc, uri_length, query_string_entropy, header_count,
label

All loaders fill missing columns with NaN.
"""
from __future__ import annotations

import logging
import pathlib
from typing import Optional

import numpy as np
import pandas as pd

logger = logging.getLogger(__name__)

_ML_V3_ROOT  = pathlib.Path(__file__).resolve().parents[2]
_ML_V2_ROOT  = _ML_V3_ROOT.parent / "ml"
DATA_NET_V2  = _ML_V2_ROOT / "data" / "network"
DATA_NET_V3  = _ML_V3_ROOT / "data" / "network"

CANONICAL_COLS = [
    "duration", "proto",
    "src_pkts", "dst_pkts", "src_bytes", "dst_bytes",
    "rate", "pkt_len_mean", "pkt_len_std", "iat_mean", "iat_std",
    "flag_fin", "flag_syn", "flag_rst", "flag_psh", "flag_ack", "flag_urg",
    "http_method_enc", "uri_length", "query_string_entropy", "header_count",
    "process_name", "dst_ip", "dst_port", "connection_state", "process_signature_valid",
    "label",
]

LABEL_MAP: dict[str, Optional[str]] = {
    # CIC-IDS-2017
    "BENIGN": "Benign", "Bot": "Botnet",
    "DoS GoldenEye": "DoS", "DoS Hulk": "DoS",
    "DoS Slowhttptest": "DoS", "DoS slowloris": "DoS",
    "DDoS": "DDoS",
    "FTP-Patator": "BruteForce", "SSH-Patator": "BruteForce",
    "Heartbleed": "Exploits", "Infiltration": "Infiltration",
    "PortScan": "PortScan",
    "Web Attack \u2013 Brute Force": "WebAttack",
    "Web Attack \u2013 Sql Injection": "SQLInjection",
    "Web Attack \u2013 XSS": "WebAttack",
    # CIC-IDS-2018
    "Benign": "Benign",
    "DDoS attacks-LOIC-HTTP": "DDoS", "DDOS attack-HOIC": "DDoS",
    "DDOS attack-LOIC-UDP": "DDoS",
    "DoS attacks-GoldenEye": "DoS", "DoS attacks-Hulk": "DoS",
    "DoS attacks-SlowHTTPTest": "DoS", "DoS attacks-Slowloris": "DoS",
    "FTP-BruteForce": "BruteForce", "SSH-Bruteforce": "BruteForce",
    "SQL Injection": "SQLInjection", "XSS": "WebAttack",
    # UNSW-NB15  (attack_cat)
    "Normal": "Benign", "Generic": "WebAttack",
    "Exploits": "Exploits", "Fuzzers": "Fuzzing", "DoS": "DoS",
    "Reconnaissance": "PortScan", "Analysis": "PortScan",
    "Backdoor": "Exploits", "Shellcode": "Exploits", "Worms": "Botnet",
    # CICIoT2023  (folder name)
    "Benign_Final": "Benign", "Backdoor_Malware": "Botnet",
    "BrowserHijacking": "WebAttack", "CommandInjection": "WebAttack",
    "DDoS-ACK_Fragmentation": "DDoS", "DDoS-HTTP_Flood": "DDoS",
    "DDoS-ICMP_Flood": "DDoS", "DDoS-ICMP_Fragmentation": "DDoS",
    "DDoS-PSHACK_FLOOD": "DDoS", "DDoS-RSTFINFLOOD": "DDoS",
    "DDoS-SYN_Flood": "DDoS", "DDoS-SlowLoris": "DoS",
    "DDoS-SynonymousIP_Flood": "DDoS", "DDoS-TCP_Flood": "DDoS",
    "DDoS-UDP_Flood": "DDoS", "DDoS-UDP_Fragmentation": "DDoS",
    "DNS_Spoofing": "Infiltration", "DictionaryBruteForce": "BruteForce",
    "DoS-HTTP_Flood": "DoS", "DoS-SYN_Flood": "DoS",
    "DoS-TCP_Flood": "DoS", "DoS-UDP_Flood": "DoS",
    "MITM-ArpSpoofing": "Infiltration",
    "Mirai-greeth_flood": "Botnet", "Mirai-greip_flood": "Botnet",
    "Mirai-udpplain": "Botnet",
    "Recon-HostDiscovery": "PortScan", "Recon-OSScan": "PortScan",
    "Recon-PingSweep": "PortScan", "Recon-PortScan": "PortScan",
    "SqlInjection": "SQLInjection", "Uploading_Attack": "WebAttack",
    "VulnerabilityScan": "PortScan", "XSS": "WebAttack",
}

_PROTO_INT = {6: "tcp", 17: "udp", 1: "icmp", 0: "other"}


def _map_label(raw: str) -> Optional[str]:
    return LABEL_MAP.get(str(raw).strip(), None)


def _to_canonical(df: pd.DataFrame) -> pd.DataFrame:
    for col in CANONICAL_COLS:
        if col not in df.columns:
            df[col] = np.nan
    return df[CANONICAL_COLS].copy()


def _sample_per_class(
    df: pd.DataFrame,
    label_col: str,
    max_rows: int,
    random_state: int = 42,
) -> pd.DataFrame:
    """
    Randomly sample at most max_rows rows per unique label value.
    Applied on raw DataFrames (before normalisation) to bound memory usage.
    Classes with fewer rows than max_rows are kept in full.
    """
    rng = np.random.RandomState(random_state)
    parts = []
    for lbl, grp in df.groupby(label_col, sort=False):
        if len(grp) > max_rows:
            parts.append(grp.sample(max_rows, random_state=rng.randint(0, 2**31)))
        else:
            parts.append(grp)
    return pd.concat(parts, ignore_index=True)


# ── CIC-IDS-2017 ─────────────────────────────────────────────────────────────

class CIC2017Loader:
    _MAP = {
        "Flow Duration": "duration", "Protocol": "_p",
        "Total Fwd Packets": "src_pkts",
        "Total Backward Packets": "dst_pkts",
        "Total Length of Fwd Packets": "src_bytes",
        "Total Length of Bwd Packets": "dst_bytes",
        "Flow Bytes/s": "rate",
        "Packet Length Mean": "pkt_len_mean",
        "Packet Length Std": "pkt_len_std",
        "Flow IAT Mean": "iat_mean", "Flow IAT Std": "iat_std",
        "FIN Flag Count": "flag_fin", "SYN Flag Count": "flag_syn",
        "RST Flag Count": "flag_rst", "PSH Flag Count": "flag_psh",
        "ACK Flag Count": "flag_ack", "URG Flag Count": "flag_urg",
        "Label": "label",
    }

    def load(
        self,
        path: pathlib.Path = DATA_NET_V2 / "cic2017",
        max_rows_per_class: int = 60_000,
    ) -> pd.DataFrame:
        files = sorted(path.glob("*.csv"))
        if not files:
            raise FileNotFoundError(path)
        # Only read the columns we actually need (cuts ~75% of raw memory)
        needed = set(self._MAP.keys())
        usecols_fn = lambda c: c.strip() in needed
        parts = []
        for fp in files:
            try:
                df = pd.read_csv(fp, encoding="utf-8", low_memory=False,
                                 usecols=usecols_fn)
            except UnicodeDecodeError:
                df = pd.read_csv(fp, encoding="latin-1", low_memory=False,
                                 usecols=usecols_fn)
            df.columns = df.columns.str.strip()
            if "Label" in df.columns:
                df = df[df["Label"] != "Label"]
            parts.append(df)
        raw = pd.concat(parts, ignore_index=True)
        # Per-class cap: sample before the expensive normalisation step
        raw = _sample_per_class(raw, label_col="Label",
                                max_rows=max_rows_per_class, random_state=42)
        return self._norm(raw, max_rows_per_class)

    def _norm(self, raw: pd.DataFrame, cap: int = 60_000) -> pd.DataFrame:
        out = pd.DataFrame()
        for rc, cc in self._MAP.items():
            if rc not in raw.columns:
                continue
            out[cc] = raw[rc].astype(str).str.strip() if cc == "label" \
                else pd.to_numeric(raw[rc], errors="coerce")
        if "duration" in out:
            out["duration"] /= 1e6
        for c in ("iat_mean", "iat_std"):
            if c in out:
                out[c] /= 1e6
        if "_p" in out.columns:
            out["proto"] = out["_p"].map(_PROTO_INT).fillna("other")
            out.drop(columns=["_p"], inplace=True)
        out.replace([np.inf, -np.inf], np.nan, inplace=True)
        out["label"] = out["label"].map(_map_label)
        out.dropna(subset=["label"], inplace=True)
        logger.info("CIC2017: %d rows (cap=%d/class)", len(out), cap)
        return _to_canonical(out)


# ── CSE-CIC-IDS-2018 ─────────────────────────────────────────────────────────

class CIC2018Loader:
    # 2018 uses different column names; fall back to 2017 names if absent
    _MAP_2018 = {
        "Flow Duration": "duration", "Protocol": "_p",
        "Tot Fwd Pkts": "src_pkts", "Tot Bwd Pkts": "dst_pkts",
        "TotLen Fwd Pkts": "src_bytes", "TotLen Bwd Pkts": "dst_bytes",
        "Flow Byts/s": "rate",
        "Pkt Len Mean": "pkt_len_mean", "Pkt Len Std": "pkt_len_std",
        "Flow IAT Mean": "iat_mean", "Flow IAT Std": "iat_std",
        "FIN Flag Cnt": "flag_fin", "SYN Flag Cnt": "flag_syn",
        "RST Flag Cnt": "flag_rst", "PSH Flag Cnt": "flag_psh",
        "ACK Flag Cnt": "flag_ack", "URG Flag Cnt": "flag_urg",
        "Label": "label",
    }
    # 2017-style column names as fallback (some Kaggle uploads keep them)
    _MAP_2017_FB = {v: k for k, v in CIC2017Loader._MAP.items()}

    def load(
        self,
        path: pathlib.Path = DATA_NET_V2 / "cic2018",
        max_rows_per_class: int = 60_000,
    ) -> pd.DataFrame:
        files = sorted(path.glob("*.csv"))
        if not files:
            raise FileNotFoundError(path)
        # Union of 2018 + 2017 fallback column names; read only what we need
        needed = set(self._MAP_2018.keys()) | set(CIC2017Loader._MAP.keys())
        usecols_fn = lambda c: c.strip() in needed
        parts = []
        for fp in files:
            try:
                df = pd.read_csv(fp, encoding="utf-8", low_memory=False,
                                 usecols=usecols_fn)
            except UnicodeDecodeError:
                df = pd.read_csv(fp, encoding="latin-1", low_memory=False,
                                 usecols=usecols_fn)
            df.columns = df.columns.str.strip()
            if "Label" in df.columns:
                df = df[df["Label"] != "Label"]
            parts.append(df)
        raw = pd.concat(parts, ignore_index=True)
        # Per-class cap before normalisation
        raw = _sample_per_class(raw, label_col="Label",
                                max_rows=max_rows_per_class, random_state=42)

        # Build effective column map: prefer 2018, fall back to 2017
        col_map = {}
        for rc2018, cc in self._MAP_2018.items():
            if rc2018 in raw.columns:
                col_map[rc2018] = cc
            else:
                for rc2017, cc2017 in CIC2017Loader._MAP.items():
                    if cc2017 == cc and rc2017 in raw.columns:
                        col_map[rc2017] = cc
                        break

        out = pd.DataFrame()
        for rc, cc in col_map.items():
            out[cc] = raw[rc].astype(str).str.strip() if cc == "label" \
                else pd.to_numeric(raw[rc], errors="coerce")
        if "duration" in out:
            out["duration"] /= 1e6
        for c in ("iat_mean", "iat_std"):
            if c in out:
                out[c] /= 1e6
        if "_p" in out.columns:
            out["proto"] = out["_p"].map(_PROTO_INT).fillna("other")
            out.drop(columns=["_p"], inplace=True)
        out.replace([np.inf, -np.inf], np.nan, inplace=True)
        out["label"] = out["label"].map(_map_label)
        out.dropna(subset=["label"], inplace=True)
        logger.info("CIC2018: %d rows (cap=%d/class)", len(out), max_rows_per_class)
        return _to_canonical(out)


# ── UNSW-NB15 ────────────────────────────────────────────────────────────────

class UNSWLoader:
    _MAP = {
        "dur": "duration", "proto": "proto",
        "spkts": "src_pkts", "dpkts": "dst_pkts",
        "sbytes": "src_bytes", "dbytes": "dst_bytes",
        "rate": "rate", "smean": "pkt_len_mean",
        "sinpkt": "iat_mean", "sjit": "iat_std",
        "attack_cat": "label",
    }

    def load(self, path: pathlib.Path = DATA_NET_V3 / "unsw_nb15") -> pd.DataFrame:
        files = sorted(path.glob("*.parquet"))
        if not files:
            raise FileNotFoundError(path)
        raw = pd.concat([pd.read_parquet(f) for f in files], ignore_index=True)
        out = pd.DataFrame()
        for rc, cc in self._MAP.items():
            if rc not in raw.columns:
                continue
            s = raw[rc]
            if cc == "label":
                out[cc] = s.astype(str).str.strip()
            elif cc == "proto":
                out[cc] = s.astype(str).str.lower().str.strip()
            else:
                out[cc] = pd.to_numeric(s, errors="coerce")
        out.replace([np.inf, -np.inf], np.nan, inplace=True)
        out["label"] = out["label"].map(_map_label)
        out.dropna(subset=["label"], inplace=True)
        logger.info("UNSW-NB15: %d rows", len(out))
        return _to_canonical(out)


# ── CTU-13 ───────────────────────────────────────────────────────────────────

class CTU13Loader:
    """BiNetFlow label parsing: Botnet→Botnet, Normal→Benign, Background→discard."""

    _MAP = {
        "Dur": "duration", "Proto": "proto",
        "TotPkts": "_total_pkts", "TotBytes": "_total_bytes",
        "SrcBytes": "src_bytes", "Label": "label",
    }

    @staticmethod
    def _parse_label(raw: str) -> Optional[str]:
        s = str(raw).strip().removeprefix("flow=")
        if "Botnet" in s:
            return "Botnet"
        if "Normal" in s:
            return "Benign"
        return None

    def load(self, path: pathlib.Path = DATA_NET_V3 / "ctu13") -> pd.DataFrame:
        files = sorted(path.rglob("*.binetflow"))
        if not files:
            raise FileNotFoundError(path)
        parts = []
        for fp in files:
            try:
                df = pd.read_csv(fp, low_memory=False, on_bad_lines="skip")
                df.columns = df.columns.str.strip()
                parts.append(df)
            except Exception as e:
                logger.warning("CTU-13 skip %s: %s", fp.name, e)
        raw = pd.concat(parts, ignore_index=True)
        out = pd.DataFrame()
        for rc, cc in self._MAP.items():
            if rc not in raw.columns:
                continue
            out[cc] = raw[rc].astype(str) if cc == "label" \
                else raw[rc].astype(str).str.lower() if cc == "proto" \
                else pd.to_numeric(raw[rc], errors="coerce")
        if "_total_pkts" in out.columns:
            out["src_pkts"] = (out["_total_pkts"] / 2).round().astype("Int64")
            out["dst_pkts"] = out["_total_pkts"] - out["src_pkts"]
            out.drop(columns=["_total_pkts"], inplace=True)
        if "_total_bytes" in out.columns and "src_bytes" in out.columns:
            out["dst_bytes"] = out["_total_bytes"] - out["src_bytes"]
            out.drop(columns=["_total_bytes"], inplace=True)
        out.replace([np.inf, -np.inf], np.nan, inplace=True)
        out["label"] = out["label"].map(self._parse_label)
        out.dropna(subset=["label"], inplace=True)
        logger.info("CTU-13: %d rows (Botnet+Benign)", len(out))
        return _to_canonical(out)


# ── CICIoT2023 ───────────────────────────────────────────────────────────────

class CICIoT2023Loader:
    """Label comes from the parent folder name; proto inferred from binary indicator columns.

    Memory note
    -----------
    CICIoT2023 has ~46M rows across 309 CSVs. Loading all of them at once
    causes OOM even on 32 GB machines when the other datasets are already in
    memory. We cap each unified label class at max_rows_per_class rows during
    loading — the balancer step caps at 30K anyway, so 60K is more than enough
    to give SMOTE good variety while keeping peak RAM under ~1 GB for this loader.
    """

    _MAP = {
        "Rate": "rate", "IAT": "iat_mean", "Variance": "iat_std",
        "AVG": "pkt_len_mean", "Std": "pkt_len_std",
        "fin_flag_number": "flag_fin", "syn_flag_number": "flag_syn",
        "rst_flag_number": "flag_rst", "psh_flag_number": "flag_psh",
        "ack_flag_number": "flag_ack",
    }
    _PROTO_COLS = ["TCP", "UDP", "ICMP", "ARP"]

    def load(
        self,
        path: pathlib.Path = DATA_NET_V3 / "ciciot2023",
        max_rows_per_class: int = 60_000,
    ) -> pd.DataFrame:
        files = sorted(path.rglob("*.csv"))
        if not files:
            raise FileNotFoundError(path)

        # Track collected rows per unified label; stop reading once cap is hit
        class_counts: dict[str, int] = {}
        parts = []

        for fp in files:
            lbl = _map_label(fp.parent.name)
            if lbl is None:
                continue
            already = class_counts.get(lbl, 0)
            if already >= max_rows_per_class:
                continue                       # enough rows for this class
            remaining = max_rows_per_class - already
            try:
                df = pd.read_csv(fp, low_memory=False, nrows=remaining)
            except Exception as e:
                logger.warning("CICIoT2023 skip %s: %s", fp.name, e)
                continue
            df["_lbl"] = lbl
            class_counts[lbl] = already + len(df)
            parts.append(df)

        if not parts:
            raise ValueError("No valid CICIoT2023 files loaded from " + str(path))

        raw = pd.concat(parts, ignore_index=True)
        return self._normalise(raw, max_rows_per_class)

    def _normalise(self, raw: pd.DataFrame, cap: int = 60_000) -> pd.DataFrame:
        out = pd.DataFrame()
        out["label"] = raw["_lbl"].astype(str)
        for rc, cc in self._MAP.items():
            if rc in raw.columns:
                out[cc] = pd.to_numeric(raw[rc], errors="coerce")

        # Vectorized proto using np.select — avoids row-by-row apply()
        conditions, choices = [], []
        for p in self._PROTO_COLS:
            if p in raw.columns:
                conditions.append(raw[p].values == 1)
                choices.append(p.lower())
        out["proto"] = np.select(conditions, choices, default="other") \
                       if conditions else "other"

        if "Tot size" in raw.columns:
            tot = pd.to_numeric(raw["Tot size"], errors="coerce")
            out["src_bytes"] = (tot * 0.6).round().astype("Int64")
            out["dst_bytes"] = (tot * 0.4).round().astype("Int64")

        out.replace([np.inf, -np.inf], np.nan, inplace=True)
        logger.info(
            "CICIoT2023: %d rows loaded (cap=%d/class) | classes: %s",
            len(out), cap, out["label"].value_counts().to_dict(),
        )
        return _to_canonical(out)


class BenignFlowsLoader:
    def load(self, path: pathlib.Path = DATA_NET_V3 / "benign_flows.parquet") -> pd.DataFrame:
        if not path.exists():
            logger.warning("Benign flows parquet file not found at %s. Skipping.", path)
            return pd.DataFrame(columns=CANONICAL_COLS)
        df = pd.read_parquet(path)
        logger.info("Benign flows database: %d rows", len(df))
        return _to_canonical(df)


# ── Unification ───────────────────────────────────────────────────────────────

def unify_schema(frames: list[pd.DataFrame]) -> pd.DataFrame:
    """Concatenate loader outputs; log label distribution."""
    combined = pd.concat(frames, ignore_index=True)
    combined.dropna(subset=["label"], inplace=True)
    combined.reset_index(drop=True, inplace=True)
    logger.info(
        "unify_schema: %d rows\n%s",
        len(combined),
        combined["label"].value_counts().to_string(),
    )
    return combined


class NetworkDataLoader:
    """Convenience orchestrator — loads all enabled datasets and unifies them."""

    def __init__(
        self,
        include_cic2017: bool = True,
        include_cic2018: bool = True,
        include_unsw: bool = True,
        include_ctu13: bool = True,
        include_ciciot: bool = True,
        include_benign_flows: bool = True,
    ):
        self.flags = dict(
            cic2017=include_cic2017, cic2018=include_cic2018,
            unsw=include_unsw, ctu13=include_ctu13, ciciot=include_ciciot,
            benign_flows=include_benign_flows,
        )

    def load_all(self) -> pd.DataFrame:
        loaders = {
            "cic2017": CIC2017Loader,
            "cic2018": CIC2018Loader,
            "unsw":    UNSWLoader,
            "ctu13":   CTU13Loader,
            "ciciot":  CICIoT2023Loader,
            "benign_flows": BenignFlowsLoader,
        }
        frames = []
        for key, cls in loaders.items():
            if self.flags.get(key):
                logger.info("Loading %s ...", key)
                frames.append(cls().load())
        return unify_schema(frames)
