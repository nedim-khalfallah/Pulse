"""
VetraGuard ML Pipeline — Model Utilities
=========================================
Training, evaluation, SHAP explainability, threshold selection,
and model serialisation for the stacked ensemble pipelines.
All functions are self-contained and print progress so
notebook cells are easy to debug.
"""
from __future__ import annotations

import json
from datetime import datetime, timezone
from pathlib import Path
from typing import Dict, List, Optional, Tuple

import joblib
import numpy as np
import pandas as pd
import matplotlib.pyplot as plt
import seaborn as sns
import shap

from sklearn.calibration import CalibratedClassifierCV
from sklearn.ensemble import RandomForestClassifier
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import (
    average_precision_score,
    classification_report,
    confusion_matrix,
    f1_score,
    precision_recall_curve,
    roc_auc_score,
    roc_curve,
)
from sklearn.model_selection import StratifiedKFold
from xgboost import XGBClassifier
from skopt import BayesSearchCV
from skopt.space import Integer, Real

from config import CV_FOLDS, MODEL_VERSION, RANDOM_STATE


# ── Hyperparameter search spaces ──────────────────────────────────────────────

RF_SEARCH_SPACE = {
    "n_estimators"     : Integer(100, 500),
    "max_depth"        : Integer(10, 40),
    "min_samples_split": Integer(2, 20),
    "max_features"     : Real(0.3, 0.9, prior="uniform"),
}

XGB_SEARCH_SPACE = {
    "n_estimators"      : Integer(200, 800),
    "max_depth"         : Integer(4, 12),
    "learning_rate"     : Real(0.01, 0.3, prior="log-uniform"),
    "gamma"             : Real(0, 5, prior="uniform"),
    "reg_lambda"        : Real(1, 10, prior="uniform"),
    "subsample"         : Real(0.6, 1.0, prior="uniform"),
    "colsample_bytree"  : Real(0.5, 1.0, prior="uniform"),
}


# ── Bayesian hyperparameter search ────────────────────────────────────────────

def search_rf(
    X_train: np.ndarray,
    y_train: np.ndarray,
    n_iter: int = 30,
    cv_folds: int = 3,
    random_state: int = RANDOM_STATE,
) -> dict:
    """Run Bayesian search over Random Forest hyperparameter space. Returns best params."""
    print(f"[rf-search] BayesSearchCV  n_iter={n_iter}  cv={cv_folds}-fold ...")
    search = BayesSearchCV(
        RandomForestClassifier(class_weight="balanced", n_jobs=-1, random_state=random_state),
        RF_SEARCH_SPACE,
        n_iter=n_iter,
        cv=StratifiedKFold(n_splits=cv_folds, shuffle=True, random_state=random_state),
        scoring="f1_macro",
        random_state=random_state,
        n_jobs=1,
        verbose=1,
    )
    search.fit(X_train, y_train)
    best = dict(search.best_params_)
    best["class_weight"] = "balanced"
    print(f"[rf-search] Best macro-F1: {search.best_score_:.4f}  params: {best}")
    return best


def search_xgb(
    X_train: np.ndarray,
    y_train: np.ndarray,
    n_classes: int,
    n_iter: int = 30,
    cv_folds: int = 3,
    random_state: int = RANDOM_STATE,
) -> dict:
    """Run Bayesian search over XGBoost hyperparameter space. Returns best params."""
    print(f"[xgb-search] BayesSearchCV  n_iter={n_iter}  cv={cv_folds}-fold ...")
    base = XGBClassifier(
        objective="multi:softprob",
        num_class=n_classes,
        tree_method="hist",
        use_label_encoder=False,
        eval_metric="mlogloss",
        random_state=random_state,
        n_jobs=-1,
    )
    search = BayesSearchCV(
        base,
        XGB_SEARCH_SPACE,
        n_iter=n_iter,
        cv=StratifiedKFold(n_splits=cv_folds, shuffle=True, random_state=random_state),
        scoring="f1_macro",
        random_state=random_state,
        n_jobs=1,
        verbose=1,
    )
    search.fit(X_train, y_train)
    best = dict(search.best_params_)
    best.update({"objective": "multi:softprob", "num_class": n_classes})
    print(f"[xgb-search] Best macro-F1: {search.best_score_:.4f}  params: {best}")
    return best


# ── Stacked ensemble training ─────────────────────────────────────────────────

