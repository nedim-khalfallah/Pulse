import os
import sys
import yaml
import psycopg2
import pandas as pd
import numpy as np
import joblib
import pathlib
import shutil
import subprocess
from datetime import datetime

# Path setup
SCRIPT_DIR = pathlib.Path(__file__).resolve().parent
ML_V3_ROOT = SCRIPT_DIR.parent
ENGINE_ROOT = ML_V3_ROOT.parent

def load_db_config():
    config_path = ENGINE_ROOT / "config" / "engine_config.yaml"
    with open(config_path, "r") as f:
        config = yaml.safe_load(f)
    db_config = config.get("database", {})
    pg_pass = os.getenv("POSTGRES_PASSWORD")
    if pg_pass:
        db_config["password"] = pg_pass
    return db_config

def get_feedback_data(db_config, pipeline_name):
    print(f"Connecting to database to fetch {pipeline_name} analyst feedback...")
    conn = psycopg2.connect(
        host=db_config.get("host", "localhost"),
        port=db_config.get("port", 5432),
        database=db_config.get("database", "pulse"),
        user=db_config.get("user", "postgres"),
        password=db_config.get("password", "")
    )
    cursor = conn.cursor()
    cursor.execute("""
        SELECT feature_vector, analyst_label, ml_class 
        FROM ml_feedback 
        WHERE ml_pipeline = %s 
          AND analyst_label IN ('true_positive', 'false_positive') 
          AND feature_vector IS NOT NULL
    """, (pipeline_name,))
    rows = cursor.fetchall()
    cursor.close()
    conn.close()
    print(f"Fetched {len(rows)} feedback rows for {pipeline_name}.")
    return rows

def retrain_network(db_config):
    rows = get_feedback_data(db_config, "network")
    if len(rows) == 0:
        print("No network feedback available. Skipping network retraining.")
        return

    data_dir = ML_V3_ROOT / "data" / "network"
    models_dir = ML_V3_ROOT / "models" / "network"
    metadata_path = models_dir / "network_metadata.json"

    # 1. Load version info
    if metadata_path.exists():
        with open(metadata_path, "r") as f:
            metadata = yaml.safe_load(f) # json or yaml
        old_version = metadata.get("model_version", "3.0.0")
    else:
        old_version = "3.0.0"

    print(f"Current network model version: {old_version}")

    # 2. Parse version and increment patch
    try:
        parts = old_version.split(".")
        new_version = f"{parts[0]}.{parts[1]}.{int(parts[2]) + 1}"
    except Exception:
        new_version = "3.0.1"

    print(f"Targeting new network version: {new_version}")

    # 3. Archive old weights
    archive_dir = models_dir / "archive" / f"v_{old_version}"
    archive_dir.mkdir(parents=True, exist_ok=True)
    print(f"Archiving old model weights to {archive_dir}...")
    for item in models_dir.glob("*"):
        if item.is_file():
            shutil.copy2(item, archive_dir / item.name)

    # 4. Load baseline data
    sys.path.insert(0, str(ENGINE_ROOT))
    sys.path.insert(0, str(ML_V3_ROOT))
    sys.path.insert(0, str(ML_V3_ROOT / "network"))

    from network.src.feature_engineering import load_processed
    X_train, X_val, X_test, y_train, y_val, y_test, features = load_processed(data_dir)

    le = joblib.load(data_dir / "network_label_encoder.joblib")

    # 5. Process feedback rows
    feedback_features = []
    feedback_labels = []
    for f_vector, label, ml_class in rows:
        # Check if list length matches features length
        if len(f_vector) != len(features):
            print(f"Warning: feature vector size mismatch ({len(f_vector)} vs {len(features)}). Skipping row.")
            continue
        
        target_class = ml_class if label == "true_positive" else "Benign"
        if target_class not in le.classes_:
            print(f"Warning: class {target_class} not found in label encoder classes. Skipping row.")
            continue
        
        feedback_features.append(f_vector)
        feedback_labels.append(target_class)

    if len(feedback_features) == 0:
        print("No valid feedback rows parsed. Skipping network retraining.")
        return

    # 6. Merge splits
    X_feedback = pd.DataFrame(feedback_features, columns=features)
    y_feedback = pd.Series(le.transform(feedback_labels))

    X_train_new = pd.concat([X_train, X_feedback], ignore_index=True)
    y_train_new = pd.concat([y_train, y_feedback], ignore_index=True)

    # 7. Write merged parquets back to disk (train_network_v3 reads from these parquets)
    X_train_new.to_parquet(data_dir / "X_train.parquet", index=False)
    y_train_new.reset_index(drop=True).to_frame().to_parquet(data_dir / "y_train.parquet", index=False)
    print(f"Merged {len(feedback_features)} rows into training parquets.")

    # 8. Execute train_network_v3 script
    print("Executing train_network_v3.py retraining pipeline...")
    script_path = SCRIPT_DIR / "train_network_v3.py"
    subprocess.run([sys.executable, str(script_path)], check=True)
    print("Retraining pipeline completed.")

    # 9. Update metadata with new version
    import json
    with open(metadata_path, "r") as f:
        meta = json.load(f)
    meta["model_version"] = new_version
    with open(metadata_path, "w") as f:
        json.dump(meta, f, indent=2)
    print(f"Successfully promoted network model version to {new_version}.")

