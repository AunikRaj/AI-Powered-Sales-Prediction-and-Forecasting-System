"""Chronological model training, leak-free validation, residual diagnostics, and future forecasting."""

from __future__ import annotations

from typing import Any, Dict, List, Optional

import numpy as np
import pandas as pd
from statsmodels.stats.stattools import durbin_watson

from app.data.features import analyze_time_series_diagnostics
from app.ml.baselines import forecast_naive, forecast_seasonal_naive
from app.ml.statistical import forecast_holt_winters, forecast_sarima
from app.ml.tree_models import forecast_random_forest, forecast_xgboost


MODEL_METADATA: Dict[str, Dict[str, str]] = {
    "sarima": {
        "name": "ARIMA / SARIMA",
        "family": "Statistical (Box-Jenkins)",
        "interval_support": "Exact parametric 95% state-space confidence intervals",
    },
    "holt_winters": {
        "name": "Holt-Winters ES",
        "family": "Statistical (Exponential Smoothing)",
        "interval_support": "Simulated bootstrap 95% prediction intervals",
    },
    "random_forest": {
        "name": "Random Forest",
        "family": "Machine Learning (Ensemble Trees)",
        "interval_support": "Empirical residual-scaled 95% bands (non-parametric)",
    },
    "xgboost": {
        "name": "XGBoost Regressor",
        "family": "Machine Learning (Gradient Boosting)",
        "interval_support": "Empirical residual-scaled 95% bands (non-parametric)",
    },
    "seasonal_naive": {
        "name": "Seasonal Naive (Baseline)",
        "family": "Baseline (12-Month Cycle)",
        "interval_support": "Empirical seasonal-difference 95% bands",
    },
    "naive": {
        "name": "Naive Last-Value (Baseline)",
        "family": "Baseline (Random Walk)",
        "interval_support": "Empirical 1-step difference 95% bands",
    },
}


def compute_regression_metrics(
    actual: np.ndarray, predicted: np.ndarray
) -> Dict[str, Any]:
    """Calculate MAE, RMSE, zero-safe MAPE, sMAPE, and R²."""
    y_true = np.asarray(actual, dtype=float)
    y_pred = np.asarray(predicted, dtype=float)

    errors = y_true - y_pred
    abs_errors = np.abs(errors)
    mae = float(np.mean(abs_errors))
    rmse = float(np.sqrt(np.mean(errors ** 2)))

    nonzero_mask = y_true != 0
    zero_count = int((~nonzero_mask).sum())
    if nonzero_mask.any():
        mape: Optional[float] = float(
            np.mean(abs_errors[nonzero_mask] / np.abs(y_true[nonzero_mask])) * 100.0
        )
    else:
        mape = None

    denom = np.abs(y_true) + np.abs(y_pred)
    smape_mask = denom > 0
    smape = (
        float(np.mean((2.0 * abs_errors[smape_mask]) / denom[smape_mask]) * 100.0)
        if smape_mask.any()
        else 0.0
    )

    ss_res = float(np.sum(errors ** 2))
    ss_tot = float(np.sum((y_true - np.mean(y_true)) ** 2))
    r2: Optional[float] = float(1.0 - (ss_res / ss_tot)) if len(y_true) >= 2 and ss_tot > 0 else None

    return {
        "mae": round(mae, 2),
        "rmse": round(rmse, 2),
        "mape": round(mape, 2) if mape is not None else None,
        "smape": round(smape, 2),
        "r2": round(r2, 4) if r2 is not None else None,
        "zero_actuals_excluded": zero_count,
    }


