"""
host/src/models.py

Two-stage host IDS ensemble:
  Stage 1 — XGBoost binary classifier (Benign vs Malicious)
  Stage 2 — HostStage2Direct: single XGBoost multi-class classifier
             (replaces the old RF + XGBoost + LightGBM stacking)

Fix 7: Removing the stacked meta-learner eliminates the feature-name
       mismatch warnings and reduces training time by ~4x while yielding
       equal or better accuracy on the enriched feature set.
"""
from __future__ import annotations

import logging
import pathlib
from typing import Optional

import joblib
import numpy as np
import pandas as pd

logger = logging.getLogger(__name__)

_ML_V3_ROOT = pathlib.Path(__file__).resolve().parents[2]
_MODELS_DIR = _ML_V3_ROOT / "models" / "host"

_XGB_DEVICE = "cpu"
try:
    import xgboost as xgb
    d = xgb.DMatrix([[1.0]], label=[1])
    xgb.train({"device": "cuda"}, d, num_boost_round=1)
    _XGB_DEVICE = "cuda"
except Exception:
    _XGB_DEVICE = "cpu"
logger.info(f"XGBoost device configured: {_XGB_DEVICE}")


# ── Stage 1: Binary classifier ────────────────────────────────────────────────

class HostStage1Model:
    """XGBoost binary classifier: Benign (0) vs Malicious (1)."""

    def __init__(self, random_state: int = 42):
        try:
            from xgboost import XGBClassifier
        except ImportError:
            raise ImportError("xgboost not installed.")
        self.model = XGBClassifier(
            n_estimators=500,
            learning_rate=0.05,
            max_depth=8,
            subsample=0.8,
            colsample_bytree=0.8,
            eval_metric="logloss",
            early_stopping_rounds=30,
            use_label_encoder=False,
            device=_XGB_DEVICE,
            random_state=random_state,
            n_jobs=-1,
        )
        self.threshold: float = 0.5
        self.classes_: Optional[np.ndarray] = None

    def fit(self, X_train, y_train, X_val=None, y_val=None):
        eval_set = [(X_val, y_val)] if X_val is not None else None
        self.model.fit(X_train, y_train, eval_set=eval_set, verbose=False)
        self.classes_ = np.array([0, 1])
        return self

    def predict_proba(self, X) -> np.ndarray:
        p = self.model.predict_proba(X)[:, 1]
        return np.stack([1 - p, p], axis=1)

    def predict(self, X, threshold: Optional[float] = None) -> np.ndarray:
        thr = threshold if threshold is not None else self.threshold
        return (self.predict_proba(X)[:, 1] >= thr).astype(int)


# ── Stage 2: Direct XGBoost classifier (Fix 7) ───────────────────────────────

class HostStage2Direct:
    """
    Single XGBoost multi-class classifier for Stage-2.

    Replaces the RF + XGBoost + LightGBM stacked meta-learner.
    Benefits:
    - No feature-name mismatch (all numpy, no pandas)
    - No OOF cross-validation step (~4x faster training)
    - Consistent feature space at train and inference time
    - More estimators (1000 vs 500) compensate for lost ensemble diversity
    """

    def __init__(self, random_state: int = 42):
        try:
            from xgboost import XGBClassifier
        except ImportError:
            raise ImportError("xgboost not installed.")
        self.model = XGBClassifier(
            n_estimators=1000,
            learning_rate=0.03,
            max_depth=8,
            min_child_weight=3,
            subsample=0.8,
            colsample_bytree=0.8,
            reg_alpha=0.1,
            reg_lambda=1.0,
            eval_metric="mlogloss",
            early_stopping_rounds=50,
            use_label_encoder=False,
            device=_XGB_DEVICE,
            random_state=random_state,
            n_jobs=-1,
        )
        self.classes_: Optional[np.ndarray] = None

    def fit(self, X_train, y_train, X_val=None, y_val=None):
        X_arr = X_train.values if isinstance(X_train, pd.DataFrame) else X_train
        X_v   = X_val.values   if isinstance(X_val,   pd.DataFrame) else X_val
        eval_set = [(X_v, y_val)] if X_val is not None else None
        self.model.fit(X_arr, y_train, eval_set=eval_set, verbose=100)
        self.classes_ = self.model.classes_
        return self

    def predict_proba(self, X) -> np.ndarray:
        X_arr = X.values if isinstance(X, pd.DataFrame) else X
        return self.model.predict_proba(X_arr)


