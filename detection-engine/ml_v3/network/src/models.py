"""
network/src/models.py

Stacked ensemble for the network pipeline V3.

Architecture
------------
Base models   : RandomForest + XGBoost + TabNet (CUDA)
Meta-learner  : LightGBM
Training flow : 5-fold stratified OOF → retrain bases on full train → train meta

Public API
----------
NetworkRandomForest
NetworkXGBoost
NetworkTabNet          (requires pytorch-tabnet + CUDA; skipped gracefully if absent)
generate_meta_features (base_models, X_train, y_train, n_splits=5) → X_meta
NetworkMetaLearner
save_all_models        (rf, xgb, tabnet, meta, out_dir)
load_all_models        (out_dir) → dict
"""
from __future__ import annotations

import logging
import pathlib
from typing import Optional

import joblib
import numpy as np
import pandas as pd
from sklearn.ensemble import RandomForestClassifier
from sklearn.model_selection import StratifiedKFold

logger = logging.getLogger(__name__)

_ML_V3_ROOT  = pathlib.Path(__file__).resolve().parents[2]
_MODELS_DIR  = _ML_V3_ROOT / "models" / "network"

# ── Random Forest ─────────────────────────────────────────────────────────────

class NetworkRandomForest:
    """
    Thin sklearn wrapper around RandomForestClassifier with V3 hyperparameters.

    Hyperparameters (chosen based on V2 experience + standard practice):
      n_estimators   = 500   (enough trees for stable OOB error)
      max_depth      = None  (fully grown; Tomek cleaning handles noise)
      min_samples_leaf = 2   (prevents single-sample leaves on rare classes)
      class_weight   = 'balanced_subsample'
      n_jobs         = -1
    """

    def __init__(self, random_state: int = 42):
        self.model = RandomForestClassifier(
            n_estimators=500,
            max_depth=25,          # caps unbounded growth; log2(330K)≈18 so no accuracy loss
            min_samples_leaf=2,
            class_weight="balanced_subsample",
            n_jobs=-1,
            random_state=random_state,
        )
        self.classes_: Optional[np.ndarray] = None

    def fit(self, X, y):
        logger.info("NetworkRandomForest: fitting on %d samples, %d features", *np.array(X).shape)
        self.model.fit(X, y)
        self.classes_ = self.model.classes_
        return self

    def predict_proba(self, X) -> np.ndarray:
        return self.model.predict_proba(X)

    def predict(self, X) -> np.ndarray:
        return self.model.predict(X)


# ── XGBoost ───────────────────────────────────────────────────────────────────

class NetworkXGBoost:
    """
    Wraps XGBClassifier with V3 hyperparameters.

    Uses GPU (tree_method='hist', device='cuda') since RTX 4070 is available.
    Early stopping is applied using the validation set passed to fit().

    Hyperparameters:
      n_estimators     = 1000  (with early stopping, effective count will be lower)
      learning_rate    = 0.05
      max_depth        = 6
      subsample        = 0.8
      colsample_bytree = 0.8
      early_stopping   = 50 rounds
    """

    def __init__(self, n_classes: int = 2, random_state: int = 42):
        try:
            from xgboost import XGBClassifier
            self.model = XGBClassifier(
                n_estimators=1000,
                learning_rate=0.05,
                max_depth=6,
                subsample=0.8,
                colsample_bytree=0.8,
                objective="multi:softprob",
                num_class=n_classes,
                eval_metric="mlogloss",
                early_stopping_rounds=50,
                tree_method="hist",
                device="cuda",
                random_state=random_state,
                verbosity=1,
            )
        except ImportError:
            raise ImportError("xgboost not installed. Run: pip install xgboost")
        self.classes_: Optional[np.ndarray] = None

    def fit(self, X, y, X_val=None, y_val=None):
        eval_set = [(X_val, y_val)] if X_val is not None else None
        logger.info("NetworkXGBoost: fitting on %d samples", len(y))
        self.model.fit(X, y, eval_set=eval_set, verbose=100)
        self.classes_ = np.unique(y)
        return self

    def predict_proba(self, X) -> np.ndarray:
        return self.model.predict_proba(X)

    def predict(self, X) -> np.ndarray:
        return self.model.predict(X)


# ── TabNet ────────────────────────────────────────────────────────────────────

