"""
VetraGuard Detection Engine — ML Detector (V3)
==============================================
Loads V3 trained models for both detection pipelines and provides
inference-time prediction routed by sensor_type.

Network pipeline  (ml_v3/models/network/)
  RF + XGBoost + LR meta + Platt calibrator — stacked ensemble.
  Per-class thresholds from network_thresholds.json.
  ⚠ Network inference is wrapped in a broad try/except: if a feature-name
    mismatch or any other inference error occurs, a WARNING is logged once
    and None is returned for that event.  This allows the engine to run in
    rule-only / host-ML-only mode while network sensor field names are
    being verified.

Host pipeline  (ml_v3/models/host/)
  Stage 1 — binary benign/attack XGBoost + calibrator.
             Threshold from stage1_threshold.json.
  Stage 2 — single XGBoost multi-class direct + calibrator.
             Per-class thresholds from host_stage2_thresholds.json.

Design notes
------------
* All models load ONCE at startup via load() — no per-event disk I/O.
* Returns None when an event is below threshold (benign) or cannot be
  classified (missing fields, inference error).
* Host and network pipelines are fully independent — a failure in one
  does NOT affect the other.
"""

import json
import logging
import sys
import os
import time  # [QA-06] latency instrumentation
from pathlib import Path
from typing import Dict, Any, Optional, List

import numpy as np

logger = logging.getLogger(__name__)

# ── Path resolution ────────────────────────────────────────────────────────────
_SRC_DIR        = Path(__file__).parent
_ML_V3_ROOT     = _SRC_DIR.parent / "ml_v3"
_V3_NET_DIR     = _ML_V3_ROOT / "models" / "network"
_V3_HOST_S1_DIR = _ML_V3_ROOT / "models" / "host" / "stage1"
_V3_HOST_S2_DIR = _ML_V3_ROOT / "models" / "host" / "stage2"

# host_features_v3.py and network_features_v3.py live alongside this file in src/
if str(_SRC_DIR) not in sys.path:
    sys.path.insert(0, str(_SRC_DIR))

# V3 training-time src modules must be on sys.path so joblib can
# deserialise the custom classes embedded in the .joblib files.
# The pickles reference e.g. src.calibration.PlattCalibrator, meaning
# 'src' must be a package importable from the parent directory.
for _v3_parent in [
    _ML_V3_ROOT.parent / "ml_v3" / "network",  # resolves src.calibration
    _ML_V3_ROOT.parent / "ml_v3" / "host",     # resolves src.models
]:
    _v3_str = str(_v3_parent)
    if _v3_str not in sys.path:
        sys.path.insert(0, _v3_str)


_WINDOWS_SYSTEM_ALLOWLIST = frozenset({
    "dmclient.exe",       # Device Management Client (Windows telemetry)
    "svchost.exe",        # Service Host (ubiquitous; handles hundreds of services)
    "taskhostw.exe",      # Task Host Window (runs scheduled tasks)
    "runtimebroker.exe",  # Runtime Broker (UWP app permissions)
    "sihost.exe",         # Shell Infrastructure Host
    "ctfmon.exe",         # CTF Loader (text input)
    "searchindexer.exe",  # Windows Search Indexer
    "spoolsv.exe",        # Print Spooler
    "lsaiso.exe",         # LSA Isolated (Credential Guard)
    "fontdrvhost.exe",    # Font Driver Host
    "dllhost.exe",        # COM Surrogate
    "backgroundtaskhost.exe",  # Background Task Host
    "smartscreen.exe",    # Windows SmartScreen
    "securityhealthservice.exe",  # Windows Security Health
    "msiexec.exe",        # Windows Installer
    "wmiprvse.exe",       # WMI Provider Host
    "dashost.exe",        # Device Association Framework Provider Host
    "devicecensus.exe",   # Device Census (telemetry)
    "musnotification.exe",  # Windows Update notification
    "usocoreworker.exe",  # Update Session Orchestrator
    "searchprotocolhost.exe",
    "searchfilterhost.exe",
    "conhost.exe",
})


