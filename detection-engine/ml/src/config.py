"""
VetraGuard ML Pipeline — Configuration
=======================================
Single source of truth for all paths, constants, and label maps.
Notebooks run from ml/ directory so all paths are relative to Path(".").
"""
from pathlib import Path

# ── Directory layout ──────────────────────────────────────────────────────────
BASE_DIR    = Path(".")           # ml/    (where notebooks run from)
DATA_DIR    = BASE_DIR / "data"
MODELS_DIR  = BASE_DIR / "models"
OUTPUTS_DIR = BASE_DIR / "outputs"
SRC_DIR     = BASE_DIR / "src"

# ── Network raw data ──────────────────────────────────────────────────────────
NET_CIC2017_DIR = DATA_DIR / "network" / "cic2017"
NET_CIC2018_DIR = DATA_DIR / "network" / "cic2018"

# ── Host raw data ─────────────────────────────────────────────────────────────
HOST_SPLUNK_DIR = DATA_DIR / "host" / "splunk_attack_data"

# ── Processed data (checkpoints written by EDA notebooks) ────────────────────
NET_TRAIN_PATH     = DATA_DIR / "network_train.parquet"
NET_TEST_PATH      = DATA_DIR / "network_test.parquet"
NET_FEATURES_PATH  = DATA_DIR / "network_features.json"
NET_LABEL_ENC_PATH = DATA_DIR / "network_label_encoder.joblib"

HOST_TRAIN_PATH     = DATA_DIR / "host_train.parquet"
HOST_TEST_PATH      = DATA_DIR / "host_test.parquet"
HOST_FEATURES_PATH  = DATA_DIR / "host_features.json"
HOST_LABEL_ENC_PATH = DATA_DIR / "host_label_encoder.joblib"

# ── Model artifact paths ──────────────────────────────────────────────────────
NET_MODELS = {
    "rf"         : MODELS_DIR / "network_rf.joblib",
    "xgb"        : MODELS_DIR / "network_xgb.joblib",
    "meta"       : MODELS_DIR / "network_meta.joblib",
    "calibrator" : MODELS_DIR / "network_calibrator.joblib",
    "metadata"   : MODELS_DIR / "network_metadata.json",
}
HOST_MODELS = {
    "rf"         : MODELS_DIR / "host_rf.joblib",
    "xgb"        : MODELS_DIR / "host_xgb.joblib",
    "meta"       : MODELS_DIR / "host_meta.joblib",
    "calibrator" : MODELS_DIR / "host_calibrator.joblib",
    "metadata"   : MODELS_DIR / "host_metadata.json",
}

# ── Training hyper-parameters (override in notebooks as needed) ───────────────
RANDOM_STATE  = 42
TEST_SIZE     = 0.20     # fraction held out for test
CV_FOLDS      = 5        # stratified k-fold for OOF stacking
BAYES_ITER    = 30       # Bayesian search iterations (reduce to 10 for dev runs)
MODEL_VERSION = "2.0.0"

