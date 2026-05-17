"""
network/src/evaluation.py

End-to-end evaluation, reporting, and interpretability for the network pipeline.

Public API
----------
evaluate_network(calibrator, thresholds, X_test_meta, y_test, class_names, out_dir)
    → (report_dict, macro_f1, weighted_f1)

plot_confusion_matrix(y_true, y_pred, class_names, out_dir)
plot_shap_beeswarm(rf_model, xgb_model, X_test, feature_names, out_dir)
plot_reliability_diagram(calibrator, X_val_meta, y_val, class_names, out_dir)
save_metadata(feature_names, class_names, thresholds, macro_f1, weighted_f1,
              pipeline_version, out_dir)
"""
from __future__ import annotations

import datetime
import json
import logging
import pathlib
from typing import Optional

import joblib
import matplotlib.pyplot as plt
import numpy as np
import pandas as pd
import seaborn as sns
from sklearn.metrics import (
    classification_report,
    confusion_matrix,
    f1_score,
)

logger = logging.getLogger(__name__)

_ML_V3_ROOT  = pathlib.Path(__file__).resolve().parents[2]
_OUTPUTS_DIR = _ML_V3_ROOT / "outputs" / "network"
_MODELS_DIR  = _ML_V3_ROOT / "models" / "network"


# ── Main evaluation ───────────────────────────────────────────────────────────

def evaluate_network(
    calibrator,
    thresholds: dict[str, float],
    X_test_meta: np.ndarray,
    y_test: np.ndarray,
    class_names: list[str],
    out_dir: pathlib.Path = _OUTPUTS_DIR,
) -> tuple[dict, float, float]:
    """
    Full evaluation of the calibrated + thresholded network pipeline on
    the held-out test set.

    Parameters
    ----------
    calibrator   : fitted PlattCalibrator
    thresholds   : per-class thresholds from find_per_class_thresholds
    X_test_meta  : meta-feature matrix for test split
    y_test       : integer-encoded ground-truth test labels
    class_names  : ordered class name list
    out_dir      : directory to save text report

    Returns
    -------
    report_dict  : sklearn classification_report as dict
    macro_f1     : float
    weighted_f1  : float
    """
    from network.src.threshold import apply_thresholds

    out_dir = pathlib.Path(out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)

    proba  = calibrator.predict_proba(X_test_meta)
    y_pred = apply_thresholds(proba, thresholds, class_names)

    macro_f1    = float(f1_score(y_test, y_pred, average="macro",    zero_division=0))
    weighted_f1 = float(f1_score(y_test, y_pred, average="weighted", zero_division=0))

    report_str  = classification_report(
        y_test, y_pred,
        target_names=class_names,
        zero_division=0,
    )
    report_dict = classification_report(
        y_test, y_pred,
        target_names=class_names,
        zero_division=0,
        output_dict=True,
    )

    logger.info("\n%s", report_str)
    logger.info("Macro-F1: %.4f | Weighted-F1: %.4f", macro_f1, weighted_f1)

    report_path = out_dir / "classification_report.txt"
    with open(report_path, "w") as f:
        f.write(f"Network Pipeline V3 — Evaluation Report\n")
        f.write(f"Generated: {datetime.datetime.now().isoformat()}\n\n")
        f.write(report_str)
        f.write(f"\nMacro-F1   : {macro_f1:.4f}\n")
        f.write(f"Weighted-F1: {weighted_f1:.4f}\n")

    logger.info("Report saved to %s", report_path)
    return report_dict, macro_f1, weighted_f1


def print_summary(report_dict: dict, macro_f1: float, weighted_f1: float) -> None:
    """Print a concise per-class F1 table to stdout."""
    rows = []
    for cls, metrics in report_dict.items():
        if isinstance(metrics, dict):
            rows.append({
                "Class":     cls,
                "Precision": round(metrics.get("precision", 0), 4),
                "Recall":    round(metrics.get("recall",    0), 4),
                "F1":        round(metrics.get("f1-score",  0), 4),
                "Support":   int(metrics.get("support",     0)),
            })
    df = pd.DataFrame(rows)
    print("\n" + "=" * 65)
    print("  Network Pipeline V3 — Test Set Summary")
    print("=" * 65)
    print(df.to_string(index=False))
    print(f"\n  Macro-F1   : {macro_f1:.4f}")
    print(f"  Weighted-F1: {weighted_f1:.4f}")
    print("=" * 65 + "\n")