def train_stacked_ensemble(
    X_train: np.ndarray,
    y_train: np.ndarray,
    rf_params: dict,
    xgb_params: dict,
    n_classes: int,
    cv_folds: int = CV_FOLDS,
    random_state: int = RANDOM_STATE,
) -> Tuple:
    """
    Train a stacked ensemble: RF + XGBoost → Logistic Regression meta-learner.

    Steps:
    1. Generate out-of-fold (OOF) probability predictions from both base models.
    2. Train a Logistic Regression meta-learner on the OOF predictions.
    3. Retrain final RF and XGBoost on the full training set.
    4. Apply Platt scaling (sigmoid calibration) for well-calibrated probabilities.

    Returns: (rf_final, xgb_final, meta_lr, calibrator)
    """
    skf = StratifiedKFold(n_splits=cv_folds, shuffle=True, random_state=random_state)
    oof_rf  = np.zeros((len(X_train), n_classes))
    oof_xgb = np.zeros((len(X_train), n_classes))

    print(f"[ensemble] OOF cross-validation ({cv_folds} folds) ...")
    for fold, (tr_idx, val_idx) in enumerate(skf.split(X_train, y_train)):
        X_tr, X_val = X_train[tr_idx], X_train[val_idx]
        y_tr, y_val = y_train[tr_idx], y_train[val_idx]

        # Random Forest fold
        rf_f = RandomForestClassifier(**rf_params, random_state=random_state, n_jobs=-1)
        rf_f.fit(X_tr, y_tr)
        oof_rf[val_idx] = rf_f.predict_proba(X_val)
        rf_f1 = f1_score(y_val, rf_f.predict(X_val), average="macro")

        # XGBoost fold
        xgb_f = XGBClassifier(
            **xgb_params,
            random_state=random_state,
            use_label_encoder=False,
            eval_metric="mlogloss",
            tree_method="hist",
            n_jobs=-1,
        )
        xgb_f.fit(X_tr, y_tr, eval_set=[(X_val, y_val)], verbose=False)
        oof_xgb[val_idx] = xgb_f.predict_proba(X_val)
        xgb_f1 = f1_score(y_val, xgb_f.predict(X_val), average="macro")

        print(f"  Fold {fold+1}/{cv_folds}  RF macro-F1={rf_f1:.4f}  XGB macro-F1={xgb_f1:.4f}")

    # Meta-learner
    meta_X = np.hstack([oof_rf, oof_xgb])
    meta_lr = LogisticRegression(max_iter=1000, random_state=random_state, n_jobs=-1)
    meta_lr.fit(meta_X, y_train)
    meta_f1 = f1_score(y_train, meta_lr.predict(meta_X), average="macro")
    print(f"[ensemble] Meta-LR train macro-F1: {meta_f1:.4f}")

    # Final base models on full training set
    print("[ensemble] Training final RF on full train set ...")
    rf_final = RandomForestClassifier(**rf_params, random_state=random_state, n_jobs=-1)
    rf_final.fit(X_train, y_train)

    print("[ensemble] Training final XGBoost on full train set ...")
    xgb_final = XGBClassifier(
        **xgb_params,
        random_state=random_state,
        use_label_encoder=False,
        eval_metric="mlogloss",
        tree_method="hist",
        n_jobs=-1,
    )
    xgb_final.fit(X_train, y_train, verbose=False)

    # Platt calibration — fit on full training set predictions
    print("[ensemble] Applying Platt scaling (sigmoid calibration) ...")
    cal_meta_X = np.hstack([
        rf_final.predict_proba(X_train),
        xgb_final.predict_proba(X_train),
    ])
    calibrator = CalibratedClassifierCV(meta_lr, method="sigmoid", cv="prefit")
    calibrator.fit(cal_meta_X, y_train)

    print("[ensemble] Done.")
    return rf_final, xgb_final, meta_lr, calibrator


def predict_ensemble(
    X: np.ndarray,
    rf, xgb, meta, calibrator,
) -> np.ndarray:
    """Return calibrated probability matrix for X using the stacked ensemble."""
    meta_X = np.hstack([rf.predict_proba(X), xgb.predict_proba(X)])
    return calibrator.predict_proba(meta_X)


# ── Evaluation ────────────────────────────────────────────────────────────────

def evaluate(
    name: str,
    X_test: np.ndarray,
    y_test: np.ndarray,
    rf, xgb, meta, calibrator,
    class_names: List[str],
    out_dir: Path,
) -> Tuple[np.ndarray, np.ndarray, float]:
    """
    Full evaluation suite:
      - Classification report
      - Confusion matrix heatmap (saved)
      - Returns (proba, y_pred, macro_f1)
    """
    proba = predict_ensemble(X_test, rf, xgb, meta, calibrator)
    y_pred = np.argmax(proba, axis=1)

    print(f"\n{'='*60}")
    print(f" {name} — Classification Report")
    print(f"{'='*60}")
    print(classification_report(y_test, y_pred, target_names=class_names))

    macro_f1 = f1_score(y_test, y_pred, average="macro")
    print(f"Macro F1 on test set: {macro_f1:.4f}")

    # Confusion matrix
    cm = confusion_matrix(y_test, y_pred)
    fig_w = max(8, len(class_names) * 1.2)
    fig_h = max(6, len(class_names))
    fig, ax = plt.subplots(figsize=(fig_w, fig_h))
    sns.heatmap(cm, annot=True, fmt="d", cmap="Blues",
                xticklabels=class_names, yticklabels=class_names, ax=ax)
    ax.set_title(f"{name} — Confusion Matrix")
    ax.set_ylabel("True"); ax.set_xlabel("Predicted")
    plt.tight_layout()
    slug = name.lower().replace(" ", "_")
    cm_path = out_dir / f"{slug}_confusion_matrix.png"
    plt.savefig(cm_path, dpi=150)
    plt.show()
    print(f"[eval] Confusion matrix saved → {cm_path}")
    return proba, y_pred, macro_f1


