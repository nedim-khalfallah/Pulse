"""
host/src/calibration.py — Platt scaling for both pipeline stages.
"""
from __future__ import annotations
import logging, pathlib
import numpy as np
import joblib
from sklearn.calibration import CalibratedClassifierCV

logger = logging.getLogger(__name__)


class PlattCalibrator:
    """
    Wraps an already-fitted estimator with Platt scaling (sigmoid).
    Call fit() on a held-out validation set.
    """

    def __init__(self):
        self._cal = None

    def fit(self, base_estimator, X_val, y_val) -> "PlattCalibrator":
        self._cal = CalibratedClassifierCV(
            estimator=base_estimator, cv="prefit", method="sigmoid"
        )
        self._cal.fit(X_val, y_val)
        return self

    def predict_proba(self, X) -> np.ndarray:
        if self._cal is None:
            raise RuntimeError("Call fit() before predict_proba().")
        return self._cal.predict_proba(X)

    def save(self, path: pathlib.Path) -> None:
        joblib.dump(self, path)
        logger.info("PlattCalibrator saved → %s", path)

    @classmethod
    def load(cls, path: pathlib.Path) -> "PlattCalibrator":
        return joblib.load(path)