def _compute_residuals_payload(
    dates: List[str], actual: np.ndarray, predicted: np.ndarray
) -> Dict[str, Any]:
    """Generate per-period residuals and residual distribution summary."""
    residuals = actual - predicted
    points: List[Dict[str, Any]] = []
    for dt_str, act, pred, res in zip(dates, actual, predicted, residuals):
        pct_err = (abs(res) / abs(act) * 100.0) if act != 0 else None
        points.append(
            {
                "year_month": dt_str,
                "actual": round(float(act), 2),
                "predicted": round(float(pred), 2),
                "residual": round(float(res), 2),
                "abs_error": round(float(abs(res)), 2),
                "pct_error": round(float(pct_err), 2) if pct_err is not None else None,
            }
        )

    dw_val = float(durbin_watson(residuals)) if len(residuals) >= 3 and np.std(residuals) > 0 else None
    return {
        "points": points,
        "summary": {
            "mean_bias": round(float(np.mean(residuals)), 2),
            "std_residual": round(float(np.std(residuals, ddof=1)) if len(residuals) > 1 else 0.0, 2),
            "min_residual": round(float(np.min(residuals)), 2),
            "max_residual": round(float(np.max(residuals)), 2),
            "durbin_watson": round(dw_val, 3) if dw_val is not None else None,
        },
    }


def _run_single_model_on_split(
    model_id: str,
    train_monthly: pd.DataFrame,
    future_dates: List[pd.Timestamp],
    test_monthly: Optional[pd.DataFrame] = None,
) -> Dict[str, Any]:
    """Dispatch training and multi-step prediction for a given model_id."""
    horizon = len(future_dates)
    if model_id == "naive":
        return forecast_naive(train_monthly["sales"].values, horizon=horizon)
    if model_id == "seasonal_naive":
        return forecast_seasonal_naive(train_monthly["sales"].values, horizon=horizon, season_length=12)
    if model_id == "sarima":
        return forecast_sarima(train_monthly["sales"], horizon=horizon, seasonal_period=12)
    if model_id == "holt_winters":
        return forecast_holt_winters(train_monthly["sales"], horizon=horizon, seasonal_period=12)
    if model_id == "random_forest":
        return forecast_random_forest(
            train_monthly, future_dates=future_dates, test_monthly=test_monthly, min_history=6
        )
    if model_id == "xgboost":
        return forecast_xgboost(
            train_monthly, future_dates=future_dates, test_monthly=test_monthly, min_history=6
        )
    raise ValueError(f"Unsupported model_id '{model_id}'.")