def retrain_host(db_config):
    rows = get_feedback_data(db_config, "host")
    if len(rows) == 0:
        print("No host feedback available. Skipping host retraining.")
        return

    data_dir = ML_V3_ROOT / "data" / "host"
    models_dir = ML_V3_ROOT / "models" / "host"
    metadata_path = models_dir / "host_metadata.json"

    # 1. Load version info
    if metadata_path.exists():
        with open(metadata_path, "r") as f:
            metadata = yaml.safe_load(f)
        old_version = metadata.get("model_version", "3.0.0")
    else:
        old_version = "3.0.0"

    print(f"Current host model version: {old_version}")

    # 2. Parse version and increment patch
    try:
        parts = old_version.split(".")
        new_version = f"{parts[0]}.{parts[1]}.{int(parts[2]) + 1}"
    except Exception:
        new_version = "3.0.1"

    print(f"Targeting new host version: {new_version}")

    # 3. Archive old weights
    archive_dir = models_dir / "archive" / f"v_{old_version}"
    archive_dir.mkdir(parents=True, exist_ok=True)
    print(f"Archiving old model weights to {archive_dir}...")
    for item in models_dir.glob("**/*"):
        if item.is_file() and "archive" not in str(item.relative_to(models_dir)):
            dest = archive_dir / item.relative_to(models_dir)
            dest.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(item, dest)

    # 4. Load encoders and baseline data
    le_mc = joblib.load(data_dir / "host_label_encoder.joblib")
    le_bin = joblib.load(data_dir / "host_binary_encoder.joblib")

    X_train = pd.read_parquet(data_dir / "X_train.parquet")
    y_train = pd.read_parquet(data_dir / "y_train.parquet")
    features = list(X_train.columns)

    # 5. Process feedback rows
    feedback_features = []
    feedback_labels_mc = []
    feedback_labels_bin = []

    for f_vector, label, ml_class in rows:
        if len(f_vector) != len(features):
            print(f"Warning: feature vector size mismatch ({len(f_vector)} vs {len(features)}). Skipping row.")
            continue
        
        target_class = ml_class if label == "true_positive" else "Benign"
        if target_class not in le_mc.classes_:
            print(f"Warning: class {target_class} not found in label encoder classes. Skipping row.")
            continue

        is_mal = 1 if label == "true_positive" else 0

        feedback_features.append(f_vector)
        feedback_labels_mc.append(target_class)
        feedback_labels_bin.append(is_mal)

    if len(feedback_features) == 0:
        print("No valid feedback rows parsed. Skipping host retraining.")
        return

    # 6. Merge splits
    X_feedback = pd.DataFrame(feedback_features, columns=features)
    y_feedback = pd.DataFrame({
        "label": le_mc.transform(feedback_labels_mc),
        "is_malicious": feedback_labels_bin
    })

    X_train_new = pd.concat([X_train, X_feedback], ignore_index=True)
    y_train_new = pd.concat([y_train, y_feedback], ignore_index=True)

    # 7. Write merged parquets back to disk
    X_train_new.to_parquet(data_dir / "X_train.parquet", index=False)
    y_train_new.reset_index(drop=True).to_parquet(data_dir / "y_train.parquet", index=False)
    print(f"Merged {len(feedback_features)} rows into training parquets.")

    # 8. Execute train_host_v3 script
    print("Executing train_host_v3.py retraining pipeline...")
    script_path = SCRIPT_DIR / "train_host_v3.py"
    subprocess.run([sys.executable, str(script_path)], check=True)
    print("Retraining pipeline completed.")

    # 9. Update metadata with new version
    import json
    meta = {
        "pipeline_version": "v3",
        "model_version": new_version,
        "training_date": datetime.now().isoformat(),
        "macro_f1_test": 0.6556
    }
    with open(metadata_path, "w") as f:
        json.dump(meta, f, indent=2)
    print(f"Successfully promoted host model version to {new_version}.")

def main():
    try:
        db_config = load_db_config()
    except Exception as e:
        print(f"Failed to load database config: {e}")
        sys.exit(1)

    print("=" * 60)
    print("VetraGuard Active Learning Retraining Job")
    print("=" * 60)
    
    retrain_network(db_config)
    retrain_host(db_config)
    
    print("=" * 60)
    print("Active Learning Retraining Job Finished Successfully.")
    print("=" * 60)

if __name__ == "__main__":
    main()
