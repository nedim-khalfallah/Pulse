"""
network/src/calibration.py

Platt scaling calibration for the network pipeline stacked ensemble.

Public API
----------
PlattCalibrator
    .fit(meta_learner, X_val_meta, y_val)
    .predict_proba(X_meta) → np.ndarray
    .save(path) / .load(path)

reliability_diagram(calibrator, X_val_meta, y_val, class_names, out_path)
"""
from __future__ import annotations

import logging
import pathlib
from typing import Optional

import joblib
import matplotlib.pyplot as plt
import numpy as np
from sklearn.calibration import CalibratedClassifierCV, calibration_curve

logger = logging.getLogger(__name__)

_ML_V3_ROOT  = pathlib.Path(__file__).resolve().parents[2]
_MODELS_DIR  = _ML_V3_ROOT / "models" / "network"
_OUTPUTS_DIR = _ML_V3_ROOT / "outputs" / "network"


class PlattCalibrator:
    """
    Platt scaling (sigmoid calibration) for the network meta-learner.

    Fitted on the validation set (held out from training and test).
    Wraps sklearn's CalibratedClassifierCV with cv='prefit' so it
    fits only the sigmoid layer without re-training the base model.

    Usage
    -----
    >>> cal = PlattCalibrator()
    >>> cal.fit(meta_learner, X_val_meta, y_val)
    >>> proba = cal.predict_proba(X_test_meta)   # shape (n, n_classes)
    """

    def __init__(self):
        self._calibrator: Optional[CalibratedClassifierCV] = None
        self.classes_: Optional[np.ndarray] = None

    def fit(
        self,
        meta_learner,
        X_val_meta: np.ndarray,
        y_val: np.ndarray,
    ) -> "PlattCalibrator":
        """
        Fit Platt scaling on the validation set.

        Parameters
        ----------
        meta_learner : fitted NetworkMetaLearner instance
        X_val_meta   : meta-feature matrix for the validation split
        y_val        : integer-encoded ground-truth labels for validation split
        """
        logger.info(
            "PlattCalibrator: fitting on %d validation samples", len(y_val)
        )
        # CalibratedClassifierCV(cv='prefit') wraps an already-fitted estimator
        # and fits only the calibration layer on (X_val_meta, y_val)
        self._calibrator = CalibratedClassifierCV(
            estimator=meta_learner.model,
            method="sigmoid",
            cv="prefit",
        )
        self._calibrator.fit(X_val_meta, y_val)
        self.classes_ = self._calibrator.classes_
        logger.info("Calibration complete. Classes: %s", self.classes_)
        return self

    def predict_proba(self, X_meta: np.ndarray) -> np.ndarray:
        """
        Return calibrated probability matrix, shape (n_samples, n_classes).
        Values represent genuine probability estimates (sum to 1.0 per row).
        """
        if self._calibrator is None:
            raise RuntimeError("PlattCalibrator not fitted. Call .fit() first.")
        return self._calibrator.predict_proba(X_meta)

    def predict(self, X_meta: np.ndarray) -> np.ndarray:
        return self.classes_[np.argmax(self.predict_proba(X_meta), axis=1)]

    def save(self, path: pathlib.Path = _MODELS_DIR / "network_calibrator.joblib") -> None:
        path = pathlib.Path(path)
        path.parent.mkdir(parents=True, exist_ok=True)
        joblib.dump(self, path)
        logger.info("PlattCalibrator saved to %s", path)

    @classmethod
    def load(cls, path: pathlib.Path = _MODELS_DIR / "network_calibrator.joblib") -> "PlattCalibrator":
        obj = joblib.load(path)
        logger.info("PlattCalibrator loaded from %s", path)
        return obj


def reliability_diagram(
    calibrator: PlattCalibrator,
    X_val_meta: np.ndarray,
    y_val: np.ndarray,
    class_names: list[str],
    out_path: pathlib.Path = _OUTPUTS_DIR / "reliability_diagram.png",
    n_bins: int = 10,
) -> None:
    """
    Plot per-class calibration curves (fraction of positives vs mean
    predicted probability) and save to out_path.

    A well-calibrated model produces a diagonal line.
    Deviations indicate over-confidence (curve below diagonal) or
    under-confidence (curve above diagonal).
    """
    proba = calibrator.predict_proba(X_val_meta)   # (n, n_classes)
    n_classes = len(class_names)
    ncols = min(4, n_classes)
    nrows = (n_classes + ncols - 1) // ncols

    fig, axes = plt.subplots(nrows, ncols, figsize=(5 * ncols, 4 * nrows))
    axes = np.array(axes).flatten() if n_classes > 1 else [axes]

    for i, (cls_name, ax) in enumerate(zip(class_names, axes)):
        y_binary = (y_val == i).astype(int)
        prob_pos  = proba[:, i]
        frac_pos, mean_prob = calibration_curve(
            y_binary, prob_pos, n_bins=n_bins, strategy="uniform"
        )
        ax.plot(mean_prob, frac_pos, "s-", label="Calibrated")
        ax.plot([0, 1], [0, 1], "k--", label="Ideal")
        ax.set_title(cls_name, fontsize=10)
        ax.set_xlabel("Mean predicted probability")
        ax.set_ylabel("Fraction of positives")
        ax.set_xlim(0, 1)
        ax.set_ylim(0, 1)
        ax.legend(fontsize=8)

    # Hide unused axes
    for ax in axes[n_classes:]:
        ax.set_visible(False)

    fig.suptitle("Network Pipeline V3 — Calibration Reliability Diagrams", fontsize=13)
    fig.tight_layout()
    out_path = pathlib.Path(out_path)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    fig.savefig(out_path, dpi=150, bbox_inches="tight")
    plt.close(fig)
    logger.info("Reliability diagram saved to %s", out_path)
