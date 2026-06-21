"""
host/src/balancing.py

Stage-1: RandomUnderSampler to balance Benign vs Malicious.
Stage-2: SMOTE with per-class targets on malicious-only events.
"""
from __future__ import annotations

import logging
from typing import Optional

import numpy as np
import pandas as pd

logger = logging.getLogger(__name__)

_STAGE2_CLASS_TARGETS: dict[str, int] = {
    "CredentialDumping": 5_000,
    "ProcessInjection":  5_000,
    "LateralMovement":   5_000,
    "Execution":         5_000,
    "DefenseEvasion":    5_000,
    "Persistence":       5_000,
    "Ransomware":        5_000,
    "PrivilegeEscalation": 5_000,
    "DataStaging":       5_000,
    "Exfiltration":      5_000,
}


class HostStage1Balancer:
    """
    Balances the binary Benign/Malicious dataset for Stage-1 training.
    Uses RandomUnderSampler on the majority class (usually Benign).
    """

    def __init__(self, random_state: int = 42):
        self.random_state = random_state

    def fit_resample(
        self,
        X: pd.DataFrame,
        y_binary: pd.Series,
    ) -> tuple[pd.DataFrame, pd.Series]:
        from imblearn.under_sampling import RandomUnderSampler

        rus = RandomUnderSampler(random_state=self.random_state)
        X_res, y_res = rus.fit_resample(X, y_binary)
        X_res = pd.DataFrame(X_res, columns=X.columns)
        logger.info(
            "Stage-1 balanced: %s",
            pd.Series(y_res).value_counts().to_dict(),
        )
        return X_res, pd.Series(y_res, name=y_binary.name)


class HostStage2Balancer:
    """
    Balances the malicious-only multi-class dataset for Stage-2 training.
    Uses SMOTE with per-class targets. Classes with fewer than k_neighbors+1
    samples are upsampled to target first via RandomOverSampler.
    """

    def __init__(
        self,
        class_targets: dict[str, int] = _STAGE2_CLASS_TARGETS,
        k_neighbors: int = 5,
        random_state: int = 42,
    ):
        self.class_targets = class_targets
        self.k_neighbors   = k_neighbors
        self.random_state  = random_state

    def fit_resample(
        self,
        X: pd.DataFrame,
        y: np.ndarray,
        class_names: list[str],
    ) -> tuple[pd.DataFrame, np.ndarray]:
        from imblearn.over_sampling  import SMOTE, RandomOverSampler
        from imblearn.under_sampling import RandomUnderSampler

        # Build sampling_strategy dict (encoded int → target count)
        counts = pd.Series(y).value_counts().to_dict()
        logger.info("Stage-2 before balancing: %s", counts)

        # Map class names → encoded ints
        name_to_int = {name: i for i, name in enumerate(class_names)}

        # First pass: RandomOverSampler to bring tiny classes up to k_neighbors+2
        min_smote = self.k_neighbors + 2
        ros_strat = {
            name_to_int[name]: max(min_smote, cnt)
            for name, cnt in counts.items()
            if name in name_to_int and cnt < min_smote
        }
        X_arr = X.values
        if ros_strat:
            ros = RandomOverSampler(sampling_strategy=ros_strat,
                                    random_state=self.random_state)
            X_arr, y = ros.fit_resample(X_arr, y)

        # Build SMOTE targets
        smote_strat = {}
        for name, target in self.class_targets.items():
            if name not in name_to_int:
                continue
            enc = name_to_int[name]
            current = int(pd.Series(y).value_counts().get(enc, 0))
            if current < target:
                smote_strat[enc] = target

        if smote_strat:
            smote = SMOTE(
                sampling_strategy=smote_strat,
                k_neighbors=self.k_neighbors,
                random_state=self.random_state,
            )
            X_arr, y = smote.fit_resample(X_arr, y)

        # Undersample to cap at target
        rus_strat = {}
        for name, target in self.class_targets.items():
            if name not in name_to_int:
                continue
            enc = name_to_int[name]
            current = int(pd.Series(y).value_counts().get(enc, 0))
            if current > target:
                rus_strat[enc] = target

        if rus_strat:
            rus = RandomUnderSampler(sampling_strategy=rus_strat,
                                     random_state=self.random_state)
            X_arr, y = rus.fit_resample(X_arr, y)

        X_res = pd.DataFrame(X_arr, columns=X.columns)
        logger.info(
            "Stage-2 after balancing: %s",
            pd.Series(y).value_counts().to_dict(),
        )
        return X_res, y