class NetworkTabNet:
    """
    Wraps pytorch_tabnet.TabNetClassifier for V3.

    GPU training (CUDA) is used by default given RTX 4070 availability.
    If pytorch-tabnet or torch is not installed, ImportError is raised
    with a clear installation message.

    Hyperparameters (based on TabNet paper recommendations for tabular data):
      n_d = n_a = 64   (width of decision/attention embeddings)
      n_steps     = 5  (sequential attention steps)
      gamma       = 1.5
      momentum    = 0.02
      mask_type   = 'sparsemax'
    """

    def __init__(self, n_classes: int = 2, random_state: int = 42):
        try:
            from pytorch_tabnet.tab_model import TabNetClassifier
        except ImportError:
            raise ImportError(
                "pytorch-tabnet not installed. Run: pip install pytorch-tabnet\n"
                "Requires PyTorch: pip install torch torchvision --index-url "
                "https://download.pytorch.org/whl/cu121"
            )
        import torch
        device = "cuda" if torch.cuda.is_available() else "cpu"
        logger.info("NetworkTabNet: using device '%s'", device)

        self.model = TabNetClassifier(
            n_d=64,
            n_a=64,
            n_steps=5,
            gamma=1.5,
            momentum=0.02,
            mask_type="sparsemax",
            device_name=device,
            seed=random_state,
            verbose=10,
        )
        self.classes_: Optional[np.ndarray] = None

    def fit(self, X, y, X_val=None, y_val=None, max_epochs: int = 100, patience: int = 20):
        X_arr = X.values if isinstance(X, pd.DataFrame) else np.array(X, dtype=np.float32)
        y_arr = y.values if isinstance(y, pd.Series)    else np.array(y)
        eval_set = [(X_val.values if isinstance(X_val, pd.DataFrame) else X_val,
                     y_val.values if isinstance(y_val, pd.Series) else y_val)] \
                    if X_val is not None else None

        logger.info("NetworkTabNet: fitting on %d samples", len(y_arr))
        self.model.fit(
            X_arr, y_arr,
            eval_set=eval_set,
            max_epochs=max_epochs,
            patience=patience,
            batch_size=4096,
            virtual_batch_size=512,
        )
        self.classes_ = np.unique(y_arr)
        return self

    def predict_proba(self, X) -> np.ndarray:
        X_arr = X.values if isinstance(X, pd.DataFrame) else np.array(X, dtype=np.float32)
        return self.model.predict_proba(X_arr)

    def predict(self, X) -> np.ndarray:
        proba = self.predict_proba(X)
        return self.classes_[np.argmax(proba, axis=1)]

    def get_attention_masks(self, X) -> np.ndarray:
        """Returns TabNet attention masks for feature importance visualisation."""
        X_arr = X.values if isinstance(X, pd.DataFrame) else np.array(X, dtype=np.float32)
        _, masks = self.model.explain(X_arr)
        return masks


# ── OOF meta-feature generation ───────────────────────────────────────────────

def generate_meta_features(
    base_models: list,
    X_train: pd.DataFrame | np.ndarray,
    y_train: pd.Series | np.ndarray,
    n_splits: int = 5,
    random_state: int = 42,
    X_val: Optional[pd.DataFrame] = None,
    y_val: Optional[pd.Series] = None,
) -> tuple[np.ndarray, Optional[np.ndarray]]:
    """
    Generate out-of-fold probability predictions from base models.

    The meta-feature matrix has shape:
      (n_train, n_classes * n_models)
    where each model contributes one probability vector per sample.

    Parameters
    ----------
    base_models   : list of unfitted model instances (NetworkRandomForest, etc.)
    X_train       : training features (already balanced)
    y_train       : training labels (integer-encoded)
    n_splits      : number of stratified folds
    random_state  : seed
    X_val         : optional validation set — returns test-time meta-features too
    y_val         : optional, required if X_val is provided

    Returns
    -------
    X_meta_train  : np.ndarray (n_train, n_classes * n_models)
    X_meta_val    : np.ndarray or None (n_val, n_classes * n_models)
    """
    X_arr = X_train.values if isinstance(X_train, pd.DataFrame) else np.array(X_train)
    y_arr = y_train.values if isinstance(y_train, pd.Series)    else np.array(y_train)
    n_classes = len(np.unique(y_arr))
    n_models  = len(base_models)

    X_meta_train = np.zeros((len(y_arr), n_classes * n_models), dtype=np.float32)
    X_meta_val   = np.zeros(
        (len(X_val), n_classes * n_models), dtype=np.float32
    ) if X_val is not None else None

    skf = StratifiedKFold(n_splits=n_splits, shuffle=True, random_state=random_state)

    for fold_i, (train_idx, val_idx) in enumerate(skf.split(X_arr, y_arr)):
        logger.info("OOF fold %d/%d", fold_i + 1, n_splits)
        X_fold_train = X_arr[train_idx]
        y_fold_train = y_arr[train_idx]
        X_fold_val   = X_arr[val_idx]
        y_fold_val   = y_arr[val_idx]

        for m_i, model_template in enumerate(base_models):
            # Create a fresh instance of the same type for each fold
            import copy
            model = copy.deepcopy(model_template)

            if isinstance(model, NetworkXGBoost):
                model.fit(X_fold_train, y_fold_train,
                          X_val=X_fold_val, y_val=y_fold_val)
            elif isinstance(model, NetworkTabNet):
                model.fit(X_fold_train, y_fold_train,
                          X_val=X_fold_val, y_val=y_fold_val)
            else:
                model.fit(X_fold_train, y_fold_train)

            proba = model.predict_proba(X_fold_val)
            start = m_i * n_classes
            X_meta_train[val_idx, start:start + n_classes] = proba

    # Accumulate val-set predictions across all folds (average)
    if X_val is not None:
        X_val_arr = X_val.values if isinstance(X_val, pd.DataFrame) else np.array(X_val)
        for m_i, model_template in enumerate(base_models):
            import copy
            model = copy.deepcopy(model_template)
            if isinstance(model, NetworkXGBoost):
                model.fit(X_arr, y_arr, X_val=X_val_arr,
                          y_val=y_val.values if isinstance(y_val, pd.Series) else y_val)
            elif isinstance(model, NetworkTabNet):
                model.fit(X_arr, y_arr)
            else:
                model.fit(X_arr, y_arr)
            proba = model.predict_proba(X_val_arr)
            start = m_i * n_classes
            X_meta_val[:, start:start + n_classes] = proba

    logger.info("Meta-feature matrix shape: %s", X_meta_train.shape)
    return X_meta_train, X_meta_val


