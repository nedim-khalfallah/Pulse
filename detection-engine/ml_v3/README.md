# VetraGuard — ML Pipeline V3

> **Status:** Scaffold only. No models have been trained. No implementation code has been written.
> This README documents the complete technical plan for Pipeline V3 and serves as the
> authoritative reference for everything that will be built in this folder.

---

## Table of Contents

1. [Why V3 Exists](#1-why-v3-exists)
2. [What Is Kept from V2](#2-what-is-kept-from-v2)
3. [Network Pipeline V3](#3-network-pipeline-v3)
4. [Host Pipeline V3](#4-host-pipeline-v3)
5. [Dataset Download Instructions](#5-dataset-download-instructions)
6. [Directory Layout](#6-directory-layout)
7. [Execution Order](#7-execution-order)
8. [Output Artefacts](#8-output-artefacts)
9. [Integration Note](#9-integration-note)

---

## 1. Why V3 Exists

### 1.1 Network Model — Root Cause of Failure

The V2 network model achieved a **macro-F1 of 0.533** against a **weighted F1 of 0.945**.
The high weighted score is misleading: it is dominated by the majority DoS/DDoS and
Benign classes. The macro score exposes the real problem — the model is nearly non-functional
on rare attack types.

| Class | Training samples (V2) | V2 per-class F1 |
|---|---|---|
| SQLInjection | ~16 | ~0.00 |
| Infiltration | ~7 | ~0.00 |
| WebAttack | ~45 | Very low |
| Botnet | Moderate | Moderate |

**Root causes:**

1. **Irreducible data sparsity.** SMOTE cannot synthesise meaningful variety from 7–45 real
   samples. The generated points cluster tightly around the few real examples and do not
   cover the true class manifold. No amount of SMOTE tuning fixes a 7-sample class.

2. **Wrong feature space for application-layer attacks.** SQLInjection, WebAttack, and
   Infiltration are payload-level phenomena. Flow statistics (byte counts, packet lengths,
   inter-arrival times) are nearly identical between these attacks and benign HTTPS traffic.
   The model has insufficient discriminative signal regardless of how much data it sees.

3. **Meta-learner assumption violation.** Logistic Regression as the meta-learner assumes
   the base model outputs are linearly separable. When Random Forest and XGBoost produce
   correlated errors (which they do on the rare classes), LR cannot recover — it just
   averages correlated mistakes.

### 1.2 Host Model — Root Cause of Failure

The V2 host model achieved a **macro-F1 of 0.555** (weighted 0.647).
The critical failure: ~51 % of true `CredentialDumping` events are classified as `Persistence`.

**Root causes:**

1. **Clean-room data bias.** The Splunk Attack Data simulations are consistent, scripted,
   and lack the noise and variation of real attacker behaviour. The model memorises simulation
   artefacts rather than learning generalisable attack patterns.

2. **Insufficient discriminative features.** The V2 29-element feature vector does not include:
   - `GrantedAccess` bitmask flags (highly specific to LSASS dumping)
   - Sysmon EventID 10 (ProcessAccess targeting LSASS) as an explicit feature
   - Process ancestry beyond parent-child (grandparent matters for lateral movement)
   - Temporal context (credential dumping is a *sequence* of events, not a single event)

3. **Independent event treatment.** Treating each Sysmon log entry in isolation destroys
   the sequential signal that distinguishes CredentialDumping (access LSASS → export secrets
   → clean up) from Persistence (registry write → scheduled task → disguised binary).

4. **Single-stage multi-class design.** The benign class dominates the training objective.
   The model learns to avoid FP on benign traffic at the cost of precision between attack
   types that look similar in aggregate feature space.

---

## 2. What Is Kept from V2

The following design decisions are retained because they were validated as sound:

- **Random Forest + XGBoost as base models** — complementary bias profiles; RF is slower
  but robust to outliers, XGBoost corrects residuals iteratively.
- **SMOTE-Tomek balancing** — retained with per-class caps; Tomek links clean boundary
  noise introduced by SMOTE.
- **Platt scaling calibration** — model outputs are used as risk scores in the dashboard;
  calibrated probabilities are essential for threshold-based alerting.
- **Train / validation / test split discipline** — SMOTE applied only inside the training
  fold; test set is never touched during balancing or threshold search.

---

## 3. Network Pipeline V3

### 3.1 Datasets

| Dataset | Version / Notes | Adds |
|---|---|---|
| **CIC-IDS-2017** | Already available in `data/network/cic2017/` | Baseline classes |
| **CSE-CIC-IDS-2018** | Already available in `data/network/cic2018/` | Additional DoS variants |
| **UNSW-NB15** | 175 K records, 9 attack categories, far better class balance than CIC | Improves minority class coverage overall |
| **CTU-13** | 13 real botnet scenarios from infected machines (not simulated) | Directly improves Botnet class coverage with real traffic |
| **CICIoT2023** | IoT-specific attack traffic | Relevant to VetraGuard's IoT sensor deployment context |

**Rationale for each addition:**

- **UNSW-NB15:** Its 9 categories (Fuzzers, Analysis, Backdoor, DoS, Exploits, Generic,
  Reconnaissance, Shellcode, Worms) overlap with CIC classes but are independently captured.
  More importantly, its class distribution is far less skewed, so adding it increases minority
  class representation without manufacturing synthetic examples.

- **CTU-13:** The Botnet class in CIC datasets is simulation-based. CTU-13 provides real
  botnet C&C traffic (Neris, Rbot, Virut, etc.) from a real infected university network.
  This substantially improves Botnet generalisation and reduces the risk of the model
  learning simulation artefacts.

- **CICIoT2023:** VetraGuard deploys network sensors on IoT-adjacent infrastructure.
  IoT attack traffic patterns (MQTT floods, CoAP amplification, lightweight protocol abuse)
  are largely absent from CIC-IDS-2017/2018 and UNSW-NB15.

### 3.2 Feature Engineering

**Retained from V2:** The 18 flow-level features selected via Pearson correlation
(|r| > 0.99 threshold removed — see note below).

> **Note on V2 feature selection:** The |r| > 0.99 threshold in V2 was used to eliminate
> near-identical features (not to select informative ones). In V3 this is replaced by a
> proper importance-based selection step in `02_network_feature_eng.ipynb`.

**New payload-derived features** (extracted from network sensor telemetry where available):

| Feature | Why it helps |
|---|---|
| `http_method_enc` | HTTP method (GET/POST/PUT/DELETE) encoded as integer; POST-heavy patterns are diagnostic for SQLInjection |
| `uri_length` | Abnormally long URIs are characteristic of SQL injection and path traversal |
| `query_string_entropy` | High Shannon entropy in query parameters is a strong signal for encoded payloads |
| `header_count` | Unusual header counts appear in HTTP-based exploit kits |

These four features are the key reason why SQLInjection, WebAttack, and Infiltration will
become separable in V3 when they were not in V2. Flow statistics cannot distinguish
`GET /index.php` from `GET /index.php?id=1 UNION SELECT ...` — URI length and query
entropy can.

### 3.3 Architecture

```
                        ┌─────────────────────────────────────────┐
                        │           Stacked Ensemble               │
                        │                                          │
  X_train ──────┬──────►│  Base 1: Random Forest                  │
                │        │  Base 2: XGBoost                        │
                │        │  Base 3: TabNet                         ├──► meta-features
                │        └─────────────────────────────────────────┘
                │                                                         │
                └──────────────────────────────────────────────────────┐  │
                                                                        ▼  ▼
                                                              ┌──────────────────┐
                                                              │  Meta-learner:   │
                                                              │  LightGBM        │
                                                              └────────┬─────────┘
                                                                       │
                                                              Platt Calibration
                                                                       │
                                                              Per-class threshold
                                                              (PR-curve search)
                                                                       │
                                                                 Final prediction
```

**Why TabNet as a third base model:**
TabNet (Arik & Pfister, 2021) uses sequential attention to select a sparse subset of
features at each decision step. This is particularly valuable for application-layer attack
classes where only 2–3 features (e.g. `uri_length` + `query_string_entropy`) are
discriminative while the remaining 15+ flow features are noise. Tree ensembles split on
all features simultaneously and can be distracted; TabNet's attention mechanism focuses
where the signal actually is.

**Why LightGBM replaces Logistic Regression as meta-learner:**
LR assumes the mapping from base model outputs to final label is linear. When RF and XGBoost
make correlated errors (as they do on rare minority classes), the meta-features lie on a
non-linear manifold and LR cannot model it. LightGBM makes no linearity assumption,
handles the correlated-error case, and trains in seconds on the small meta-feature matrix.

**Why per-class threshold calibration replaces a single global threshold:**
A single threshold of 0.98 (as used in V2) is a blunt instrument. For majority classes
(DoS, Benign), a high threshold produces acceptable precision. For minority classes
(SQLInjection, WebAttack), the model's confidence is inherently lower even when correct —
a per-class threshold found by maximising F1 on the validation PR curve allows each class
to operate at its natural confidence range.

**Expected improvement:** macro-F1 from ~0.53 → **0.70–0.80** range.

---

## 4. Host Pipeline V3

### 4.1 Datasets

| Dataset | Notes | Adds |
|---|---|---|
| **Splunk Attack Data** | Already available in `data/host/splunk_attack_data/` | Baseline MITRE ATT&CK labeled Sysmon events |
| **Mordor / OTRF Security-Datasets** | github.com/OTRF/Security-Datasets — per-technique Sysmon JSONLines | Sub-technique resolution (T1003.001 vs T1547.001) directly addresses CredDump/Persistence confusion |
| **BETH** | Real honeypot data with behavioral patterns | Improves generalisation beyond clean-room simulations |

**Rationale for each addition:**

- **Mordor (OTRF Security-Datasets):** Maintained by the MITRE ATT&CK community. Critically,
  events are labeled at the *sub-technique* level — e.g. `T1003.001` (LSASS Memory) versus
  `T1547.001` (Registry Run Keys). The V2 dataset only had technique-level labels, meaning
  both `CredentialDumping` and `Persistence` events shared overlapping feature distributions.
  Sub-technique labels provide the discriminative ground truth the model needs. Individual
  technique files are downloaded per-technique from the GitHub repository — no bulk download
  required.

- **BETH:** Real honeypot capture data (not a red-team simulation). Contains genuine attacker
  behaviour for credential access and lateral movement, which introduces natural variation
  the clean Splunk simulations lack. This reduces the model's tendency to overfit to
  simulation artefacts.

### 4.2 Feature Engineering

**Retained from V2:** The 29-element base feature vector (process hashes, command-line
pattern flags, parent process hashes, user SID, etc.).

**New features:**

| Feature group | Implementation | Why it helps |
|---|---|---|
| `GrantedAccess` bitmask decomposition | Decompose the 32-bit `GrantedAccess` field into 16 binary flag columns (one per permission bit) | Access masks `0x1010` and `0x1410` are near-deterministic indicators of LSASS dumping tools (Mimikatz, ProcDump). These patterns are invisible when `GrantedAccess` is treated as a single integer. |
| Full process ancestry chain | Hash the grandparent → parent → child process name triple as a categorical feature | Persistence mechanisms frequently appear under `svchost.exe → services.exe` chains; credential dumping frequently appears under `cmd.exe → lsass.exe` chains. Parent-only features miss this. |
| Sysmon EventID as explicit feature | One-hot encode `EventID` (1, 3, 7, 8, 10, 11, 13, etc.) | EventID 10 (ProcessAccess) targeting `lsass.exe` is near-deterministic for credential dumping. V2 did not surface this field explicitly. |
| Sliding window context (5–10 events) | For each event, flatten the previous N events' `EventID`, process name hash, and parent hash as additional columns | Credential dumping is a *sequence* (process spawn → LSASS access → file write → cleanup); persistence is a different sequence. Treating events independently loses this temporal signal entirely. No LSTM required — a fixed-width rolling window flattened into columns lets tree ensembles learn the temporal patterns. |

### 4.3 Architecture — Hierarchical Two-Stage Design

```
  All events
      │
      ▼
┌─────────────────────────┐
│    Stage 1: Binary      │     Trained on: full dataset (benign + all attack types)
│    Classifier           │     Goal: separate benign from malicious
│    (RF or XGBoost)      │     Tuned independently with its own threshold
└────────────┬────────────┘
             │  Malicious events only
             ▼
┌─────────────────────────────────────────────┐
│   Stage 2: Multi-class Stacked Ensemble     │   Trained on: malicious events only
│                                             │
│   Base 1: Random Forest                     │
│   Base 2: XGBoost          → meta-features  │
│                                             │
│   Meta-learner: LightGBM                    │
└────────────────────────┬────────────────────┘
                         │
                Platt Calibration
                         │
                Per-class threshold
                (PR-curve search)
                         │
                  Attack type label
```

**Why a two-stage design:**

The single-stage V2 model had to simultaneously distinguish benign from malicious *and*
distinguish between attack types. The benign class contained orders of magnitude more
samples and dominated the training objective. Stage 1 isolates the benign/malicious
decision, allowing Stage 2 to focus exclusively on inter-attack discrimination with a
balanced malicious-only training set. The CredentialDumping recall improvement is expected
to be substantial because Stage 2 never sees benign events — it only needs to distinguish
attack types from each other.

**Expected improvement:** macro-F1 from ~0.55 → **0.75+** range.

---

## 5. Dataset Download Instructions

### 5.1 Network Datasets

| Dataset | Download URL | Place files in |
|---|---|---|
| CIC-IDS-2017 | https://www.unb.ca/cic/datasets/ids-2017.html → `MachineLearningCSV.zip` | `data/network/cic2017/` |
| CSE-CIC-IDS-2018 | https://www.kaggle.com/datasets/solarmainframe/ids-intrusion-csv | `data/network/cic2018/` |
| UNSW-NB15 | https://research.unsw.edu.au/projects/unsw-nb15-dataset → CSV files | `data/network/unsw_nb15/` |
| CTU-13 | https://www.stratosphereips.org/datasets-ctu13 → per-scenario downloads | `data/network/ctu13/<scenario_N>/` |
| CICIoT2023 | https://www.unb.ca/cic/datasets/iotdataset-2023.html | `data/network/ciciot2023/` |

### 5.2 Host Datasets

| Dataset | Download URL | Place files in |
|---|---|---|
| Splunk Attack Data | Already present | `data/host/splunk_attack_data/` |
| Mordor / OTRF Security-Datasets | https://github.com/OTRF/Security-Datasets — download per-technique JSONLines files for: T1003 (Credential Dumping), T1055 (Process Injection), T1547 (Boot/Logon Autostart), T1059 (Command Scripting), T1021 (Remote Services) | `data/host/mordor/<technique_id>/` |
| BETH | https://www.kaggle.com/datasets/katehighnam/beth-dataset | `data/host/beth/` |

> **Note on Mordor downloads:** Do not bulk-download the entire repository. Download only
> the technique folders listed above. Each technique folder contains one or more `.json.gz`
> files (Sysmon events in JSONL format compressed with gzip). The `data_loader.py` for
> the host pipeline will handle decompression and schema normalisation.

---

## 6. Directory Layout

```
ml_v3/
├── README.md                              ← This file
├── requirements.txt                       ← Python dependencies for V3
│
├── data/
│   ├── network/
│   │   ├── cic2017/                       ← CIC-IDS-2017 CSVs (already available)
│   │   ├── cic2018/                       ← CSE-CIC-IDS-2018 CSVs (already available)
│   │   ├── unsw_nb15/                     ← UNSW-NB15 CSVs
│   │   ├── ctu13/                         ← CTU-13 per-scenario folders
│   │   └── ciciot2023/                    ← CICIoT2023 CSVs
│   └── host/
│       ├── splunk_attack_data/            ← Splunk Attack Data (already available)
│       ├── mordor/                        ← OTRF Security-Datasets JSONL files
│       └── beth/                          ← BETH dataset CSVs
│
├── network/                               ← Network pipeline (self-contained)
│   ├── 01_network_eda.ipynb
│   ├── 02_network_feature_eng.ipynb
│   ├── 03_network_training.ipynb
│   ├── 04_network_evaluation.ipynb
│   └── src/
│       ├── __init__.py
│       ├── data_loader.py
│       ├── feature_engineering.py
│       ├── balancing.py
│       ├── models.py
│       ├── calibration.py
│       ├── threshold.py
│       └── evaluation.py
│
├── host/                                  ← Host pipeline (self-contained)
│   ├── 01_host_eda.ipynb
│   ├── 02_host_feature_eng.ipynb
│   ├── 03_host_stage1_training.ipynb
│   ├── 04_host_stage2_training.ipynb
│   ├── 05_host_evaluation.ipynb
│   └── src/
│       ├── __init__.py
│       ├── data_loader.py
│       ├── feature_engineering.py
│       ├── balancing.py
│       ├── models.py
│       ├── calibration.py
│       ├── threshold.py
│       └── evaluation.py
│
├── models/
│   ├── network/                           ← Network model artefacts (gitignored)
│   └── host/
│       ├── stage1/                        ← Stage-1 binary model artefacts
│       └── stage2/                        ← Stage-2 multi-class model artefacts
│
└── outputs/
    ├── network/                           ← Network plots, confusion matrices, reports
    └── host/                              ← Host plots, confusion matrices, reports
```

---

## 7. Execution Order

### 7.1 Network Pipeline

Run notebooks in this order. Do not skip steps — each notebook saves Parquet files that
the next notebook loads.

| Step | Notebook | What it does | Output |
|---|---|---|---|
| 1 | `network/01_network_eda.ipynb` | Load all 5 datasets; inspect class distributions; identify missing values; plot feature correlation heatmaps per dataset | EDA plots in `outputs/network/` |
| 2 | `network/02_network_feature_eng.ipynb` | Unify schemas across 5 datasets; extract payload-derived features; run importance-based feature selection; train/val/test split; apply SMOTE-Tomek inside training fold | Parquet files in `data/network/` |
| 3 | `network/03_network_training.ipynb` | Train RF, XGBoost, TabNet base models; generate meta-features; train LightGBM meta-learner; apply Platt calibration | Model artefacts in `models/network/` |
| 4 | `network/04_network_evaluation.ipynb` | Per-class PR curves; threshold search; final classification report; confusion matrix; SHAP beeswarm | Evaluation outputs in `outputs/network/` |

### 7.2 Host Pipeline

| Step | Notebook | What it does | Output |
|---|---|---|---|
| 1 | `host/01_host_eda.ipynb` | Load all 3 host datasets; inspect class distributions; analyse CredentialDumping/Persistence feature overlap | EDA plots in `outputs/host/` |
| 2 | `host/02_host_feature_eng.ipynb` | GrantedAccess bitmask decomposition; ancestry chain encoding; sliding window context; EventID one-hot; unified Parquet files | Parquet files in `data/host/` |
| 3 | `host/03_host_stage1_training.ipynb` | Train Stage-1 binary classifier (benign vs malicious); Platt calibration; threshold search | Stage-1 artefacts in `models/host/stage1/` |
| 4 | `host/04_host_stage2_training.ipynb` | Filter to malicious-only events; train Stage-2 RF + XGBoost → LightGBM ensemble; Platt calibration; per-class threshold search | Stage-2 artefacts in `models/host/stage2/` |
| 5 | `host/05_host_evaluation.ipynb` | End-to-end two-stage evaluation; per-class metrics; CredentialDumping confusion analysis; SHAP plots | Evaluation outputs in `outputs/host/` |

---

## 8. Output Artefacts

### 8.1 Network Models (`models/network/`)

| File | Contents |
|---|---|
| `network_rf.joblib` | Trained Random Forest base model |
| `network_xgb.joblib` | Trained XGBoost base model |
| `network_tabnet.joblib` | Trained TabNet base model (or `.pt` weights file) |
| `network_meta.joblib` | Trained LightGBM meta-learner |
| `network_calibrator.joblib` | Platt calibrator fitted on meta-learner outputs |
| `network_thresholds.json` | Per-class decision thresholds from PR-curve search |
| `network_metadata.json` | Feature names, label encoder mapping, version, training date, final macro-F1 |

### 8.2 Host Models (`models/host/`)

| File | Contents |
|---|---|
| `stage1/host_stage1_model.joblib` | Trained Stage-1 binary classifier |
| `stage1/host_stage1_calibrator.joblib` | Platt calibrator for Stage-1 |
| `stage1/host_stage1_threshold.json` | Binary decision threshold |
| `stage2/host_rf.joblib` | Stage-2 Random Forest base model |
| `stage2/host_xgb.joblib` | Stage-2 XGBoost base model |
| `stage2/host_meta.joblib` | Stage-2 LightGBM meta-learner |
| `stage2/host_calibrator.joblib` | Platt calibrator for Stage-2 |
| `stage2/host_thresholds.json` | Per-class decision thresholds |
| `stage2/host_metadata.json` | Feature names, label encoder mapping, version, training date, final macro-F1 |

---

## 9. Integration Note

> ⚠️ **Required step after training (not in scope for this scaffold pass)**
>
> The detection engine's `src/ml_engine.py` currently loads model artefacts from
> `detection-engine/ml/models/`. Once V3 models are trained and validated, the model
> paths in `ml_engine.py` must be updated to point to:
>
> - `detection-engine/ml_v3/models/network/` for the network pipeline
> - `detection-engine/ml_v3/models/host/stage1/` and `stage2/` for the host pipeline
>
> The host pipeline loader will also require a two-stage inference path:
> 1. Run Stage-1 binary classifier; pass events predicted malicious to Stage-2.
> 2. Run Stage-2 multi-class classifier; return attack type label.
>
> This integration work is tracked separately and must not be started until both V3
> pipelines have been fully trained and evaluated.

---

## Reference

- Arik, S. Ö., & Pfister, T. (2021). TabNet: Attentive Interpretable Tabular Learning. *AAAI*.
- OTRF Security-Datasets: https://github.com/OTRF/Security-Datasets
- UNSW-NB15: Moustafa, N., & Slay, J. (2015). UNSW-NB15: a comprehensive data set for network intrusion detection systems. *MILCOM*.
- CTU-13: García, S., et al. (2014). An empirical comparison of botnet detection methods. *Computers & Security*.
- BETH: Highnam, K., et al. (2021). BETH Dataset: Real Cybersecurity Data for Anomaly Detection Research. *ICML*.
