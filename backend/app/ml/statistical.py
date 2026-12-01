"""Statistical time-series models: SARIMA/ARIMA and Holt-Winters Exponential Smoothing."""

from __future__ import annotations

import warnings
from typing import Any, Dict, List, Tuple

import numpy as np
import pandas as pd
from statsmodels.tools.sm_exceptions import ConvergenceWarning
from statsmodels.tsa.holtwinters import ExponentialSmoothing
from statsmodels.tsa.statespace.sarimax import SARIMAX


def _fit_and_forecast_sarima_spec(
    values: np.ndarray,
    order: Tuple[int, int, int],
    seasonal_order: Tuple[int, int, int, int],
    horizon: int,
    enforce_constraints: bool = False,
) -> Tuple[Any, np.ndarray, np.ndarray, np.ndarray]:
    """Fit a single SARIMAX specification and return model, mean forecast, and 95% bounds."""
    model = SARIMAX(
        values,
        order=order,
        seasonal_order=seasonal_order,
        enforce_stationarity=enforce_constraints,
        enforce_invertibility=enforce_constraints,
    )
    fitted = model.fit(disp=False, maxiter=180)
    fc_obj = fitted.get_forecast(steps=horizon)
    mean_fc = np.maximum(0.0, np.asarray(fc_obj.predicted_mean, dtype=float))
    conf_int = np.asarray(fc_obj.conf_int(alpha=0.05), dtype=float)
    ci_lower = np.maximum(0.0, conf_int[:, 0])
    ci_upper = np.maximum(mean_fc, conf_int[:, 1])
    return fitted, mean_fc, ci_lower, ci_upper


def forecast_sarima(
    train_series: pd.Series,
    horizon: int,
    seasonal_period: int = 12,
) -> Dict[str, Any]:
    """Select SARIMA/ARIMA model within uniform differencing family by AIC (no leakage)."""
    values = train_series.astype(float).values
    n = len(values)
    if n < 8:
        raise ValueError("SARIMA requires at least 8 monthly observations.")

    # Use uniform (d=1, D=1) differencing when >= 24 months so AIC values are strictly comparable
    if n >= 2 * seasonal_period:
        candidates: List[Tuple[Tuple[int, int, int], Tuple[int, int, int, int]]] = [
            ((0, 1, 1), (0, 1, 1, seasonal_period)),
            ((1, 1, 1), (0, 1, 1, seasonal_period)),
            ((0, 1, 1), (1, 1, 0, seasonal_period)),
            ((1, 1, 0), (0, 1, 1, seasonal_period)),
        ]
        enforce_flag = False
    elif n >= seasonal_period + 6:
        candidates = [
            ((0, 1, 1), (1, 0, 0, seasonal_period)),
            ((1, 1, 0), (1, 0, 0, seasonal_period)),
            ((0, 1, 1), (0, 0, 0, 0)),
        ]
        enforce_flag = True
    else:
        candidates = [
            ((0, 1, 1), (0, 0, 0, 0)),
            ((1, 1, 0), (0, 0, 0, 0)),
            ((1, 0, 0), (0, 0, 0, 0)),
        ]
        enforce_flag = True

    best_aic = float("inf")
    best_result: Tuple[Any, np.ndarray, np.ndarray, np.ndarray] | None = None
    best_spec: Tuple[Tuple[int, int, int], Tuple[int, int, int, int]] = candidates[0]

    with warnings.catch_warnings():
        warnings.simplefilter("ignore", category=UserWarning)
        warnings.simplefilter("ignore", category=ConvergenceWarning)
        warnings.simplefilter("ignore", category=RuntimeWarning)

        for order, seasonal_order in candidates:
            try:
                fitted, mean_fc, ci_lower, ci_upper = _fit_and_forecast_sarima_spec(
                    values,
                    order,
                    seasonal_order,
                    horizon=horizon,
                    enforce_constraints=enforce_flag,
                )
                aic_val = float(fitted.aic)
                if (
                    np.isfinite(aic_val)
                    and aic_val < best_aic
                    and np.all(np.isfinite(mean_fc))
                    and np.max(mean_fc) < max(1e7, np.max(values) * 15)
                ):
                    best_aic = aic_val
                    best_result = (fitted, mean_fc, ci_lower, ci_upper)
                    best_spec = (order, seasonal_order)
            except Exception:
                continue

        if best_result is None:
            fitted, mean_fc, ci_lower, ci_upper = _fit_and_forecast_sarima_spec(
                values, (0, 1, 1), (0, 0, 0, 0), horizon=horizon, enforce_constraints=False
            )
            best_spec = ((0, 1, 1), (0, 0, 0, 0))
            best_aic = float(getattr(fitted, "aic", np.nan))
        else:
            fitted, mean_fc, ci_lower, ci_upper = best_result

    return {
        "predictions": mean_fc.tolist(),
        "ci_lower": ci_lower.tolist(),
        "ci_upper": ci_upper.tolist(),
        "model_params": {
            "order": list(best_spec[0]),
            "seasonal_order": list(best_spec[1]),
            "selection_criterion": "uniform_differencing_aic",
            "aic": round(float(best_aic), 2) if np.isfinite(best_aic) else None,
        },
    }