# ── LightGBM meta-learner ─────────────────────────────────────────────────────

class NetworkMetaLearner:
    """
    LightGBM meta-learner trained on OOF probability predictions.

    Replaces Logistic Regression from V2 because LR assumes linear
    separability of base model outputs — invalid when base models have
    correlated error profiles on minority classes.

    Hyperparameters:
      n_estimators     = 300
      learning_rate    = 0.05
      num_leaves       = 31
      colsample_bytree = 0.8
      device_type      = 'gpu'  (RTX 4070 available)
    """

    def __init__(self, random_state: int = 42):
        try:
            from lightgbm import LGBMClassifier
        except ImportError:
            raise ImportError("lightgbm not installed. Run: pip install lightgbm")

        # Standard pip LightGBM on Windows does not include GPU support.
        # Try GPU first; fall back to CPU silently (meta-feature matrix is
        # small so CPU is fast enough).
        device = "cpu"
        try:
            import lightgbm as lgb
            test = LGBMClassifier(device_type="gpu", n_estimators=1, verbose=-1)
            import numpy as _np
            _x = _np.zeros((10, 2)); _y = _np.array([0]*5 + [1]*5)
            test.fit(_x, _y)
            device = "gpu"
            logger.info("NetworkMetaLearner: using LightGBM GPU")
        except Exception:
            logger.info("NetworkMetaLearner: GPU not available, using CPU")

        self.model = LGBMClassifier(
            n_estimators=300,
            learning_rate=0.05,
            num_leaves=31,
            colsample_bytree=0.8,
            subsample=0.9,
            class_weight="balanced",
            device_type=device,
            random_state=random_state,
            n_jobs=-1,
            verbose=-1,
        )
        self.classes_: Optional[np.ndarray] = None

    def fit(self, X_meta: np.ndarray, y: np.ndarray):
        logger.info("NetworkMetaLearner: fitting on meta-features shape %s", X_meta.shape)
        self.model.fit(X_meta, y)
        self.classes_ = self.model.classes_
        return self

    def predict_proba(self, X_meta: np.ndarray) -> np.ndarray:
        return self.model.predict_proba(X_meta)

    def predict(self, X_meta: np.ndarray) -> np.ndarray:
        return self.model.predict(X_meta)


# ── Serialisation ─────────────────────────────────────────────────────────────

def save_all_models(
    rf: NetworkRandomForest,
    xgb: NetworkXGBoost,
    meta: NetworkMetaLearner,
    out_dir: pathlib.Path = _MODELS_DIR,
    tabnet: Optional[NetworkTabNet] = None,
) -> None:
    """Save all model artefacts to out_dir."""
    out_dir = pathlib.Path(out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)

    joblib.dump(rf.model,   out_dir / "network_rf.joblib")
    joblib.dump(xgb.model,  out_dir / "network_xgb.joblib")
    joblib.dump(meta.model, out_dir / "network_meta.joblib")

    if tabnet is not None:
        # pytorch-tabnet saves via its own save_model method
        tabnet.model.save_model(str(out_dir / "network_tabnet"))
        logger.info("TabNet saved to network_tabnet.zip")

    logger.info("All models saved to %s", out_dir)


def load_all_models(
    out_dir: pathlib.Path = _MODELS_DIR,
    n_classes: int = 11,
) -> dict:
    """
    Load all serialised models. Returns dict with keys:
      'rf', 'xgb', 'meta', 'tabnet' (None if not found)
    """
    out_dir = pathlib.Path(out_dir)

    rf_model   = joblib.load(out_dir / "network_rf.joblib")
    xgb_model  = joblib.load(out_dir / "network_xgb.joblib")
    meta_model = joblib.load(out_dir / "network_meta.joblib")

    tabnet_obj = None
    tabnet_path = out_dir / "network_tabnet.zip"
    if tabnet_path.exists():
        try:
            tn = NetworkTabNet(n_classes=n_classes)
            tn.model.load_model(str(tabnet_path))   # pass full .zip path
            tabnet_obj = tn
        except Exception as e:
            logger.warning("Could not load TabNet: %s", e)

    logger.info(
        "Loaded models from %s | TabNet: %s",
        out_dir,
        "yes" if tabnet_obj else "no",
    )
    return {"rf": rf_model, "xgb": xgb_model, "meta": meta_model, "tabnet": tabnet_obj}
