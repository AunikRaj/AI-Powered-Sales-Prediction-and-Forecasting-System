"""In-memory state container and cache for validated dataset and trained ML evaluations."""

from __future__ import annotations

import threading
from typing import Any, Dict, Optional, Tuple

from app.core.config import DEFAULT_TEST_MONTHS
from app.data.features import aggregate_monthly
from app.data.loader import LoadedDataset, filter_transactions, load_and_validate_dataset
from app.ml.evaluator import train_and_evaluate_all_models


class SalesIQState:
    """Thread-safe application state holding cleaned dataset and cached ML model runs."""

    def __init__(self) -> None:
        self._lock = threading.RLock()
        self.deduplicate_near_duplicates: bool = False
        self.test_months: int = DEFAULT_TEST_MONTHS
        self.dataset: Optional[LoadedDataset] = None
        self.evaluation_cache: Dict[Tuple[str, str, int, bool], Dict[str, Any]] = {}

    def initialize(self) -> None:
        """Load dataset and pre-compute default global model evaluation."""
        with self._lock:
            self.dataset = load_and_validate_dataset(
                deduplicate_near_duplicates=self.deduplicate_near_duplicates
            )
            self.evaluation_cache.clear()
            self.get_or_train_evaluation(
                region=None,
                sub_category=None,
                test_months=self.test_months,
                force_retrain=True,
            )

    def get_dataset(self) -> LoadedDataset:
        """Return currently loaded dataset, initializing lazily if necessary."""
        with self._lock:
            if self.dataset is None:
                self.dataset = load_and_validate_dataset(
                    deduplicate_near_duplicates=self.deduplicate_near_duplicates
                )
            return self.dataset

    def update_settings(
        self, deduplicate_near_duplicates: bool, test_months: int
    ) -> Dict[str, Any]:
        """Reload dataset if deduplication rule changed and retrain models."""
        with self._lock:
            reload_needed = (
                self.dataset is None
                or deduplicate_near_duplicates != self.deduplicate_near_duplicates
            )
            self.deduplicate_near_duplicates = deduplicate_near_duplicates
            self.test_months = test_months
            if reload_needed:
                self.dataset = load_and_validate_dataset(
                    deduplicate_near_duplicates=self.deduplicate_near_duplicates
                )
            self.evaluation_cache.clear()
            return self.get_or_train_evaluation(
                region=None,
                sub_category=None,
                test_months=self.test_months,
                force_retrain=True,
            )

    def get_scoped_monthly(
        self, region: Optional[str] = None, sub_category: Optional[str] = None
    ):
        """Return continuous monthly aggregation for optional region/sub-category scope."""
        ds = self.get_dataset()
        filtered = filter_transactions(ds.df, region=region, sub_category=sub_category)
        if filtered.empty:
            raise ValueError("No records match the selected Region and Sub-Category filters.")
        # Always span the dataset's full 48-month calendar window so seasonal lags align cleanly
        min_dt = ds.df["Order Date"].min()
        max_dt = ds.df["Order Date"].max()
        return aggregate_monthly(filtered, start_date=min_dt, end_date=max_dt)

    def get_or_train_evaluation(
        self,
        region: Optional[str] = None,
        sub_category: Optional[str] = None,
        test_months: Optional[int] = None,
        force_retrain: bool = False,
    ) -> Dict[str, Any]:
        """Fetch cached model evaluation for scope or run full chronological training."""
        with self._lock:
            tm = test_months or self.test_months
            reg_key = (region or "All").strip()
            sub_key = (sub_category or "All").strip()
            cache_key = (reg_key.lower(), sub_key.lower(), tm, self.deduplicate_near_duplicates)
            if not force_retrain and cache_key in self.evaluation_cache:
                return self.evaluation_cache[cache_key]

            monthly_df = self.get_scoped_monthly(
                region=None if reg_key.lower() == "all" else reg_key,
                sub_category=None if sub_key.lower() == "all" else sub_key,
            )
            scope_label = f"Region: {reg_key} | Sub-Category: {sub_key}"
            result = train_and_evaluate_all_models(
                monthly_df=monthly_df,
                requested_test_months=tm,
                scope_label=scope_label,
            )
            self.evaluation_cache[cache_key] = result
            return result


app_state = SalesIQState()
