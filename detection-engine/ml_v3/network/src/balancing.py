"""
network/src/balancing.py

SMOTE-Tomek class balancing for the network pipeline.

Public API
----------
SmoteTomekBalancer(max_samples_per_class, per_class_overrides, random_state)
    .fit_resample(X, y) → (X_res, y_res)

compute_class_weights(y) → dict[int, float]

Design notes
------------
The raw dataset has severe imbalance:
  - Majority classes (Benign, DoS, DDoS): 300K–700K rows
  - Minority classes (SQLInjection, Infiltration): ~100–300 rows combined

Strategy:
  1. Under-sample majority classes to max_samples_per_class (default 30K)
     using RandomUnderSampler.
  2. Over-sample minority classes toward their per-class target using SMOTE.
  3. Apply Tomek link cleaning to remove borderline noisy samples.

Per-class defaults (can be overridden via per_class_overrides):
  Most classes       → 30_000
  SQLInjection       → 10_000  (very few real examples; limit synthetic variance)
  Infiltration       → 5_000
  Fuzzing            → 20_000

IMPORTANT: fit_resample() must ONLY be called on the training split.
           Validation and test splits must never be resampled.
"""
from __future__ import annotations

import logging
from typing import Optional

import numpy as np
import pandas as pd
from imblearn.combine import SMOTETomek
from imblearn.over_sampling import SMOTE
from imblearn.under_sampling import RandomUnderSampler
from sklearn.utils.class_weight import compute_class_weight

logger = logging.getLogger(__name__)

# Default per-class sample targets
_DEFAULT_TARGETS: dict[str, int] = {
    "Benign":       30_000,
    "DoS":          30_000,
    "DDoS":         30_000,
    "PortScan":     30_000,
    "BruteForce":   30_000,
    "Botnet":       30_000,
    "WebAttack":    30_000,
    "Exploits":     30_000,
    "Fuzzing":      20_000,
    "SQLInjection": 10_000,
    "Infiltration":  5_000,
}


class SmoteTomekBalancer:
    """
    sklearn-compatible resampler combining RandomUnderSampler + SMOTE + Tomek.

    Parameters
    ----------
    max_samples_per_class : int
        Upper cap applied to majority classes during under-sampling.
        Default 30_000.
    per_class_overrides : dict, optional
        Maps class label (int, as encoded by LabelEncoder) → target sample count.
        Overrides the default target for that class.
        Obtain encoded labels from the fitted LabelEncoder.
    label_encoder : fitted sklearn LabelEncoder, optional
        Used to look up human-readable class names for per-class defaults.
        If None, uses integer class keys in per_class_overrides only.
    random_state : int
        Seed for reproducibility.
    """

    def __init__(
        self,
        max_samples_per_class: int = 30_000,
        per_class_overrides: Optional[dict[int, int]] = None,
        label_encoder=None,
        random_state: int = 42,
    ):
        self.max_samples_per_class = max_samples_per_class
        self.per_class_overrides   = per_class_overrides or {}
        self.label_encoder         = label_encoder
        self.random_state          = random_state

    def _build_sampling_strategy(
        self, y: np.ndarray
    ) -> tuple[dict[int, int], dict[int, int]]:
        """
        Returns (under_strategy, over_strategy) dicts for imbalanced-learn.
        under_strategy: class → target count for majority classes
        over_strategy : class → target count for minority classes
        """
        classes, counts = np.unique(y, return_counts=True)
        class_counts    = dict(zip(classes, counts))
        le              = self.label_encoder

        under_strategy: dict[int, int] = {}
        over_strategy:  dict[int, int] = {}

        for cls, cnt in class_counts.items():
            # Determine target for this class
            if cls in self.per_class_overrides:
                target = self.per_class_overrides[cls]
            elif le is not None:
                # Look up by human-readable name
                name = le.inverse_transform([cls])[0]
                target = _DEFAULT_TARGETS.get(name, self.max_samples_per_class)
            else:
                target = self.max_samples_per_class

            target = min(target, self.max_samples_per_class)

            if cnt > target:
                under_strategy[cls] = target
            elif cnt < target and cnt >= 2:   # SMOTE needs ≥ 2 neighbours
                over_strategy[cls] = target
            # else: cnt == target or cnt < 2 → leave as-is

        return under_strategy, over_strategy

    def fit_resample(
        self,
        X: pd.DataFrame | np.ndarray,
        y: pd.Series | np.ndarray,
    ) -> tuple[pd.DataFrame, pd.Series]:
        """
        Resample the training set.

        Parameters
        ----------
        X : feature matrix (train split only)
        y : integer-encoded label vector (train split only)

        Returns
        -------
        X_resampled, y_resampled
        """
        X_arr = X.values if isinstance(X, pd.DataFrame) else X
        y_arr = y.values if isinstance(y, pd.Series)    else y
        cols  = X.columns.tolist() if isinstance(X, pd.DataFrame) else None

        under_strategy, over_strategy = self._build_sampling_strategy(y_arr)

        logger.info(
            "SmoteTomekBalancer: under-sampling %d classes, over-sampling %d classes",
            len(under_strategy), len(over_strategy),
        )

        # Step 1: Under-sample majority classes
        if under_strategy:
            rus = RandomUnderSampler(
                sampling_strategy=under_strategy,
                random_state=self.random_state,
            )
            X_arr, y_arr = rus.fit_resample(X_arr, y_arr)
            logger.info("After under-sampling: %d rows", len(y_arr))

        # Step 2: SMOTE over-sampling for minority classes
        if over_strategy:
            # Determine minimum k_neighbors across minority classes
            classes, counts = np.unique(y_arr, return_counts=True)
            min_minority = min(
                cnt for cls, cnt in zip(classes, counts) if cls in over_strategy
            )
            k = min(5, max(1, min_minority - 1))
            smote = SMOTE(
                sampling_strategy=over_strategy,
                k_neighbors=k,
                random_state=self.random_state,
            )
            X_arr, y_arr = smote.fit_resample(X_arr, y_arr)
            logger.info("After SMOTE: %d rows", len(y_arr))

        # Step 3: Tomek link cleaning (removes borderline noisy pairs)
        smt = SMOTETomek(
            smote=SMOTE(random_state=self.random_state),
            random_state=self.random_state,
            tomek=None,   # use default TomekLinks
        )
        # Tomek only — run on already-balanced data
        # We call the underlying tomek directly for efficiency
        try:
            from imblearn.under_sampling import TomekLinks
            tk = TomekLinks()
            X_arr, y_arr = tk.fit_resample(X_arr, y_arr)
            logger.info("After Tomek cleaning: %d rows", len(y_arr))
        except Exception as e:
            logger.warning("Tomek link step failed (%s) — skipping", e)

        # Log final distribution
        classes_f, counts_f = np.unique(y_arr, return_counts=True)
        dist = dict(zip(classes_f.tolist(), counts_f.tolist()))
        logger.info("Final class distribution: %s", dist)

        if cols is not None:
            return pd.DataFrame(X_arr, columns=cols), pd.Series(y_arr, name="label")
        return X_arr, y_arr


def compute_class_weights(y: pd.Series | np.ndarray) -> dict[int, float]:
    """
    Compute inverse-frequency class weights for use in model constructors.

    Returns a dict {class_int: weight} compatible with sklearn's class_weight
    parameter and XGBoost's sample_weight.
    """
    y_arr = y.values if isinstance(y, pd.Series) else y
    classes = np.unique(y_arr)
    weights = compute_class_weight(
        class_weight="balanced",
        classes=classes,
        y=y_arr,
    )
    return dict(zip(classes.tolist(), weights.tolist()))
