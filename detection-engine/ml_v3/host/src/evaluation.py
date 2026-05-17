"""
host/src/evaluation.py

Full two-stage evaluation suite for the host IDS pipeline.
"""
from __future__ import annotations
import json, logging, pathlib, datetime
from typing import Optional

import numpy as np
import pandas as pd
import matplotlib; matplotlib.use("Agg")
import matplotlib.pyplot as plt
import seaborn as sns
from sklearn.metrics import (
    classification_report, confusion_matrix,
    roc_auc_score, f1_score,
)

logger = logging.getLogger(__name__)

_ML_V3_ROOT = pathlib.Path(__file__).resolve().parents[2]
_OUTPUTS_DIR = _ML_V3_ROOT / "outputs" / "host"


def plot_confusion_matrix(
    y_true: np.ndarray,
    y_pred: np.ndarray,
    class_names: list[str],
    out_dir: pathlib.Path = _OUTPUTS_DIR,
    title: str = "Host Confusion Matrix",
) -> None:
    out_dir = pathlib.Path(out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    cm = confusion_matrix(y_true, y_pred)
    cm_norm = cm.astype(float) / (cm.sum(axis=1, keepdims=True) + 1e-9)

    fig, axes = plt.subplots(1, 2, figsize=(18, 7))
    for ax, data, fmt, t in [
        (axes[0], cm,      "d",    "Counts"),
        (axes[1], cm_norm, ".2f",  "Normalised"),
    ]:
        sns.heatmap(data, annot=True, fmt=fmt, cmap="Blues",
                    xticklabels=class_names, yticklabels=class_names, ax=ax)
        ax.set_title(f"{title} — {t}", fontsize=12)
        ax.set_xlabel("Predicted"); ax.set_ylabel("True")
        ax.tick_params(axis="x", rotation=45)
        ax.tick_params(axis="y", rotation=0)
    fig.tight_layout()
    fig.savefig(out_dir / "confusion_matrix.png", dpi=150, bbox_inches="tight")
    plt.close(fig)
    logger.info("Confusion matrix saved.")


def plot_stage1_roc(
    y_true_bin: np.ndarray,
    proba_malicious: np.ndarray,
    out_dir: pathlib.Path = _OUTPUTS_DIR,
) -> float:
    from sklearn.metrics import RocCurveDisplay
    out_dir = pathlib.Path(out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    fig, ax = plt.subplots(figsize=(7, 6))
    RocCurveDisplay.from_predictions(
        y_true_bin, proba_malicious, ax=ax, name="Stage-1 XGBoost"
    )
    auc = roc_auc_score(y_true_bin, proba_malicious)
    ax.set_title(f"Stage-1 ROC Curve  (AUC = {auc:.4f})", fontsize=13)
    ax.grid(alpha=0.3)
    fig.tight_layout()
    fig.savefig(out_dir / "stage1_roc.png", dpi=150, bbox_inches="tight")
    plt.close(fig)
    logger.info("Stage-1 ROC saved. AUC=%.4f", auc)
    return auc


def plot_shap_beeswarm(
    model,
    X_sample: pd.DataFrame,
    feature_names: list[str],
    out_dir: pathlib.Path = _OUTPUTS_DIR,
    tag: str = "stage2_rf",
    max_samples: int = 300,
) -> None:
    try:
        import shap
    except ImportError:
        logger.warning("shap not installed — skipping. Run: pip install shap")
        return
    out_dir = pathlib.Path(out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    n = min(max_samples, len(X_sample))
    idx = np.random.choice(len(X_sample), size=n, replace=False)
    Xs = X_sample.iloc[idx] if isinstance(X_sample, pd.DataFrame) else X_sample[idx]
    try:
        explainer   = shap.TreeExplainer(model)
        shap_values = explainer.shap_values(Xs)
        plt.figure(figsize=(10, max(6, len(feature_names) * 0.35)))
        shap.summary_plot(shap_values, Xs, feature_names=feature_names,
                          show=False, max_display=20)
        plt.title(f"SHAP Beeswarm — {tag} (n={n})", fontsize=13)
        plt.tight_layout()
        plt.savefig(out_dir / f"shap_{tag}.png", dpi=150, bbox_inches="tight")
        plt.close()
        logger.info("SHAP plot saved: shap_%s.png", tag)
    except Exception as e:
        logger.error("SHAP failed for %s: %s", tag, e)


def full_evaluation(
    y_true: np.ndarray,
    y_pred: np.ndarray,
    class_names: list[str],
    out_dir: pathlib.Path = _OUTPUTS_DIR,
) -> dict:
    out_dir = pathlib.Path(out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)

    macro    = f1_score(y_true, y_pred, average="macro",    zero_division=0)
    weighted = f1_score(y_true, y_pred, average="weighted", zero_division=0)
    report   = classification_report(
        y_true, y_pred, target_names=class_names, zero_division=0
    )

    print(report)
    print(f"Macro-F1   : {macro:.4f}")
    print(f"Weighted-F1: {weighted:.4f}")

    header = (
        f"Host Pipeline V3 - Evaluation Report\n"
        f"Generated: {datetime.datetime.now().isoformat()}\n\n"
    )
    (out_dir / "classification_report.txt").write_text(
        header + report + f"\nMacro-F1   : {macro:.4f}\nWeighted-F1: {weighted:.4f}\n",
        encoding="utf-8",
    )

    plot_confusion_matrix(y_true, y_pred, class_names, out_dir)

    return {"macro_f1": round(macro, 5), "weighted_f1": round(weighted, 5)}


def save_metadata(
    macro_f1: float,
    weighted_f1: float,
    feature_names: list[str],
    class_names: list[str],
    stage1_threshold: float,
    stage2_thresholds: dict,
    out_dir: pathlib.Path = _ML_V3_ROOT / "models" / "host",
) -> None:
    out_dir = pathlib.Path(out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    meta = {
        "pipeline_version":    "v3",
        "training_date":       datetime.datetime.now().isoformat(),
        "macro_f1":            macro_f1,
        "weighted_f1":         weighted_f1,
        "n_features":          len(feature_names),
        "feature_names":       feature_names,
        "label_encoder_classes": class_names,
        "stage1_threshold":    stage1_threshold,
        "stage2_thresholds":   stage2_thresholds,
    }
    with open(out_dir / "host_metadata.json", "w") as f:
        json.dump(meta, f, indent=2)
    logger.info("Metadata saved → %s", out_dir / "host_metadata.json")