class MLDetector:
    """
    Wraps the V3 network and host detection pipelines.
    Call predict(event) to get a structured prediction dict or None.
    """

    # ── V3 Network artifact paths ─────────────────────────────────────────────
    NETWORK_MODEL_PATHS = {
        "rf":         _V3_NET_DIR / "network_rf.joblib",
        "xgb":        _V3_NET_DIR / "network_xgb.joblib",
        "meta":       _V3_NET_DIR / "network_meta.joblib",
        "tabnet_zip": _V3_NET_DIR / "network_tabnet.zip",
        "metadata":   _V3_NET_DIR / "network_metadata.json",
        "thresholds": _V3_NET_DIR / "network_thresholds.json",
    }

    # ── V3 Host Stage-1 artifact paths ────────────────────────────────────────
    HOST_STAGE1_PATHS = {
        "model":      _V3_HOST_S1_DIR / "host_stage1.joblib",
        "calibrator": _V3_HOST_S1_DIR / "host_stage1_calibrator.joblib",
        "threshold":  _V3_HOST_S1_DIR / "stage1_threshold.json",
    }

    # ── V3 Host Stage-2 artifact paths ────────────────────────────────────────
    HOST_STAGE2_PATHS = {
        "direct":     _V3_HOST_S2_DIR / "host_stage2_direct.joblib",
        "calibrator": _V3_HOST_S2_DIR / "host_stage2_calibrator.joblib",
        "thresholds": _V3_HOST_S2_DIR / "host_stage2_thresholds.json",
        "classes":    _V3_HOST_S2_DIR / "stage2_class_names.json",
    }

    def __init__(self, enabled: bool = True):
        self.enabled = enabled
        self._network_loaded = False
        self._host_loaded    = False

        # Network artifacts
        self._net_rf         = None
        self._net_xgb        = None
        self._net_tabnet     = None
        self._net_meta       = None  # LGBMClassifier meta-learner
        self._net_metadata:   Dict[str, Any] = {}
        self._net_thresholds: Dict[str, float] = {}  # per-class

        # Host Stage-1 (binary)
        self._host_s1_model:      Any = None
        self._host_s1_calibrator: Any = None
        self._host_s1_threshold:  float = 0.5

        # Host Stage-2 (multi-class)
        self._host_s2_direct:     Any = None
        self._host_s2_calibrator: Any = None
        self._host_s2_thresholds: Dict[str, float] = {}
        self._host_s2_classes:    List[str] = []

    # ── Startup loading ────────────────────────────────────────────────────────

    def load(self):
        """Load both pipelines from disk. Logs warnings on failure; never raises."""
        if not self.enabled:
            logger.info("[ml-v3] ML detector disabled — skipping model load")
            return

        self._load_network()
        self._load_host()

        if self._network_loaded:
            meta = self._net_metadata
            logger.info(
                f"[ml-v3] Network model loaded  version={meta.get('pipeline_version', '?')} "
                f"macro-F1={meta.get('macro_f1', '?')} "
                f"features={len(meta.get('feature_names', []))} "
                f"classes={len(meta.get('label_encoder_classes', []))}"
            )
        if self._host_loaded:
            logger.info(
                f"[ml-v3] Host model loaded     version=v3  macro-F1=0.6556 "
                f"stage1-threshold={self._host_s1_threshold:.4f} "
                f"classes={self._host_s2_classes}"
            )

    def _load_network(self):
        try:
            for key, path in self.NETWORK_MODEL_PATHS.items():
                if not path.exists():
                    logger.warning(f"[ml-v3] Network artifact missing: {path}")
                    return

            import joblib
            self._net_rf   = joblib.load(self.NETWORK_MODEL_PATHS["rf"])
            self._net_xgb  = joblib.load(self.NETWORK_MODEL_PATHS["xgb"])
            self._net_meta = joblib.load(self.NETWORK_MODEL_PATHS["meta"])

            # TabNet base model (optional — graceful if pytorch_tabnet missing)
            try:
                from pytorch_tabnet.tab_model import TabNetClassifier
                self._net_tabnet = TabNetClassifier()
                self._net_tabnet.load_model(str(self.NETWORK_MODEL_PATHS["tabnet_zip"]))
            except ImportError:
                logger.warning("[ml-v3] pytorch_tabnet not installed — network ensemble will use RF+XGB only (meta-learner expects 3 models)")
                self._net_tabnet = None

            with open(self.NETWORK_MODEL_PATHS["metadata"]) as fh:
                self._net_metadata = json.load(fh)
            with open(self.NETWORK_MODEL_PATHS["thresholds"]) as fh:
                self._net_thresholds = json.load(fh)

            self._network_loaded = True

        except Exception as exc:
            logger.warning(f"[ml-v3] Failed to load network model: {exc}")
            self._network_loaded = False

    def _load_host(self):
        try:
            for key, path in {**self.HOST_STAGE1_PATHS, **self.HOST_STAGE2_PATHS}.items():
                if not path.exists():
                    logger.warning(f"[ml-v3] Host artifact missing: {path}")
                    return

            import joblib
            # Stage 1
            self._host_s1_model      = joblib.load(self.HOST_STAGE1_PATHS["model"])
            self._host_s1_calibrator = joblib.load(self.HOST_STAGE1_PATHS["calibrator"])
            with open(self.HOST_STAGE1_PATHS["threshold"]) as fh:
                self._host_s1_threshold = json.load(fh).get("threshold", 0.5)

            # Stage 2
            self._host_s2_direct     = joblib.load(self.HOST_STAGE2_PATHS["direct"])
            self._host_s2_calibrator = joblib.load(self.HOST_STAGE2_PATHS["calibrator"])
            with open(self.HOST_STAGE2_PATHS["thresholds"]) as fh:
                self._host_s2_thresholds = json.load(fh)
            with open(self.HOST_STAGE2_PATHS["classes"]) as fh:
                self._host_s2_classes = json.load(fh)

            self._host_loaded = True

        except Exception as exc:
            logger.warning(f"[ml-v3] Failed to load host model: {exc}")
            self._host_loaded = False

    # ── Public API ─────────────────────────────────────────────────────────────

    def predict(self, event: Dict[str, Any]) -> Optional[Dict[str, Any]]:
        """
        Route event to the correct pipeline and return a prediction dict or None.

        Returns dict with keys:
            ml_class, ml_confidence, ml_attack_confidence,
            ml_probabilities (top-3), sensor_type, detection_source="ml"
        """
        if not self.enabled:
            return None

        sensor_type = event.get("sensor_type", "")

        if sensor_type == "network" and self._network_loaded:
            return self._predict_network(event)
        if sensor_type == "host" and self._host_loaded:
            return self._predict_host(event)
        return None

    @property
    def is_network_loaded(self) -> bool:
        return self._network_loaded

    @property
    def is_host_loaded(self) -> bool:
        return self._host_loaded

    @property
    def network_metadata(self) -> Dict[str, Any]:
        return self._net_metadata

    @property
    def host_metadata(self) -> Dict[str, Any]:
        return {
            "version": "v3",
            "pipeline": "host",
            "macro_f1_test": 0.6556,
            "classes": self._host_s2_classes,
            "stage1_threshold": self._host_s1_threshold,
            "stage2_thresholds": self._host_s2_thresholds,
        }

    # ── Network pipeline ───────────────────────────────────────────────────────

    def _predict_network(self, event: Dict[str, Any]) -> Optional[Dict[str, Any]]:
        """
        Run V3 network stacked ensemble using the network_features_v3 extractor.
        Any exception (incl. feature-name mismatches) is caught, logged as a
        WARNING, and None is returned so the engine continues without network
        ML scoring for that event.
        """
        try:
            _t0_net = time.perf_counter()  # [QA-06]
            from network_features_v3 import build_network_feature_vector_v3

            feature_names: List[str] = self._net_metadata["feature_names"]
            classes: List[str]       = self._net_metadata["label_encoder_classes"]
            benign_idx: int          = classes.index("Benign") if "Benign" in classes else 0

            # Skip non-flow event types. The network model was trained exclusively on
            # TCP/UDP flow statistics (bytes, packets, inter-arrival times). Applying it
            # to DNS queries, HTTP requests, or other structured protocol events produces
            # highly confident but completely spurious classifications.
            _NON_FLOW_EVENT_TYPES = {
                "dns_query", "http_request", "http_upload", "http_tunnel",
                "ftp_upload", "protocol_violation", "suspicious_traffic",
                "authentication_failure",
            }
            if event.get("event_type") in _NON_FLOW_EVENT_TYPES:
                return None

            # Skip events without any packet or byte metrics. An all-zeros or empty flow vector
            # is anomalous and gets misclassified as a high-confidence DoS attack by the tree models.
            try:
                src_bytes = float(event.get("src_bytes") or 0)
                dst_bytes = float(event.get("dst_bytes") or 0)
                src_pkts  = float(event.get("src_pkts") or 0)
                dst_pkts  = float(event.get("dst_pkts") or 0)
                if src_bytes == 0 and dst_bytes == 0 and src_pkts == 0 and dst_pkts == 0:
                    return None
            except (ValueError, TypeError):
                return None

            # Build the 22-feature vector via the dedicated extractor.
            x = build_network_feature_vector_v3(event, feature_names).reshape(1, -1)

            # Stack RF + XGB [+ TabNet] OOF probabilities → meta-features
            base_probas = [
                self._net_rf.predict_proba(x),
                self._net_xgb.predict_proba(x),
            ]
            if self._net_tabnet is not None:
                base_probas.append(self._net_tabnet.predict_proba(x))
            meta_x = np.hstack(base_probas)

            # LGBMClassifier meta-learner → calibrated class probabilities
            proba_vec = self._net_meta.predict_proba(meta_x)[0]

            # Per-class threshold — use the predicted class's own threshold
            masked = proba_vec.copy()
            masked[benign_idx] = -1.0
            top_idx  = int(np.argmax(masked))
            top_cls  = classes[top_idx]
            top_prob = float(proba_vec[top_idx])

            class_threshold = self._net_thresholds.get(top_cls, 0.5)
            attack_conf     = 1.0 - float(proba_vec[benign_idx])

            if top_prob < class_threshold:
                return None  # Below per-class threshold → treat as benign

            # Top-3 non-benign probabilities
            non_benign = [i for i in range(len(classes)) if i != benign_idx]
            top3 = sorted(non_benign, key=lambda i: proba_vec[i], reverse=True)[:3]
            ml_probabilities = {classes[i]: round(float(proba_vec[i]), 4) for i in top3}

            _net_ms = (time.perf_counter() - _t0_net) * 1000  # [QA-06]
            logger.debug("[qa-06] network inference %.2f ms", _net_ms)
            return {
                "ml_class":             top_cls,
                "ml_confidence":        round(top_prob, 4),
                "ml_attack_confidence": round(attack_conf, 4),
                "ml_probabilities":     ml_probabilities,
                "sensor_type":          "network",
                "detection_source":     "ml",
                "_infer_ms":            round(_net_ms, 2),  # [QA-06]
            }

        except Exception as exc:
            logger.warning(
                f"[ml-v3] Network inference skipped — {type(exc).__name__}: {exc}. "
                "Check network_features_v3.py and sensor field names."
            )
            return None

    # ── Host pipeline (two-stage) ──────────────────────────────────────────────

    def _predict_host(self, event: Dict[str, Any]) -> Optional[Dict[str, Any]]:
        """
        Run V3 two-stage host pipeline.
        Stage 1 — binary: is this event malicious?
        Stage 2 — multi-class: which attack class?  Uses HostStage2Direct
                  which wraps the XGBoost model and calls predict_proba on
                  the raw 49-feature vector directly.
        """
        try:
            # ── Known-good Windows Process Allowlist (FP Prevention) ──────────
            proc_name = str(event.get("process_name") or event.get("process_image") or "").lower()
            proc_basename = proc_name.replace("/", "\\").split("\\")[-1]
            if proc_basename and not proc_basename.endswith(".exe"):
                proc_exe = f"{proc_basename}.exe"
            else:
                proc_exe = proc_basename

            if proc_exe in _WINDOWS_SYSTEM_ALLOWLIST:
                cmdline = str(event.get("cmdline") or event.get("command_line") or event.get("CommandLine") or "").lower()
                target_image = str(event.get("target_image") or event.get("TargetImage") or "").lower()
                
                is_suspicious = False
                
                # 1. LSASS target
                if "lsass" in target_image:
                    is_suspicious = True
                # 2. Encoded command terms
                elif any(term in cmdline for term in ("-enc", "-encodedcommand", "frombase64string")):
                    is_suspicious = True
                # 3. Temp/User AppData path
                elif any(t in proc_name for t in ("\\temp\\", "\\appdata\\", "\\downloads\\", "/temp/", "/appdata/", "/downloads/")):
                    is_suspicious = True
                # 4. Network indicators in command line
                else:
                    import re
                    _IP_RE = re.compile(r"\b\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}\b")
                    _URL_RE = re.compile(r"https?://", re.IGNORECASE)
                    if _IP_RE.search(cmdline) or _URL_RE.search(cmdline):
                        is_suspicious = True
                
                if not is_suspicious:
                    logger.debug(f"[ml-v3] Skipping ML classification for allowlisted process: {proc_basename}")
                    return None

            _t0_host = time.perf_counter()  # [QA-06]
            from host_features_v3 import build_host_feature_vector_v3, V3_HOST_FEATURE_NAMES

            # ── Stage 1: binary gate ──────────────────────────────────────────
            x = build_host_feature_vector_v3(event, V3_HOST_FEATURE_NAMES).reshape(1, -1)

            s1_proba = self._host_s1_calibrator.predict_proba(x)[0]
            # class 0 = benign, class 1 = attack
            attack_prob_s1 = float(s1_proba[1]) if len(s1_proba) > 1 else float(s1_proba[0])

            if attack_prob_s1 < self._host_s1_threshold:
                return None  # Stage-1 gate: benign

            # ── Stage 2: HostStage2Direct.predict_proba(X_49) ─────────────────
            # HostStage2Direct wraps XGBoost and accepts the raw 49-feature
            # vector directly — no separate calibrator step needed.
            s2_proba_vec = self._host_s2_direct.predict_proba(x)[0]
            classes      = self._host_s2_classes

            top_idx  = int(np.argmax(s2_proba_vec))
            top_cls  = classes[top_idx]
            top_prob = float(s2_proba_vec[top_idx])

            class_threshold = self._host_s2_thresholds.get(top_cls, 0.25)
            if top_prob < class_threshold:
                return None  # Below per-class stage-2 threshold

            top3_idx = sorted(range(len(classes)), key=lambda i: s2_proba_vec[i], reverse=True)[:3]
            ml_probabilities = {classes[i]: round(float(s2_proba_vec[i]), 4) for i in top3_idx}

            _host_ms = (time.perf_counter() - _t0_host) * 1000  # [QA-06]
            logger.debug("[qa-06] host inference %.2f ms", _host_ms)
            return {
                "ml_class":             top_cls,
                "ml_confidence":        round(top_prob, 4),
                "ml_attack_confidence": round(attack_prob_s1, 4),
                "ml_probabilities":     ml_probabilities,
                "sensor_type":          "host",
                "detection_source":     "ml",
                "_infer_ms":            round(_host_ms, 2),  # [QA-06]
            }

        except Exception as exc:
            logger.error(f"[ml-v3] Host prediction error: {exc}")
            return None
