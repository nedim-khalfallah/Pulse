# VetraGuard — ML Training Pipeline

Two-notebook workflow for training the host and network intrusion detection models.

## Directory Layout

```
ml/
├── 01_data_cleaning_feature_engineering.ipynb   ← Run first
├── 02_model_training.ipynb                      ← Run second
├── data/
│   ├── network/          ← Place CIC-IDS-2017 and CSE-CIC-IDS-2018 CSVs here
│   └── host/             ← Place DARPA OpTC eCAR JSON files + ground truth PDF here
├── models/               ← Serialised .joblib models written here (gitignored)
├── outputs/              ← Plots, reports, confusion matrices written here
└── requirements.txt
```

## Dataset Setup

### Network pipeline
| Dataset | Download | Place in |
|---|---|---|
| CIC-IDS-2017 | https://www.unb.ca/cic/datasets/ids-2017.html — download `MachineLearningCSV.zip` | `data/network/cic2017/` |
| CSE-CIC-IDS-2018 | https://www.kaggle.com/datasets/solarmainframe/ids-intrusion-csv | `data/network/cic2018/` |

### Host pipeline
| Dataset | Download | Place in |
|---|---|---|
| DARPA OpTC (3-day eval) | https://github.com/FiveDirections/OpTC-data or https://entrepot.recherche.data.gouv.fr | `data/host/ecar/` |
| OpTC Ground Truth PDF | Same repository (`OpTCRedTeamGroundTruth.pdf`) | `data/host/` |

## Installation

```bash
pip install -r requirements.txt
```

## Execution Order

1. **`01_data_cleaning_feature_engineering.ipynb`**
   - Loads raw CSVs / JSON
   - Cleans data (NaN, inf, duplicate headers)
   - Engineers features for both pipelines
   - Applies SMOTE-Tomek balancing
   - Saves processed Parquet files to `data/`

2. **`02_model_training.ipynb`**
   - Loads processed Parquet files
   - Trains network ensemble (RF + XGBoost → LR)
   - Trains host ensemble (RF + XGBoost → LR)
   - Applies Platt calibration
   - Evaluates on held-out test sets (F1, ROC-AUC, confusion matrix)
   - Generates SHAP explanations
   - Serialises models to `models/`

## Output Models

```
models/
├── network_rf.joblib
├── network_xgb.joblib
├── network_meta.joblib          ← Logistic Regression meta-learner
├── network_calibrator.joblib    ← Platt scaler
├── network_metadata.json        ← feature names, threshold, version, F1
├── host_rf.joblib
├── host_xgb.joblib
├── host_meta.joblib
├── host_calibrator.joblib
└── host_metadata.json
```

These files are loaded by `src/ml_engine.py` at detection engine startup.
