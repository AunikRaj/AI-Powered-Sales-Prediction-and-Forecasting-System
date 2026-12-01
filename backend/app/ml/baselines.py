"""Naive and Seasonal Naive forecasting baselines."""

from __future__ import annotations

from typing import Any, Dict, List
import numpy as np


def forecast_naive(train_values: np.ndarray, horizon: int) -> Dict[str, Any]:
    """Repeat the last observed value across the forecast horizon."""
    if len(train_values) == 0:
        raise ValueError("Cannot run Naive baseline on empty series.")
    last_val = float(train_values[-1])
    preds = np.full(shape=horizon, fill_value=max(0.0, last_val), dtype=float)

    # Empirical residual std from 1-step naive differences
    if len(train_values) >= 2:
        diffs = np.diff(train_values)
        sigma = float(np.std(diffs, ddof=1)) if len(diffs) > 1 else float(np.abs(diffs[0]))
    else:
        sigma = 0.0

    steps = np.arange(1, horizon + 1, dtype=float)
    half_width = 1.96 * sigma * np.sqrt(steps)
    return {
        "predictions": preds.tolist(),
        "ci_lower": np.maximum(0.0, preds - half_width).tolist(),
        "ci_upper": (preds + half_width).tolist(),
        "model_params": {"strategy": "last_observed_value", "last_value": round(last_val, 2)},
    }


def forecast_seasonal_naive(
    train_values: np.ndarray, horizon: int, season_length: int = 12
) -> Dict[str, Any]:
    """Repeat the observed values from the previous seasonal cycle (12 months prior)."""
    n = len(train_values)
    if n == 0:
        raise ValueError("Cannot run Seasonal Naive baseline on empty series.")

    if n < season_length:
        return forecast_naive(train_values, horizon)

    preds: List[float] = []
    for h in range(horizon):
        idx = n - season_length + (h % season_length)
        preds.append(max(0.0, float(train_values[idx])))

    # In-sample seasonal residuals: y[t] - y[t - season_length]
    if n > season_length:
        seas_diffs = train_values[season_length:] - train_values[:-season_length]
        sigma = float(np.std(seas_diffs, ddof=1)) if len(seas_diffs) > 1 else float(np.abs(seas_diffs[0]))
    else:
        sigma = float(np.std(train_values, ddof=1))

    preds_arr = np.array(preds, dtype=float)
    cycle_step = np.floor(np.arange(horizon) / season_length) + 1.0
    half_width = 1.96 * sigma * np.sqrt(cycle_step)

    return {
        "predictions": preds_arr.tolist(),
        "ci_lower": np.maximum(0.0, preds_arr - half_width).tolist(),
        "ci_upper": (preds_arr + half_width).tolist(),
        "model_params": {"strategy": "seasonal_lag_12", "season_length": season_length},
    }