# ── Legacy classes (kept for backward compatibility) ─────────────────────────

class HostStage2RandomForest:
    """Kept for backward compatibility. Use HostStage2Direct instead."""
    def __init__(self, random_state: int = 42):
        from sklearn.ensemble import RandomForestClassifier
        self.model = RandomForestClassifier(
            n_estimators=400, max_depth=20, min_samples_leaf=2,
            class_weight="balanced_subsample", n_jobs=-1, random_state=random_state,
        )
        self.classes_: Optional[np.ndarray] = None

    def fit(self, X, y):
        self.model.fit(X, y)
        self.classes_ = self.model.classes_
        return self

    def predict_proba(self, X) -> np.ndarray:
        return self.model.predict_proba(X)


class HostStage2XGBoost:
    """Kept for backward compatibility. Use HostStage2Direct instead."""
    def __init__(self, random_state: int = 42):
        from xgboost import XGBClassifier
        self.model = XGBClassifier(
            n_estimators=500, learning_rate=0.05, max_depth=7,
            subsample=0.8, colsample_bytree=0.8,
            eval_metric="mlogloss", early_stopping_rounds=30,
            use_label_encoder=False, device=_XGB_DEVICE,
            random_state=random_state, n_jobs=-1,
        )
        self.classes_: Optional[np.ndarray] = None

    def fit(self, X_train, y_train, X_val=None, y_val=None):
        eval_set = [(X_val, y_val)] if X_val is not None else None
        self.model.fit(X_train, y_train, eval_set=eval_set, verbose=False)
        self.classes_ = self.model.classes_
        return self

    def predict_proba(self, X) -> np.ndarray:
        return self.model.predict_proba(X)


class HostStage2MetaLearner:
    """Kept for backward compatibility. Use HostStage2Direct instead."""
    def __init__(self, random_state: int = 42):
        from lightgbm import LGBMClassifier
        self.model = LGBMClassifier(
            n_estimators=300, learning_rate=0.05, num_leaves=31,
            colsample_bytree=0.8, subsample=0.9, class_weight="balanced",
            random_state=random_state, n_jobs=-1, verbose=-1,
        )
        self.classes_: Optional[np.ndarray] = None

    def fit(self, X_meta, y):
        self.model.fit(X_meta, y)
        self.classes_ = self.model.classes_
        return self

    def predict_proba(self, X_meta) -> np.ndarray:
        return self.model.predict_proba(X_meta)


# ── Two-stage inference ───────────────────────────────────────────────────────