def forecast_holt_winters(
    train_series: pd.Series,
    horizon: int,
    seasonal_period: int = 12,
) -> Dict[str, Any]:
    """Fit Holt-Winters Exponential Smoothing selected via full-cycle internal CV or AICc."""
    values = train_series.astype(float).values
    n = len(values)
    if n < 6:
        raise ValueError("Holt-Winters requires at least 6 monthly observations.")

    positive_only = bool(np.all(values > 0))
    configs: List[Dict[str, Any]] = []

    if n >= 2 * seasonal_period:
        configs.extend(
            [
                {"trend": "add", "damped_trend": True, "seasonal": "add", "seasonal_periods": seasonal_period},
                {"trend": "add", "damped_trend": False, "seasonal": "add", "seasonal_periods": seasonal_period},
                {"trend": None, "damped_trend": False, "seasonal": "add", "seasonal_periods": seasonal_period},
            ]
        )
        if positive_only:
            configs.extend(
                [
                    {"trend": "add", "damped_trend": True, "seasonal": "mul", "seasonal_periods": seasonal_period},
                    {"trend": "add", "damped_trend": False, "seasonal": "mul", "seasonal_periods": seasonal_period},
                    {"trend": None, "damped_trend": False, "seasonal": "mul", "seasonal_periods": seasonal_period},
                ]
            )
    else:
        configs.extend(
            [
                {"trend": "add", "damped_trend": True, "seasonal": None, "seasonal_periods": None},
                {"trend": "add", "damped_trend": False, "seasonal": None, "seasonal_periods": None},
            ]
        )

    best_cfg: Dict[str, Any] = configs[0]
    best_score = float("inf")
    selection_criterion = "aicc"

    with warnings.catch_warnings():
        warnings.simplefilter("ignore")

        # Require a full 12-month seasonal cycle in internal validation so all months are represented
        if n >= 3 * seasonal_period:
            selection_criterion = "internal_12m_cycle_cv_rmse"
            sub_train = values[:-seasonal_period]
            sub_val = values[-seasonal_period:]
            for cfg in configs:
                try:
                    sub_pos = bool(np.all(sub_train > 0))
                    if cfg["seasonal"] == "mul" and not sub_pos:
                        continue
                    sub_fit = ExponentialSmoothing(
                        sub_train,
                        trend=cfg["trend"],
                        damped_trend=cfg["damped_trend"],
                        seasonal=cfg["seasonal"],
                        seasonal_periods=cfg["seasonal_periods"],
                        initialization_method="estimated",
                    ).fit(optimized=True, remove_bias=True)
                    sub_fc = np.maximum(0.0, np.asarray(sub_fit.forecast(seasonal_period), dtype=float))
                    if np.all(np.isfinite(sub_fc)):
                        val_rmse = float(np.sqrt(np.mean((sub_val - sub_fc) ** 2)))
                        if val_rmse < best_score:
                            best_score = val_rmse
                            best_cfg = cfg
                except Exception:
                    continue
        else:
            for cfg in configs:
                try:
                    fit = ExponentialSmoothing(
                        values,
                        trend=cfg["trend"],
                        damped_trend=cfg["damped_trend"],
                        seasonal=cfg["seasonal"],
                        seasonal_periods=cfg["seasonal_periods"],
                        initialization_method="estimated",
                    ).fit(optimized=True, remove_bias=True)
                    score = float(getattr(fit, "aicc", np.nan))
                    if not np.isfinite(score):
                        score = float(getattr(fit, "aic", np.inf))
                    if np.isfinite(score) and score < best_score:
                        best_score = score
                        best_cfg = cfg
                except Exception:
                    continue

        best_fit = None
        ordered_cfgs = [best_cfg] + [c for c in configs if c != best_cfg]
        for cfg in ordered_cfgs:
            try:
                candidate_fit = ExponentialSmoothing(
                    values,
                    trend=cfg["trend"],
                    damped_trend=cfg["damped_trend"],
                    seasonal=cfg["seasonal"],
                    seasonal_periods=cfg["seasonal_periods"],
                    initialization_method="estimated",
                ).fit(optimized=True, remove_bias=True)
                fc_test = candidate_fit.forecast(horizon)
                if np.all(np.isfinite(fc_test)):
                    best_fit = candidate_fit
                    best_cfg = cfg
                    break
            except Exception:
                continue

        if best_fit is None:
            best_fit = ExponentialSmoothing(
                values, trend="add", damped_trend=True, initialization_method="estimated"
            ).fit(optimized=True)
            best_cfg = {"trend": "add", "damped_trend": True, "seasonal": None, "seasonal_periods": None}

        preds = np.maximum(0.0, np.asarray(best_fit.forecast(horizon), dtype=float))

        try:
            sims = best_fit.simulate(nsimulations=horizon, repetitions=300, random_errors="bootstrap")
            sim_arr = np.asarray(sims, dtype=float)
            ci_lower = np.maximum(0.0, np.percentile(sim_arr, 2.5, axis=1))
            ci_upper = np.maximum(preds, np.percentile(sim_arr, 97.5, axis=1))
        except Exception:
            resid = np.asarray(best_fit.resid, dtype=float)
            sigma = float(np.std(resid[np.isfinite(resid)], ddof=1)) if len(resid) > 1 else 0.0
            steps = np.sqrt(np.arange(1, horizon + 1, dtype=float))
            half_w = 1.96 * sigma * steps
            ci_lower = np.maximum(0.0, preds - half_w)
            ci_upper = preds + half_w

    aicc_val = float(getattr(best_fit, "aicc", np.nan))
    return {
        "predictions": preds.tolist(),
        "ci_lower": ci_lower.tolist(),
        "ci_upper": ci_upper.tolist(),
        "model_params": {
            "trend": best_cfg["trend"],
            "damped_trend": best_cfg["damped_trend"],
            "seasonal": best_cfg["seasonal"],
            "seasonal_periods": best_cfg["seasonal_periods"],
            "selection_criterion": selection_criterion,
            "aicc": round(aicc_val, 2) if np.isfinite(aicc_val) else None,
        },
    }