# ── Reliability / calibration diagram ────────────────────────────────────────

def plot_reliability_diagram(
    calibrator,
    X_val_meta: np.ndarray,
    y_val: np.ndarray,
    class_names: list[str],
    out_dir: pathlib.Path = _OUTPUTS_DIR,
    n_bins: int = 10,
) -> None:
    """
    Plot per-class calibration reliability curves and save to out_dir.

    Delegates to calibration.reliability_diagram() so callers need only
    import from evaluation.  Output file: <out_dir>/reliability_diagram.png.

    A well-calibrated model produces a diagonal curve.  Deviation above
    the diagonal = under-confidence; below = over-confidence.
    """
    from network.src.calibration import reliability_diagram as _reliability_diagram
    out_path = pathlib.Path(out_dir) / "reliability_diagram.png"
    _reliability_diagram(
        calibrator=calibrator,
        X_val_meta=X_val_meta,
        y_val=y_val,
        class_names=class_names,
        out_path=out_path,
        n_bins=n_bins,
    )


# ── Confusion matrix ──────────────────────────────────────────────────────────

def plot_confusion_matrix(
    y_true: np.ndarray,
    y_pred: np.ndarray,
    class_names: list[str],
    out_dir: pathlib.Path = _OUTPUTS_DIR,
) -> None:
    """
    Plot raw and normalised confusion matrices side-by-side and save.
    """
    out_dir = pathlib.Path(out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)

    cm      = confusion_matrix(y_true, y_pred)
    cm_norm = cm.astype(float) / cm.sum(axis=1, keepdims=True).clip(min=1)

    fig, axes = plt.subplots(1, 2, figsize=(max(14, len(class_names) * 1.4),
                                             max(10, len(class_names) * 1.1)))

    for ax, data, title, fmt in zip(
        axes,
        [cm, cm_norm],
        ["Raw counts", "Row-normalised"],
        ["d", ".2f"],
    ):
        sns.heatmap(
            data,
            annot=True,
            fmt=fmt,
            cmap="Blues",
            xticklabels=class_names,
            yticklabels=class_names,
            ax=ax,
            linewidths=0.3,
        )
        ax.set_title(title, fontsize=12)
        ax.set_xlabel("Predicted")
        ax.set_ylabel("True")
        ax.tick_params(axis="x", rotation=45)
        ax.tick_params(axis="y", rotation=0)

    fig.suptitle("Network Pipeline V3 — Confusion Matrix", fontsize=14)
    fig.tight_layout()
    out_path = out_dir / "confusion_matrix.png"
    fig.savefig(out_path, dpi=150, bbox_inches="tight")
    plt.close(fig)
    logger.info("Confusion matrix saved to %s", out_path)


# ── SHAP ──────────────────────────────────────────────────────────────────────

def plot_shap_beeswarm(
    rf_model,
    xgb_model,
    X_test: pd.DataFrame,
    feature_names: list[str],
    out_dir: pathlib.Path = _OUTPUTS_DIR,
    max_samples_rf: int = 200,      # RF TreeExplainer is O(n_trees*n_classes*n) → keep small
    max_samples_xgb: int = 500,     # XGBoost has built-in fast SHAP
) -> None:
    """
    Compute and plot SHAP beeswarm plots for RF and XGBoost base models.
    Uses TreeExplainer for speed.

    Sample caps are model-specific:
    - RF  (500 trees, 11 classes, CPU): 200 samples — otherwise runs for hours
    - XGB (GPU, built-in SHAP):         500 samples — fast

    TabNet attention masks are handled separately via plot_tabnet_attention().
    """
    try:
        import shap
    except ImportError:
        logger.warning("shap not installed — skipping SHAP plots. Run: pip install shap")
        return

    out_dir = pathlib.Path(out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)

    configs = [
        ("rf",  rf_model,  max_samples_rf),
        ("xgb", xgb_model, max_samples_xgb),
    ]

    for name, model, n_samples in configs:
        n = min(n_samples, len(X_test))
        idx = np.random.choice(len(X_test), size=n, replace=False)
        X_sample = X_test.iloc[idx] if isinstance(X_test, pd.DataFrame) else X_test[idx]

        logger.info("Computing SHAP values for %s (%d samples) ...", name, n)
        try:
            explainer   = shap.TreeExplainer(model)
            shap_values = explainer.shap_values(X_sample)

            plt.figure(figsize=(10, max(6, len(feature_names) * 0.35)))
            shap.summary_plot(
                shap_values,
                X_sample,
                feature_names=feature_names,
                show=False,
                max_display=min(20, len(feature_names)),
            )
            plt.title(f"SHAP Beeswarm — {name.upper()} (n={n})", fontsize=13)
            plt.tight_layout()
            out_path = out_dir / f"shap_{name}.png"
            plt.savefig(out_path, dpi=150, bbox_inches="tight")
            plt.close()
            logger.info("SHAP plot for %s saved to %s", name, out_path)

        except Exception as e:
            logger.error("SHAP failed for %s: %s", name, e)