def run_two_stage_inference(
    stage1_model: HostStage1Model,
    X: pd.DataFrame,
    stage1_threshold:   float = 0.5,
    stage2_thresholds:  Optional[dict] = None,
    class_names:        Optional[list[str]] = None,
    stage2_class_names: Optional[list[str]] = None,
    benign_class_idx:   int = 0,
    # Direct Stage-2 model (preferred)
    stage2_direct: Optional[HostStage2Direct] = None,
    # Legacy stacked ensemble (kept for backward compatibility)
    stage2_rf:    Optional[HostStage2RandomForest]  = None,
    stage2_xgb:   Optional[HostStage2XGBoost]       = None,
    stage2_meta:  Optional[HostStage2MetaLearner]   = None,
) -> np.ndarray:
    """
    Full two-stage inference.

    Preferred usage (Fix 7):
        run_two_stage_inference(stage1, X, ..., stage2_direct=model)

    Legacy usage (stacked ensemble):
        run_two_stage_inference(stage1, X, ..., stage2_rf=rf,
                                stage2_xgb=xgb, stage2_meta=meta)

    Stage-2 predictions are in the 0-based stage2_class_names space and are
    remapped back to the full class_names index space before returning.
    """
    n = len(X)
    y_pred = np.full(n, benign_class_idx, dtype=int)

    s1_proba = stage1_model.predict_proba(X)[:, 1]
    mal_mask = s1_proba >= stage1_threshold

    if mal_mask.sum() == 0:
        return y_pred

    X_mal = X[mal_mask]

    # --- Stage-2 probability estimation ---
    if stage2_direct is not None:
        s2_proba = stage2_direct.predict_proba(X_mal)
    elif stage2_rf is not None and stage2_xgb is not None and stage2_meta is not None:
        rf_p   = stage2_rf.predict_proba(X_mal)
        xgb_p  = stage2_xgb.predict_proba(X_mal)
        X_meta = np.concatenate([rf_p, xgb_p], axis=1)
        s2_proba = stage2_meta.predict_proba(X_meta)
    else:
        raise ValueError("Provide either stage2_direct or all of stage2_rf/xgb/meta.")

    # Threshold with stage2_class_names (not full class_names)
    s2_names = stage2_class_names if stage2_class_names is not None else class_names
    if stage2_thresholds and s2_names:
        from .threshold import apply_thresholds
        s2_pred = apply_thresholds(s2_proba, stage2_thresholds, s2_names)
    else:
        s2_pred = s2_proba.argmax(axis=1)

    # Remap Stage-2 indices → full label space
    if class_names and stage2_class_names:
        full_idx = np.array(
            [class_names.index(stage2_class_names[int(p)]) for p in s2_pred],
            dtype=int,
        )
        y_pred[mal_mask] = full_idx
    else:
        y_pred[mal_mask] = s2_pred

    return y_pred


# ── Serialisation ─────────────────────────────────────────────────────────────

def save_stage2_direct(
    model: HostStage2Direct,
    out_dir: pathlib.Path = _MODELS_DIR,
) -> None:
    out = pathlib.Path(out_dir) / "stage2"
    out.mkdir(parents=True, exist_ok=True)
    joblib.dump(model, out / "host_stage2_direct.joblib")
    logger.info("Saved Stage-2 direct model → %s", out / "host_stage2_direct.joblib")


def save_all_models(
    stage1: HostStage1Model,
    out_dir: pathlib.Path = _MODELS_DIR,
    stage2_direct: Optional[HostStage2Direct] = None,
    # Legacy
    stage2_rf: Optional[HostStage2RandomForest] = None,
    stage2_xgb: Optional[HostStage2XGBoost] = None,
    stage2_meta: Optional[HostStage2MetaLearner] = None,
) -> None:
    out_dir = pathlib.Path(out_dir)
    (out_dir / "stage1").mkdir(parents=True, exist_ok=True)
    (out_dir / "stage2").mkdir(parents=True, exist_ok=True)
    joblib.dump(stage1, out_dir / "stage1" / "host_stage1.joblib")
    if stage2_direct is not None:
        joblib.dump(stage2_direct, out_dir / "stage2" / "host_stage2_direct.joblib")
    if stage2_rf is not None:
        joblib.dump(stage2_rf,   out_dir / "stage2" / "host_stage2_rf.joblib")
    if stage2_xgb is not None:
        joblib.dump(stage2_xgb,  out_dir / "stage2" / "host_stage2_xgb.joblib")
    if stage2_meta is not None:
        joblib.dump(stage2_meta, out_dir / "stage2" / "host_stage2_meta.joblib")
    logger.info("Saved host models to %s", out_dir)


def load_all_models(out_dir: pathlib.Path = _MODELS_DIR) -> dict:
    out_dir = pathlib.Path(out_dir)
    models: dict = {}
    models["stage1"] = joblib.load(out_dir / "stage1" / "host_stage1.joblib")
    direct_path = out_dir / "stage2" / "host_stage2_direct.joblib"
    if direct_path.exists():
        models["stage2_direct"] = joblib.load(direct_path)
    else:
        models["stage2_rf"]  = joblib.load(out_dir / "stage2" / "host_stage2_rf.joblib")
        models["stage2_xgb"] = joblib.load(out_dir / "stage2" / "host_stage2_xgb.joblib")
        models["stage2_meta"]= joblib.load(out_dir / "stage2" / "host_stage2_meta.joblib")
    return models
