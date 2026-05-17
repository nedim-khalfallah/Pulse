"""
host/src/threshold.py

Stage-1: Binary threshold search (maximise F1 on validation set).
Stage-2: Per-class threshold search using PR-curve F1-maximisation.
"""
from __future__ import annotations
import json, logging, pathlib
from typing import Optional
import numpy as np
import pandas as pd
import matplotlib; matplotlib.use("Agg")
import matplotlib.pyplot as plt
from sklearn.metrics import precision_recall_curve, f1_score

logger = logging.getLogger(__name__)


# ── Stage-1 binary threshold ──────────────────────────────────────────────────

def find_binary_threshold(
    y_true: np.ndarray,
    proba_malicious: np.ndarray,
    beta: float = 1.0,
) -> float:
    """
    Sweep probability thresholds and return the one that maximises F-beta
    for the malicious class on the validation set.
    """
    precision, recall, thresholds = precision_recall_curve(y_true, proba_malicious)
    f_beta = ((1 + beta**2) * precision * recall) / \
             (beta**2 * precision + recall + 1e-9)
    best_idx = int(np.argmax(f_beta[:-1]))
    best_thr = float(thresholds[best_idx])
    logger.info(
        "Stage-1 threshold: %.4f  (precision=%.3f  recall=%.3f  F%.1f=%.3f)",
        best_thr, precision[best_idx], recall[best_idx], beta, f_beta[best_idx],
    )
    return best_thr


# ── Stage-2 per-class thresholds ─────────────────────────────────────────────

def find_per_class_thresholds(
    y_true: np.ndarray,
    proba: np.ndarray,
    class_names: list[str],
    min_threshold: float = 0.25,
) -> dict[str, float]:
    """
    For each class, sweep its probability column and return the threshold
    that maximises F1 on the validation set.

    Parameters
    ----------
    min_threshold : float
        Floor applied after PR-curve optimisation.  Prevents low-support
        classes from receiving absurdly low thresholds (e.g. 0.12) that
        cause them to absorb predictions from every other class, destroying
        precision.  Default 0.25 is a conservative floor.
    """
    thresholds: dict[str, float] = {}

    for i, name in enumerate(class_names):
        binary = (y_true == i).astype(int)
        if binary.sum() == 0:
            thresholds[name] = max(0.5, min_threshold)
            continue
        precision, recall, thr_vals = precision_recall_curve(binary, proba[:, i])
        f1_vals = 2 * precision * recall / (precision + recall + 1e-9)
        best_idx = int(np.argmax(f1_vals[:-1]))
        raw_thr  = float(thr_vals[best_idx])
        final    = max(raw_thr, min_threshold)
        thresholds[name] = final
        logger.info(
            "  %s  raw=%.4f  final=%.4f  F1=%.3f",
            name, raw_thr, final, f1_vals[best_idx],
        )

    return thresholds


def apply_thresholds(
    proba: np.ndarray,
    thresholds: dict[str, float],
    class_names: list[str],
) -> np.ndarray:
    """
    Apply per-class thresholds.  For each sample, pick the class with
    the highest (proba - threshold); if all are negative, pick argmax.
    """
    thr_arr = np.array([thresholds.get(n, 0.5) for n in class_names])
    adjusted = proba - thr_arr
    pred = adjusted.argmax(axis=1)
    # Fall back to argmax for samples where all adjusted are negative
    no_winner = (adjusted.max(axis=1) < 0)
    pred[no_winner] = proba[no_winner].argmax(axis=1)
    return pred


def save_thresholds(thresholds: dict[str, float], path: pathlib.Path) -> None:
    with open(path, "w") as f:
        json.dump(thresholds, f, indent=2)
    logger.info("Thresholds saved → %s", path)


def load_thresholds(path: pathlib.Path) -> dict[str, float]:
    with open(path) as f:
        return json.load(f)