def train_and_evaluate_all_models(
    monthly_df: pd.DataFrame,
    requested_test_months: int = 12,
    scope_label: str = "All Regions / All Sub-Categories",
) -> Dict[str, Any]:
    """Run strict chronological train/test evaluation across all 6 models and select the winner."""
    n = len(monthly_df)
    if n < 15:
        raise ValueError(
            f"At least 15 monthly periods are required for chronological train/test modeling; found {n}."
        )

    # Ensure enough training data for seasonal/lag features
    max_test = max(3, n - 12)
    test_months = min(requested_test_months, max_test)
    split_idx = n - test_months

    train_df = monthly_df.iloc[:split_idx].copy().reset_index(drop=True)
    test_df = monthly_df.iloc[split_idx:].copy().reset_index(drop=True)

    test_dates_ts = pd.to_datetime(test_df["date"]).tolist()
    test_dates_str = test_df["year_month"].tolist()
    y_test = test_df["sales"].astype(float).values

    diagnostics = analyze_time_series_diagnostics(monthly_df)

    model_ids = ["sarima", "holt_winters", "random_forest", "xgboost", "seasonal_naive", "naive"]
    leaderboard: List[Dict[str, Any]] = []
    validation_series_by_model: Dict[str, Any] = {}
    residuals_by_model: Dict[str, Any] = {}
    feature_importance_by_model: Dict[str, Any] = {}
    xgboost_shap: List[Dict[str, Any]] = []

    for model_id in model_ids:
        meta = MODEL_METADATA[model_id]
        try:
            out = _run_single_model_on_split(
                model_id=model_id,
                train_monthly=train_df,
                future_dates=test_dates_ts,
                test_monthly=test_df,
            )
            preds = np.asarray(out["predictions"], dtype=float)
            metrics = compute_regression_metrics(y_test, preds)
            resid_payload = _compute_residuals_payload(test_dates_str, y_test, preds)

            leaderboard.append(
                {
                    "model_id": model_id,
                    "model_name": meta["name"],
                    "family": meta["family"],
                    "interval_support": meta["interval_support"],
                    "status": "evaluated",
                    **metrics,
                    "model_params": out.get("model_params", {}),
                }
            )
            validation_series_by_model[model_id] = [
                {
                    "year_month": dt_str,
                    "actual": round(float(act), 2),
                    "predicted": round(float(pred), 2),
                    "ci_lower": round(float(lo), 2),
                    "ci_upper": round(float(hi), 2),
                }
                for dt_str, act, pred, lo, hi in zip(
                    test_dates_str, y_test, preds, out["ci_lower"], out["ci_upper"]
                )
            ]
            residuals_by_model[model_id] = resid_payload

            if "feature_importance" in out:
                feature_importance_by_model[model_id] = out["feature_importance"]
            if model_id == "xgboost" and out.get("shap_summary"):
                xgboost_shap = out["shap_summary"]
        except Exception as exc:
            leaderboard.append(
                {
                    "model_id": model_id,
                    "model_name": meta["name"],
                    "family": meta["family"],
                    "interval_support": meta["interval_support"],
                    "status": "failed",
                    "error": str(exc),
                    "mae": None,
                    "rmse": None,
                    "mape": None,
                    "smape": None,
                    "r2": None,
                    "zero_actuals_excluded": 0,
                    "model_params": {},
                }
            )

    evaluated = [row for row in leaderboard if row["status"] == "evaluated" and row["rmse"] is not None]
    if not evaluated:
        raise RuntimeError("All forecasting models failed during validation.")

    evaluated.sort(key=lambda r: (r["rmse"], r["mae"]))
    best_model = evaluated[0]
    best_id = best_model["model_id"]

    # Assign rank back onto leaderboard sorted by validation RMSE
    rank_map = {row["model_id"]: idx + 1 for idx, row in enumerate(evaluated)}
    for row in leaderboard:
        row["rank"] = rank_map.get(row["model_id"], None)
        row["is_best"] = row["model_id"] == best_id
    leaderboard.sort(key=lambda r: (r["rank"] is None, r["rank"] or 999))

    # Compare best model against Seasonal Naive baseline
    snaive_row = next((r for r in evaluated if r["model_id"] == "seasonal_naive"), None)
    improvement_vs_snaive_pct: Optional[float] = None
    if snaive_row and snaive_row["rmse"] > 0:
        improvement_vs_snaive_pct = round(
            ((snaive_row["rmse"] - best_model["rmse"]) / snaive_row["rmse"]) * 100.0, 2
        )

    # Combined validation chart series across all models for easy overlay
    combined_validation: List[Dict[str, Any]] = []
    for idx, dt_str in enumerate(test_dates_str):
        point: Dict[str, Any] = {
            "year_month": dt_str,
            "actual": round(float(y_test[idx]), 2),
        }
        for row in evaluated:
            mid = row["model_id"]
            point[mid] = validation_series_by_model[mid][idx]["predicted"]
        combined_validation.append(point)

    limitations: List[str] = [
        f"Limited history: Only {n} monthly observations ({n / 12.0:.1f} years) exist, providing just 3 training cycles and 1 validation cycle per calendar month.",
        diagnostics["limitation_note"],
        "No external drivers: Dataset lacks marketing spend, store traffic, macro indicators, or competitor pricing; forecasts extrapolate solely from historical Furniture sales patterns.",
        "Recursive horizon drift: Random Forest and XGBoost use recursive multi-step predictions, so errors in early forecast months propagate into later lag features.",
        "Prediction intervals: SARIMA provides exact Gaussian state-space intervals and Holt-Winters uses bootstrap simulation; tree models provide empirical residual-scaled bands rather than calibrated Bayesian intervals.",
    ]

    return {
        "scope": scope_label,
        "split": {
            "total_months": int(n),
            "train_months": int(len(train_df)),
            "test_months": int(len(test_df)),
            "train_period": f"{train_df['year_month'].iloc[0]} to {train_df['year_month'].iloc[-1]}",
            "test_period": f"{test_df['year_month'].iloc[0]} to {test_df['year_month'].iloc[-1]}",
        },
        "best_model": {
            "model_id": best_id,
            "model_name": best_model["model_name"],
            "family": best_model["family"],
            "rmse": best_model["rmse"],
            "mae": best_model["mae"],
            "mape": best_model["mape"],
            "r2": best_model["r2"],
            "selection_criterion": "Lowest out-of-sample RMSE on chronological test split",
            "rmse_improvement_vs_seasonal_naive_pct": improvement_vs_snaive_pct,
        },
        "leaderboard": leaderboard,
        "validation_comparison": combined_validation,
        "validation_by_model": validation_series_by_model,
        "residuals_by_model": residuals_by_model,
        "feature_importance": feature_importance_by_model,
        "xgboost_shap_summary": xgboost_shap,
        "diagnostics": diagnostics,
        "limitations": limitations,
    }