# ── Network label normalisation ───────────────────────────────────────────────
# Maps every raw CIC label variant → canonical class name.
# Keys are UPPERCASED before lookup (see normalize_labels), so add all
# case variants here in their natural uppercase form.
# CIC files decoded as cp1252: em-dash is U+2013 (–), not the mojibake â.
NETWORK_LABEL_MAP: dict[str, str] = {
    "BENIGN": "BENIGN",
    # ── DoS / DDoS ─────────────────────────────────────────────────────────
    "DOS HULK":                   "DoS",
    "DOS GOLDENEYE":              "DoS",
    "DOS SLOWLORIS":              "DoS",
    "DOS SLOWHTTPTEST":           "DoS",
    "DOS ATTACKS-HULK":           "DoS",
    "DOS ATTACKS-GOLDENEYE":      "DoS",
    "DOS ATTACKS-SLOWLORIS":      "DoS",
    "DOS ATTACKS-SLOWHTTPTEST":   "DoS",
    "DOS ATTACKS-LOIC-HTTP":      "DoS",
    "DDOS":                       "DDoS",
    "DDOS ATTACK-HOIC":           "DDoS",
    "DDOS ATTACK-LOIC-UDP":       "DDoS",
    # ── Port scan ──────────────────────────────────────────────────────────
    "PORTSCAN":                   "PortScan",
    # ── Botnet ─────────────────────────────────────────────────────────────
    "BOT":                        "Botnet",
    # ── Brute force ────────────────────────────────────────────────────────
    "BRUTE FORCE":                "BruteForce",
    "FTP-PATATOR":                "BruteForce",
    "SSH-PATATOR":                "BruteForce",
    "BRUTE FORCE -WEB":           "BruteForce",
    "BRUTE FORCE-WEB":            "BruteForce",
    # Web Attack labels — en-dash (U+2013) as decoded by cp1252 from 0x96
    "WEB ATTACK \u2013 BRUTE FORCE":   "BruteForce",
    "WEB ATTACK\u2013BRUTE FORCE":     "BruteForce",
    # ── Web attacks ────────────────────────────────────────────────────────
    "WEB ATTACK \u2013 XSS":           "WebAttack",
    "WEB ATTACK\u2013XSS":             "WebAttack",
    "BRUTE FORCE -XSS":           "WebAttack",
    "XSS":                        "WebAttack",
    "WEB ATTACK \u2013 SQL INJECTION":  "SQLInjection",
    "WEB ATTACK\u2013SQL INJECTION":    "SQLInjection",
    "SQL INJECTION":              "SQLInjection",
    # ── Other ──────────────────────────────────────────────────────────────
    "INFILTRATION":               "Infiltration",
    "HEARTBLEED":                 "Heartbleed",
}


# ── Sysmon EventIDs of interest for host pipeline ─────────────────────────────
SYSMON_EVENT_MAP: dict[int, str] = {
    1:  "ProcessCreate",
    3:  "NetworkConnect",
    7:  "ImageLoad",
    8:  "CreateRemoteThread",
    10: "ProcessAccess",
    11: "FileCreate",
    12: "RegistryCreate",
    13: "RegistryValueSet",
    14: "RegistryKeyRename",
    22: "DNSQuery",
    23: "FileDelete",
    25: "ProcessTampering",
}

# ── LOL / shell process names (lower-case) ────────────────────────────────────
SHELL_PROCESSES: set[str] = {
    "cmd.exe", "powershell.exe", "pwsh.exe",
    "wscript.exe", "cscript.exe", "mshta.exe",
    "wmic.exe", "rundll32.exe", "regsvr32.exe",
    "certutil.exe", "bitsadmin.exe", "msiexec.exe",
    "installutil.exe", "regasm.exe", "regsvcs.exe",
    "msbuild.exe", "cmstp.exe", "odbcconf.exe",
}

# ── MITRE technique → readable label ─────────────────────────────────────────
# Keys are the first 5 chars of the technique (e.g. T1003), matched by prefix.
# Sub-techniques (T1003.001) inherit the parent label if no exact match.
TECHNIQUE_LABEL_MAP: dict[str, str] = {
    "T1003": "CredentialDumping",
    "T1021": "LateralMovement",
    "T1059": "CommandExecution",
    "T1218": "LOLBinExecution",
    "T1547": "Persistence",
    "T1055": "ProcessInjection",
    "T1078": "ValidAccounts",
    "T1110": "BruteForce",
    "T1136": "CreateAccount",
    "T1190": "Exploitation",
    "T1204": "UserExecution",
    "T1486": "Ransomware",
    "T1552": "CredentialAccess",
    "T1560": "DataCollection",
    "T1562": "DefenseEvasion",
    "T1566": "Phishing",
    "T1569": "ServiceExecution",
    "T1574": "HijackExecution",
    "T1548": "PrivilegeEscalation",
}

def technique_to_label(technique_id: str) -> str:
    """Map a MITRE T-code to a readable label. Falls back to the raw ID."""
    prefix = technique_id[:5].upper()
    return TECHNIQUE_LABEL_MAP.get(prefix, technique_id)


def ensure_dirs() -> None:
    """Create all required output directories if they do not exist."""
    for d in [DATA_DIR, MODELS_DIR, OUTPUTS_DIR,
              OUTPUTS_DIR / "network", OUTPUTS_DIR / "host"]:
        d.mkdir(parents=True, exist_ok=True)