def plot_tabnet_attention(
    tabnet_model,
    X_test: pd.DataFrame,
    feature_names: list[str],
    out_dir: pathlib.Path = _OUTPUTS_DIR,
    max_samples: int = 2000,
) -> None:
    """
    Plot mean TabNet attention masks across test samples.
    Gives per-feature attention scores averaged across all decision steps.
    """
    out_dir = pathlib.Path(out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)

    try:
        n = min(max_samples, len(X_test))
        idx = np.random.choice(len(X_test), size=n, replace=False)
        X_sample = X_test.iloc[idx] if isinstance(X_test, pd.DataFrame) else X_test[idx]

        masks = tabnet_model.get_attention_masks(X_sample)   # (n_steps, n, n_features)
        mean_mask = np.mean(masks, axis=(0, 1))              # (n_features,)

        sorted_idx = np.argsort(mean_mask)[::-1][:20]
        top_features = [feature_names[i] for i in sorted_idx]
        top_scores   = mean_mask[sorted_idx]

        fig, ax = plt.subplots(figsize=(9, 6))
        ax.barh(top_features[::-1], top_scores[::-1], color="steelblue")
        ax.set_xlabel("Mean attention score")
        ax.set_title("TabNet Feature Attention (top 20)", fontsize=12)
        fig.tight_layout()
        out_path = out_dir / "tabnet_attention.png"
        fig.savefig(out_path, dpi=150, bbox_inches="tight")
        plt.close(fig)
        logger.info("TabNet attention plot saved to %s", out_path)
    except Exception as e:
        logger.error("TabNet attention plot failed: %s", e)


# ── Metadata ──────────────────────────────────────────────────────────────────

def save_metadata(
    feature_names: list[str],
    class_names: list[str],
    thresholds: dict[str, float],
    macro_f1: float,
    weighted_f1: float,
    pipeline_version: str = "v3",
    out_dir: pathlib.Path = _MODELS_DIR,
) -> None:
    """
    Write network_metadata.json — loaded by ml_engine.py at inference time.

    Fields
    ------
    feature_names         : ordered list of feature column names expected by model
    label_encoder_classes : ordered list of class names (index == encoded int)
    per_class_thresholds  : {class_name: threshold}
    macro_f1              : final test macro-F1
    weighted_f1           : final test weighted-F1
    training_date         : ISO 8601 timestamp
    pipeline_version      : 'v3'
    """
    out_dir = pathlib.Path(out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)

    meta = {
        "pipeline_version":     pipeline_version,
        "training_date":        datetime.datetime.now().isoformat(),
        "feature_names":        feature_names,
        "label_encoder_classes": class_names,
        "per_class_thresholds": thresholds,
        "macro_f1":             round(macro_f1, 5),
        "weighted_f1":          round(weighted_f1, 5),
    }

    out_path = out_dir / "network_metadata.json"
    with open(out_path, "w") as f:
        json.dump(meta, f, indent=2)

    logger.info(
        "Metadata saved to %s | macro-F1=%.4f | weighted-F1=%.4f",
        out_path, macro_f1, weighted_f1,
    )