def generate_future_forecast(
    monthly_df: pd.DataFrame,
    evaluation_result: Dict[str, Any],
    model_id: str = "auto",
    horizon: int = 6,
) -> Dict[str, Any]:
    """Refit selected model (or all models for comparison) on full history and predict future months."""
    resolved_id = (
        evaluation_result["best_model"]["model_id"] if model_id == "auto" else model_id
    )
    if resolved_id not in MODEL_METADATA:
        raise ValueError(f"Unknown model_id '{resolved_id}'.")

    last_date = pd.to_datetime(monthly_df["date"].iloc[-1])
    future_dates = pd.date_range(
        start=last_date + pd.DateOffset(months=1), periods=horizon, freq="MS"
    ).tolist()
    future_ym = [dt.strftime("%Y-%m") for dt in future_dates]

    # Refit selected model on FULL 100% historical monthly data
    primary_out = _run_single_model_on_split(
        model_id=resolved_id,
        train_monthly=monthly_df,
        future_dates=future_dates,
        test_monthly=None,
    )
    preds = np.asarray(primary_out["predictions"], dtype=float)
    ci_lo = np.asarray(primary_out["ci_lower"], dtype=float)
    ci_hi = np.asarray(primary_out["ci_upper"], dtype=float)

    # Also generate comparison trajectories across all evaluated models
    comparison_models: Dict[str, List[float]] = {}
    for row in evaluation_result["leaderboard"]:
        if row["status"] != "evaluated":
            continue
        mid = row["model_id"]
        if mid == resolved_id:
            comparison_models[mid] = [round(float(x), 2) for x in preds]
        else:
            try:
                comp_out = _run_single_model_on_split(
                    model_id=mid,
                    train_monthly=monthly_df,
                    future_dates=future_dates,
                    test_monthly=None,
                )
                comparison_models[mid] = [round(float(x), 2) for x in comp_out["predictions"]]
            except Exception:
                continue

    historical_points = [
        {
            "year_month": str(r["year_month"]),
            "actual_sales": round(float(r["sales"]), 2),
            "forecast_sales": None,
            "ci_lower": None,
            "ci_upper": None,
            "is_forecast": False,
        }
        for _, r in monthly_df.iterrows()
    ]

    # Bridge the last historical point so Recharts draws a continuous line transition
    last_hist_val = round(float(monthly_df["sales"].iloc[-1]), 2)
    forecast_points: List[Dict[str, Any]] = []
    combined_chart: List[Dict[str, Any]] = list(historical_points)
    combined_chart[-1] = {
        **combined_chart[-1],
        "forecast_sales": last_hist_val,
    }

    for idx, ym in enumerate(future_ym):
        val = round(float(preds[idx]), 2)
        lo = round(float(ci_lo[idx]), 2)
        hi = round(float(ci_hi[idx]), 2)
        row_obj: Dict[str, Any] = {
            "year_month": ym,
            "predicted_sales": val,
            "ci_lower": lo,
            "ci_upper": hi,
        }
        for mid, m_preds in comparison_models.items():
            row_obj[mid] = m_preds[idx]
        forecast_points.append(row_obj)

        chart_point: Dict[str, Any] = {
            "year_month": ym,
            "actual_sales": None,
            "forecast_sales": val,
            "ci_lower": lo,
            "ci_upper": hi,
            "is_forecast": True,
        }
        for mid, m_preds in comparison_models.items():
            chart_point[mid] = m_preds[idx]
        combined_chart.append(chart_point)

    total_expected = float(np.sum(preds))
    avg_monthly = float(np.mean(preds))
    max_idx = int(np.argmax(preds))
    min_idx = int(np.argmin(preds))

    # Compare predicted monthly average vs trailing same-length historical window & full mean
    trailing_hist = monthly_df["sales"].tail(horizon).astype(float).values
    trailing_avg = float(np.mean(trailing_hist)) if len(trailing_hist) > 0 else 0.0
    trend_pct = ((avg_monthly - trailing_avg) / trailing_avg * 100.0) if trailing_avg > 0 else 0.0
    if len(preds) >= 2:
        slope = float(preds[-1] - preds[0])
        if trend_pct > 2.0 or slope > 0:
            trend_direction = "upward"
        elif trend_pct < -2.0 or slope < 0:
            trend_direction = "downward"
        else:
            trend_direction = "stable"
    else:
        trend_direction = "stable"

    val_metrics = next(
        (r for r in evaluation_result["leaderboard"] if r["model_id"] == resolved_id),
        {},
    )
    meta = MODEL_METADATA[resolved_id]

    return {
        "selected_model": {
            "requested_model_id": model_id,
            "model_id": resolved_id,
            "model_name": meta["name"],
            "family": meta["family"],
            "interval_support": meta["interval_support"],
            "validation_metrics": {
                "mae": val_metrics.get("mae"),
                "rmse": val_metrics.get("rmse"),
                "mape": val_metrics.get("mape"),
                "r2": val_metrics.get("r2"),
                "rank": val_metrics.get("rank"),
                "is_best": val_metrics.get("is_best", False),
            },
            "model_params": primary_out.get("model_params", {}),
        },
        "horizon_months": int(horizon),
        "summary": {
            "expected_total_revenue": round(total_expected, 2),
            "average_predicted_monthly_sales": round(avg_monthly, 2),
            "highest_predicted_month": {
                "year_month": future_ym[max_idx],
                "predicted_sales": round(float(preds[max_idx]), 2),
            },
            "lowest_predicted_month": {
                "year_month": future_ym[min_idx],
                "predicted_sales": round(float(preds[min_idx]), 2),
            },
            "trend_direction": trend_direction,
            "vs_trailing_window_pct": round(float(trend_pct), 2),
        },
        "forecast": forecast_points,
        "chart_series": combined_chart,
        "comparison_models": [
            {
                "model_id": r["model_id"],
                "model_name": r["model_name"],
                "rmse": r["rmse"],
                "is_best": r["is_best"],
            }
            for r in evaluation_result["leaderboard"]
            if r["status"] == "evaluated" and r["model_id"] in comparison_models
        ],
        "disclaimer": (
            f"Refitted on all {len(monthly_df)} historical months ({monthly_df['year_month'].iloc[0]} to "
            f"{monthly_df['year_month'].iloc[-1]}). Prediction intervals reflect historical uncertainty "
            "and widen over longer horizons; structural breaks or promotional changes are not modeled."
        ),
    }