def plot_roc_pr(
    name: str,
    y_test: np.ndarray,
    proba: np.ndarray,
    class_names: List[str],
    out_dir: Path,
) -> None:
    """Plot per-class ROC and Precision-Recall curves and save to out_dir."""
    fig, axes = plt.subplots(1, 2, figsize=(14, 5))
    slug = name.lower().replace(" ", "_")

    for i, cls in enumerate(class_names):
        y_bin = (y_test == i).astype(int)
        if y_bin.sum() == 0:
            continue
        # ROC
        fpr, tpr, _ = roc_curve(y_bin, proba[:, i])
        auc = roc_auc_score(y_bin, proba[:, i])
        axes[0].plot(fpr, tpr, label=f"{cls} (AUC={auc:.3f})")
        # PR
        prec, rec, _ = precision_recall_curve(y_bin, proba[:, i])
        ap = average_precision_score(y_bin, proba[:, i])
        axes[1].plot(rec, prec, label=f"{cls} (AP={ap:.3f})")

    axes[0].plot([0, 1], [0, 1], "k--")
    axes[0].set_title(f"{name} — ROC Curves")
    axes[0].set_xlabel("FPR"); axes[0].set_ylabel("TPR")
    axes[0].legend(fontsize=7, loc="lower right")

    axes[1].set_title(f"{name} — Precision-Recall Curves")
    axes[1].set_xlabel("Recall"); axes[1].set_ylabel("Precision")
    axes[1].legend(fontsize=7, loc="upper right")

    plt.tight_layout()
    path = out_dir / f"{slug}_roc_pr.png"
    plt.savefig(path, dpi=150)
    plt.show()
    print(f"[plot] ROC/PR saved → {path}")


def find_optimal_threshold(
    y_test: np.ndarray,
    proba: np.ndarray,
    benign_idx: int,
    max_fpr: float = 0.05,
    name: str = "model",
    out_dir: Optional[Path] = None,
) -> float:
    """
    Find the attack-confidence threshold that maximises F1 while FPR ≤ max_fpr.
    Attack confidence = 1 - P(BENIGN).
    Returns the chosen threshold float.
    """
    attack_conf  = 1 - proba[:, benign_idx]
    is_attack    = (y_test != benign_idx).astype(int)
    thresholds   = np.arange(0.05, 0.99, 0.01)
    rows = []
    for t in thresholds:
        pred = (attack_conf >= t).astype(int)
        tp = ((pred == 1) & (is_attack == 1)).sum()
        fp = ((pred == 1) & (is_attack == 0)).sum()
        tn = ((pred == 0) & (is_attack == 0)).sum()
        fn = ((pred == 0) & (is_attack == 1)).sum()
        fpr_ = fp / (fp + tn) if (fp + tn) else 0
        tpr_ = tp / (tp + fn) if (tp + fn) else 0
        prec = tp / (tp + fp) if (tp + fp) else 0
        f1_  = 2 * prec * tpr_ / (prec + tpr_) if (prec + tpr_) else 0
        rows.append({"t": t, "fpr": fpr_, "tpr": tpr_, "f1": f1_})

    df_t = pd.DataFrame(rows)
    valid = df_t[df_t["fpr"] <= max_fpr]
    best  = valid.loc[valid["f1"].idxmax()] if len(valid) else df_t.loc[df_t["f1"].idxmax()]
    thresh = float(best["t"])
    print(f"[threshold] Best={thresh:.2f}  FPR={best['fpr']:.4f}  "
          f"TPR={best['tpr']:.4f}  F1={best['f1']:.4f}")

    if out_dir:
        fig, ax = plt.subplots(figsize=(9, 4))
        ax.plot(df_t["t"], df_t["f1"],  label="F1")
        ax.plot(df_t["t"], df_t["fpr"], label="FPR")
        ax.axvline(thresh, color="red", ls="--", label=f"Chosen ({thresh:.2f})")
        ax.axhline(max_fpr, color="orange", ls=":", label=f"FPR target ({max_fpr})")
        ax.set_xlabel("Threshold"); ax.set_ylabel("Score")
        ax.set_title(f"{name} — Threshold Optimisation")
        ax.legend(); plt.tight_layout()
        slug = name.lower().replace(" ", "_")
        path = out_dir / f"{slug}_threshold.png"
        plt.savefig(path, dpi=150); plt.show()
        print(f"[plot] Threshold chart saved → {path}")
    return thresh


