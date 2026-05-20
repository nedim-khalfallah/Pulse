"""
VetraGuard Detection Engine — V3 Network Feature Extractor (inference-time)
===========================================================================
Converts a parsed VetraGuard network telemetry event dict into the 22-column
float32 feature vector expected by the V3 network stacked ensemble.

Feature schema mirrors ml_v3/models/network/network_metadata.json:
  duration, payload_ratio, src_bytes, iat_mean, byte_entropy, pkt_len_mean,
  pkt_len_std, rate, dst_bytes, iat_std, src_pkts, dst_pkts, flag_ack,
  pkt_len_cv, flag_psh, flag_syn, proto_udp, flag_rst, proto_tcp, proto_other,
  flag_urg, proto_icmp

Design notes
------------
* Handles events from the C++ standalone network sensor (which provides full
  CICIDS-style flow stats) and the Pulse Agent embedded network analyzers
  (which provide packet-level fields only — most flow stats default to 0).
* Derived features (rate, payload_ratio, byte_entropy, pkt_len_cv) are
  computed from raw fields whenever possible.
* Protocol and TCP flags are decoded from multiple formats
  (string "SYN|ACK", bit-flag dict, integer bitmask).
"""

import math
from typing import Any, Dict, List

import numpy as np

# ── Canonical feature list — MUST match network_metadata.json order ───────────

V3_NETWORK_FEATURE_NAMES: List[str] = [
    "duration",
    "payload_ratio",
    "src_bytes",
    "iat_mean",
    "byte_entropy",
    "pkt_len_mean",
    "pkt_len_std",
    "rate",
    "dst_bytes",
    "iat_std",
    "src_pkts",
    "dst_pkts",
    "flag_ack",
    "pkt_len_cv",
    "flag_psh",
    "flag_syn",
    "proto_udp",
    "flag_rst",
    "proto_tcp",
    "proto_other",
    "flag_urg",
    "proto_icmp",
]


# ── TCP flag decoder ──────────────────────────────────────────────────────────

def _parse_tcp_flags(flags_raw: Any) -> Dict[str, int]:
    """
    Parse tcp_flags into a normalised dict.
    Accepts:
      - dict  : {"syn": 1, "ack": 1, ...}
      - int   : TCP flags byte (e.g. 0x12 = SYN+ACK)
      - str   : "SYN", "SYN|ACK", "SYN ACK", "0x012" etc.
    """
    if isinstance(flags_raw, dict):
        return {k.lower(): int(bool(v)) for k, v in flags_raw.items()}

    if isinstance(flags_raw, int):
        # Standard TCP flag byte bit positions
        return {
            "fin": int((flags_raw >> 0) & 1),
            "syn": int((flags_raw >> 1) & 1),
            "rst": int((flags_raw >> 2) & 1),
            "psh": int((flags_raw >> 3) & 1),
            "ack": int((flags_raw >> 4) & 1),
            "urg": int((flags_raw >> 5) & 1),
        }

    if isinstance(flags_raw, str):
        s = flags_raw.upper()
        # Support hex like "0x012"
        if s.startswith("0X"):
            try:
                v = int(s, 16)
                return _parse_tcp_flags(v)
            except ValueError:
                pass
        return {
            "syn": int("SYN" in s),
            "ack": int("ACK" in s),
            "psh": int("PSH" in s),
            "rst": int("RST" in s),
            "urg": int("URG" in s),
            "fin": int("FIN" in s),
        }

    return {}


# ── Main inference function ───────────────────────────────────────────────────

def build_network_feature_vector_v3(
    event: Dict[str, Any],
    feature_names: List[str] = V3_NETWORK_FEATURE_NAMES,
) -> np.ndarray:
    """
    Convert a parsed VetraGuard network telemetry event dict → float32 vector
    aligned to the V3 training-time network feature schema (22 features).

    Fields available from C++ standalone sensor:
        duration, src_bytes, dst_bytes, src_pkts, dst_pkts,
        pkt_len_mean, pkt_len_std, iat_mean, iat_std, tcp_flags, protocol

    Fields available from Pulse Agent embedded analyzers:
        src_ip, dst_ip, src_port, dst_port, protocol, tcp_flags

    When flow-level statistics are missing they default to 0.  The model was
    trained on CICIDS-style NetFlow data so events with all-zero stats will
    tend to score low — this is the correct safe fallback (no false positives).
    """
    # ── Flow statistics ──────────────────────────────────────────────────────
    duration     = float(event.get("duration",     0) or 0)
    src_bytes    = float(event.get("src_bytes",    0) or 0)
    dst_bytes    = float(event.get("dst_bytes",    0) or 0)
    src_pkts     = float(event.get("src_pkts",     0) or 0)
    dst_pkts     = float(event.get("dst_pkts",     0) or 0)
    pkt_len_mean = float(event.get("pkt_len_mean", 0) or 0)
    pkt_len_std  = float(event.get("pkt_len_std",  0) or 0)
    iat_mean     = float(event.get("iat_mean",     0) or 0)
    iat_std      = float(event.get("iat_std",      0) or 0)

    # ── Derived features ─────────────────────────────────────────────────────
    rate          = src_pkts / duration if duration > 0 else 0.0
    payload_ratio = src_bytes / (dst_bytes + 1.0)
    pkt_len_cv    = pkt_len_std / (pkt_len_mean + 1e-9)

    # Shannon entropy proxy of src/dst byte ratio
    total = src_bytes + dst_bytes + 1.0
    p     = max(1e-9, min(1.0 - 1e-9, src_bytes / total))
    byte_entropy = -(p * math.log2(p) + (1.0 - p) * math.log2(1.0 - p))

    # ── Protocol one-hot ─────────────────────────────────────────────────────
    proto = str(event.get("protocol", "") or "").upper()
    proto_tcp   = int(proto == "TCP")
    proto_udp   = int(proto == "UDP")
    proto_icmp  = int(proto == "ICMP")
    proto_other = int(proto not in ("", "TCP", "UDP", "ICMP"))

    # ── TCP flags ────────────────────────────────────────────────────────────
    flags    = _parse_tcp_flags(event.get("tcp_flags"))
    flag_syn = int(bool(flags.get("syn", 0)))
    flag_ack = int(bool(flags.get("ack", 0)))
    flag_psh = int(bool(flags.get("psh", 0)))
    flag_rst = int(bool(flags.get("rst", 0)))
    flag_urg = int(bool(flags.get("urg", 0)))

    # ── Assemble feature map ─────────────────────────────────────────────────
    feat_map: Dict[str, float] = {
        "duration":      duration,
        "payload_ratio": payload_ratio,
        "src_bytes":     src_bytes,
        "iat_mean":      iat_mean,
        "byte_entropy":  byte_entropy,
        "pkt_len_mean":  pkt_len_mean,
        "pkt_len_std":   pkt_len_std,
        "rate":          rate,
        "dst_bytes":     dst_bytes,
        "iat_std":       iat_std,
        "src_pkts":      src_pkts,
        "dst_pkts":      dst_pkts,
        "flag_ack":      float(flag_ack),
        "pkt_len_cv":    pkt_len_cv,
        "flag_psh":      float(flag_psh),
        "flag_syn":      float(flag_syn),
        "proto_udp":     float(proto_udp),
        "flag_rst":      float(flag_rst),
        "proto_tcp":     float(proto_tcp),
        "proto_other":   float(proto_other),
        "flag_urg":      float(flag_urg),
        "proto_icmp":    float(proto_icmp),
    }

    return np.array(
        [feat_map.get(f, 0.0) for f in feature_names],
        dtype=np.float32,
    )
