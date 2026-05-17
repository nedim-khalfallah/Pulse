"""
network/src/threshold.py

Per-class decision threshold search using Precision-Recall curves.

Public API
----------
find_per_class_thresholds(calibrator, X_val_meta, y_val, class_names)
    → dict[str, float]

apply_thresholds(proba, thresholds, class_names)
    → np.ndarray  (integer class predictions)

plot_pr_curves(calibrator, X_val_meta, y_val, thresholds, class_names, out_path)

Design rationale
----------------
V2 used a single global threshold (0.98). This forced minority classes
(SQLInjection, WebAttack) to compete against a threshold calibrated for
majority classes. A per-class threshold found by maximising F1 on the
validation PR curve allows each class to operate at its natural confidence
range.

Tie-breaking: if multiple classes exceed their threshold simultaneously,
the class with the highest calibrated probability wins (argmax fallback).
"""
from __future__ import annotations

import json
import logging
import pathlib

import matplotlib.pyplot as plt
import numpy as np
from sklearn.metrics import precision_recall_curve, f1_score
from sklearn.preprocessing import label_binarize

logger = logging.getLogger(__name__)

_ML_V3_ROOT  = pathlib.Path(__file__).resolve().parents[2]
_OUTPUTS_DIR = _ML_V3_ROOT / "outputs" / "network"
_MODELS_DIR  = _ML_V3_ROOT / "models" / "network"


def find_per_class_thresholds(
    calibrator,
    X_val_meta: np.ndarray,
    y_val: np.ndarray,
    class_names: list[str],
) -> dict[str, float]:
    """
    For each class, sweep the PR curve on the validation set and return
    the threshold that maximises the F1 score for that class.

    Parameters
    ----------
    calibrator   : fitted PlattCalibrator
    X_val_meta   : meta-feature matrix for validation split
    y_val        : integer-encoded ground-truth labels
    class_names  : list of class name strings (same order as LabelEncoder)

    Returns
    -------
    thresholds : dict mapping class_name → optimal float threshold
    """
    proba = calibrator.predict_proba(X_val_meta)   # (n, n_classes)
    thresholds: dict[str, float] = {}

    for i, cls_name in enumerate(class_names):
        y_binary = (y_val == i).astype(int)
        prob_pos  = proba[:, i]

        if y_binary.sum() == 0:
            # Class not present in validation — use a safe default
            logger.warning("Class '%s' has 0 positive samples in val set; using 0.5", cls_name)
            thresholds[cls_name] = 0.5
            continue

        precisions, recalls, pr_thresholds = precision_recall_curve(y_binary, prob_pos)
        # pr_thresholds has len = len(precisions) - 1
        # Compute F1 at each threshold
        f1_scores = 2 * precisions[:-1] * recalls[:-1] / (
            precisions[:-1] + recalls[:-1] + 1e-9
        )
        best_idx   = int(np.argmax(f1_scores))
        best_thresh = float(pr_thresholds[best_idx])
        best_f1     = float(f1_scores[best_idx])

        thresholds[cls_name] = best_thresh
        logger.info(
            "  %-20s  threshold=%.4f  F1@val=%.4f  P=%.4f  R=%.4f",
            cls_name, best_thresh, best_f1,
            float(precisions[best_idx]), float(recalls[best_idx]),
        )

    logger.info("Per-class thresholds: %s", thresholds)
    return thresholds


def apply_thresholds(
    proba: np.ndarray,
    thresholds: dict[str, float],
    class_names: list[str],
) -> np.ndarray:
    """
    Convert calibrated probability matrix to hard class predictions.

    Algorithm
    ---------
    1. For each sample, check which classes exceed their threshold.
    2. If exactly one class exceeds its threshold → that class wins.
    3. If multiple classes exceed threshold (tie) → argmax of probability.
    4. If no class exceeds threshold → argmax of probability (safe fallback).

    Parameters
    ----------
    proba        : (n_samples, n_classes) calibrated probability matrix
    thresholds   : dict from find_per_class_thresholds
    class_names  : ordered list of class names matching proba columns

    Returns
    -------
    y_pred : integer class indices (shape n_samples,)
    """
    thresh_arr = np.array([thresholds.get(name, 0.5) for name in class_names])
    exceeds    = proba > thresh_arr[np.newaxis, :]   # (n, n_classes) bool

    y_pred = np.full(len(proba), -1, dtype=int)

    for i in range(len(proba)):
        winners = np.where(exceeds[i])[0]
        if len(winners) == 1:
            y_pred[i] = winners[0]
        else:
            # Tie or no winner → argmax
            y_pred[i] = int(np.argmax(proba[i]))

    return y_pred


def plot_pr_curves(
    calibrator,
    X_val_meta: np.ndarray,
    y_val: np.ndarray,
    thresholds: dict[str, float],
    class_names: list[str],
    out_path: pathlib.Path = _OUTPUTS_DIR / "pr_curves.png",
) -> None:
    """
    Plot Precision-Recall curves for all classes on a single figure,
    with the chosen threshold marked as a vertical/point marker.
    Saved to out_path.
    """
    proba    = calibrator.predict_proba(X_val_meta)
    n_classes = len(class_names)
    ncols     = min(4, n_classes)
    nrows     = (n_classes + ncols - 1) // ncols

    fig, axes = plt.subplots(nrows, ncols, figsize=(5 * ncols, 4 * nrows))
    axes = np.array(axes).flatten() if n_classes > 1 else [axes]

    for i, (cls_name, ax) in enumerate(zip(class_names, axes)):
        y_bin     = (y_val == i).astype(int)
        prob_pos  = proba[:, i]
        prec, rec, thr = precision_recall_curve(y_bin, prob_pos)
        f1 = 2 * prec[:-1] * rec[:-1] / (prec[:-1] + rec[:-1] + 1e-9)

        ax.plot(rec, prec, lw=1.5, label="PR curve")
        ax.fill_between(rec, prec, alpha=0.1)

        # Mark chosen threshold
        best_thresh = thresholds.get(cls_name, 0.5)
        if len(thr) > 0:
            idx = np.argmin(np.abs(thr - best_thresh))
            ax.scatter(rec[idx], prec[idx], color="red", zorder=5,
                       label=f"threshold={best_thresh:.3f}\nF1={f1[idx]:.3f}")

        n_pos = int(y_bin.sum())
        ax.axhline(n_pos / max(len(y_bin), 1), ls="--", color="grey", lw=0.8,
                   label="No-skill")
        ax.set_title(f"{cls_name} (n={n_pos})", fontsize=9)
        ax.set_xlabel("Recall")
        ax.set_ylabel("Precision")
        ax.set_xlim(0, 1)
        ax.set_ylim(0, 1.05)
        ax.legend(fontsize=7, loc="lower left")

    for ax in axes[n_classes:]:
        ax.set_visible(False)

    fig.suptitle("Network Pipeline V3 — Per-Class PR Curves (Validation Set)", fontsize=13)
    fig.tight_layout()
    out_path = pathlib.Path(out_path)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    fig.savefig(out_path, dpi=150, bbox_inches="tight")
    plt.close(fig)
    logger.info("PR curves saved to %s", out_path)


def save_thresholds(
    thresholds: dict[str, float],
    path: pathlib.Path = _MODELS_DIR / "network_thresholds.json",
) -> None:
    path = pathlib.Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    with open(path, "w") as f:
        json.dump(thresholds, f, indent=2)
    logger.info("Thresholds saved to %s", path)


def load_thresholds(
    path: pathlib.Path = _MODELS_DIR / "network_thresholds.json",
) -> dict[str, float]:
    with open(path) as f:
        return json.load(f)