# ── SHAP ──────────────────────────────────────────────────────────────────────

def compute_shap(
    rf,
    X_sample: np.ndarray,
    feature_names: List[str],
    class_names: List[str],
    name: str,
    out_dir: Path,
    n_samples: int = 500,
) -> None:
    """Compute SHAP values for the RF base model and save bar + beeswarm plots."""
    idx = np.random.choice(len(X_sample), min(n_samples, len(X_sample)), replace=False)
    X_s = X_sample[idx]
    print(f"[shap] Computing SHAP values on {len(X_s)} samples ...")
    explainer = shap.TreeExplainer(rf)
    sv = explainer.shap_values(X_s)

    slug = name.lower().replace(" ", "_")

    # Bar plot (mean absolute SHAP across classes)
    if isinstance(sv, list):
        sv_aggr = np.abs(np.stack(sv)).mean(axis=0)
        sv_plot = sv[1] if len(sv) > 1 else sv[0]
    else:
        sv_aggr = np.abs(sv)
        sv_plot = sv

    shap.summary_plot(sv_plot, X_s, feature_names=feature_names,
                      plot_type="bar", max_display=15, show=False)
    plt.title(f"{name} — Top 15 SHAP Features (bar)")
    plt.tight_layout()
    bar_path = out_dir / f"{slug}_shap_bar.png"
    plt.savefig(bar_path, dpi=150, bbox_inches="tight"); plt.show()
    print(f"[shap] Bar plot saved → {bar_path}")

    # Beeswarm plot
    shap.summary_plot(sv_plot, X_s, feature_names=feature_names,
                      max_display=15, show=False)
    plt.title(f"{name} — SHAP Beeswarm")
    plt.tight_layout()
    bee_path = out_dir / f"{slug}_shap_beeswarm.png"
    plt.savefig(bee_path, dpi=150, bbox_inches="tight"); plt.show()
    print(f"[shap] Beeswarm saved → {bee_path}")


# ── Model serialisation ───────────────────────────────────────────────────────

def save_model_artifacts(
    pipeline_name: str,
    rf, xgb, meta, calibrator,
    feature_names: List[str],
    class_names: List[str],
    benign_idx: int,
    threshold: float,
    macro_f1: float,
    rf_params: dict,
    xgb_params: dict,
    model_paths: Dict[str, Path],
    datasets: List[str],
) -> None:
    """Serialise all model artefacts and write metadata JSON."""
    joblib.dump(rf,         model_paths["rf"])
    joblib.dump(xgb,        model_paths["xgb"])
    joblib.dump(meta,       model_paths["meta"])
    joblib.dump(calibrator, model_paths["calibrator"])

    metadata = {
        "version"         : MODEL_VERSION,
        "pipeline"        : pipeline_name,
        "trained_at"      : datetime.now(timezone.utc).isoformat(),
        "datasets"        : datasets,
        "features"        : feature_names,
        "classes"         : class_names,
        "benign_class_idx": benign_idx,
        "threshold"       : threshold,
        "macro_f1_test"   : round(macro_f1, 4),
        "rf_params"       : {k: (v if not hasattr(v, "item") else v.item())
                             for k, v in rf_params.items()},
        "xgb_params"      : {k: (v if not hasattr(v, "item") else v.item())
                             for k, v in xgb_params.items()},
    }
    with open(model_paths["metadata"], "w") as fh:
        json.dump(metadata, fh, indent=2)

    print(f"\n[save] {pipeline_name} model artefacts:")
    for key, path in model_paths.items():
        if path.exists():
            print(f"  {path.name:45s}  {path.stat().st_size/1024:8.1f} KB")


def load_model_artifacts(model_paths: Dict[str, Path]) -> Tuple:
    """Load rf, xgb, meta, calibrator, and metadata dict from model_paths."""
    rf         = joblib.load(model_paths["rf"])
    xgb        = joblib.load(model_paths["xgb"])
    meta       = joblib.load(model_paths["meta"])
    calibrator = joblib.load(model_paths["calibrator"])
    with open(model_paths["metadata"]) as fh:
        metadata = json.load(fh)
    print(f"[load] {metadata['pipeline']} v{metadata['version']}  "
          f"F1={metadata['macro_f1_test']}  threshold={metadata['threshold']}")
    return rf, xgb, meta, calibrator, metadata
