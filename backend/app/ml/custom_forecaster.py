"""Flexible ML forecasting engine for user-uploaded CSVs and manual monthly values."""

from __future__ import annotations

import io
import math
import warnings
from typing import Any, Dict, List, Optional, Tuple

import numpy as np
import pandas as pd
import xgboost as xgb
from sklearn.ensemble import RandomForestRegressor
from sklearn.linear_model import Ridge
from statsmodels.tsa.holtwinters import ExponentialSmoothing
from statsmodels.tsa.statespace.sarimax import SARIMAX

from app.core.config import ENCODINGS_TO_TRY, RANDOM_SEED
from app.ml.baselines import forecast_naive, forecast_seasonal_naive
from app.ml.evaluator import compute_regression_metrics, generate_future_forecast, train_and_evaluate_all_models


def decode_csv_bytes(raw_bytes: bytes) -> Tuple[pd.DataFrame, str]:
    """Decode uploaded CSV bytes trying UTF-8, UTF-8-SIG, cp1252, and latin1."""
    last_err: Optional[Exception] = None
    for enc in ENCODINGS_TO_TRY:
        try:
            text = raw_bytes.decode(enc)
            df = pd.read_csv(io.StringIO(text))
            return df, enc
        except Exception as exc:
            last_err = exc
            continue
    raise ValueError(f"Could not decode CSV file. Supported encodings: {ENCODINGS_TO_TRY}. Error: {last_err}")


def inspect_uploaded_csv(raw_bytes: bytes, filename: str = "upload.csv") -> Dict[str, Any]:
    """Inspect uploaded CSV columns, guess date/sales columns, and return preview rows."""
    df, encoding = decode_csv_bytes(raw_bytes)
    if df.empty or len(df.columns) < 2:
        raise ValueError("Uploaded CSV must contain at least 2 columns (e.g., Date and Sales) and 3+ rows.")

    col_info: List[Dict[str, Any]] = []
    date_candidates: List[str] = []
    numeric_candidates: List[str] = []

    for col in df.columns:
        col_str = str(col).strip()
        series = df[col]
        # Test numeric compatibility (stripping $ and commas)
        cleaned_num = pd.to_numeric(
            series.astype(str).str.replace(r"[$,\s]", "", regex=True), errors="coerce"
        )
        num_ratio = float(cleaned_num.notna().mean())

        # Test date compatibility (only if not purely numeric numbers like 1000.5)
        date_ratio = 0.0
        if num_ratio < 0.7:
            with warnings.catch_warnings():
                warnings.simplefilter("ignore")
                parsed_dt = pd.to_datetime(series, errors="coerce", format="mixed")
            date_ratio = float(parsed_dt.notna().mean())

        is_date = date_ratio >= 0.7
        is_numeric = num_ratio >= 0.7

        if is_date:
            date_candidates.append(col_str)
        if is_numeric:
            numeric_candidates.append(col_str)

        col_info.append(
            {
                "name": col_str,
                "is_date_candidate": is_date,
                "is_numeric_candidate": is_numeric,
                "non_null": int(series.notna().sum()),
            }
        )

    # Smart column guessing by name priority
    guessed_date = next(
        (c for c in date_candidates if any(k in c.lower() for k in ("order date", "date", "month", "period", "time"))),
        date_candidates[0] if date_candidates else str(df.columns[0]),
    )
    guessed_sales = next(
        (c for c in numeric_candidates if any(k in c.lower() for k in ("sales", "revenue", "amount", "total", "value", "income"))),
        numeric_candidates[-1] if numeric_candidates else str(df.columns[-1]),
    )

    preview = df.head(5).fillna("").astype(str).to_dict(orient="records")
    return {
        "filename": filename,
        "encoding_used": encoding,
        "row_count": int(len(df)),
        "columns": col_info,
        "guessed_date_column": guessed_date,
        "guessed_sales_column": guessed_sales,
        "preview": preview,
    }


def prepare_monthly_df_from_csv(
    raw_bytes: bytes,
    date_column: str,
    sales_column: str,
) -> Tuple[pd.DataFrame, Dict[str, Any]]:
    """Aggregate an arbitrary user CSV (daily, transactional, or monthly) into a clean MS series."""
    df, encoding = decode_csv_bytes(raw_bytes)
    df.columns = [str(c).strip() for c in df.columns]

    if date_column not in df.columns:
        raise ValueError(f"Date column '{date_column}' not found in CSV.")
    if sales_column not in df.columns:
        raise ValueError(f"Sales column '{sales_column}' not found in CSV.")

    work = df[[date_column, sales_column]].copy()
    with warnings.catch_warnings():
        warnings.simplefilter("ignore")
        work["_dt"] = pd.to_datetime(work[date_column], errors="coerce", format="mixed")

    work["_sales"] = pd.to_numeric(
        work[sales_column].astype(str).str.replace(r"[$,\s]", "", regex=True),
        errors="coerce",
    )

    raw_rows = int(len(work))
    work = work.dropna(subset=["_dt", "_sales"]).copy()
    valid_rows = int(len(work))
    if valid_rows < 3:
        raise ValueError(
            "Need at least 3 valid rows with parseable dates and numeric sales values."
        )

    work["month_start"] = work["_dt"].dt.to_period("M").dt.to_timestamp()
    min_dt = work["month_start"].min()
    max_dt = work["month_start"].max()
    full_idx = pd.date_range(start=min_dt, end=max_dt, freq="MS")

    grouped = work.groupby("month_start")["_sales"].agg(["sum", "count"]).reindex(full_idx)
    grouped["sum"] = grouped["sum"].fillna(0.0).astype(float)
    grouped["count"] = grouped["count"].fillna(0).astype(int)

    monthly_df = pd.DataFrame(
        {
            "date": grouped.index,
            "year_month": grouped.index.strftime("%Y-%m"),
            "sales": grouped["sum"].values,
            "orders": grouped["count"].values,
        }
    )

    if len(monthly_df) < 3:
        raise ValueError(
            f"Aggregated monthly data spans only {len(monthly_df)} month(s). Please provide at least 3 months of sales data."
        )

    meta = {
        "encoding_used": encoding,
        "raw_rows": raw_rows,
        "valid_rows": valid_rows,
        "dropped_rows": raw_rows - valid_rows,
        "months_detected": int(len(monthly_df)),
        "date_range": f"{monthly_df['year_month'].iloc[0]} to {monthly_df['year_month'].iloc[-1]}",
        "historical_total_sales": round(float(monthly_df["sales"].sum()), 2),
        "historical_avg_monthly": round(float(monthly_df["sales"].mean()), 2),
    }
    return monthly_df, meta


def _short_series_features(history: List[float], target_dt: pd.Timestamp, idx: int) -> Dict[str, float]:
    """Build compact causal features safe for short user-entered series (5..23 months)."""
    n = len(history)
    lag1 = float(history[-1])
    lag2 = float(history[-2]) if n >= 2 else lag1
    lag3 = float(history[-3]) if n >= 3 else float(np.mean(history))
    rm3 = float(np.mean(history[-min(3, n):]))
    month = int(target_dt.month)
    angle = 2.0 * math.pi * (month / 12.0)
    return {
        "time_idx": float(idx),
        "month_sin": float(math.sin(angle)),
        "month_cos": float(math.cos(angle)),
        "lag_1": lag1,
        "lag_2": lag2,
        "lag_3": lag3,
        "rolling_mean_3": rm3,
    }


def _run_short_model(
    model_id: str,
    train_df: pd.DataFrame,
    future_dates: List[pd.Timestamp],
) -> Dict[str, Any]:
    """Run short-history safe model when user provides 3 to 14 months."""
    values = train_df["sales"].astype(float).values
    n = len(values)
    horizon = len(future_dates)

    if model_id == "naive":
        return forecast_naive(values, horizon=horizon)

    if model_id == "seasonal_naive":
        return forecast_seasonal_naive(values, horizon=horizon, season_length=min(12, n))

    if model_id == "holt_winters":
        with warnings.catch_warnings():
            warnings.simplefilter("ignore")
            if n >= 24:
                fit = ExponentialSmoothing(
                    values, trend="add", damped_trend=True, seasonal="add", seasonal_periods=12
                ).fit(optimized=True)
            else:
                fit = ExponentialSmoothing(
                    values, trend="add", damped_trend=True, seasonal=None
                ).fit(optimized=True)
            preds = np.maximum(0.0, np.asarray(fit.forecast(horizon), dtype=float))
            resid = np.asarray(fit.resid, dtype=float)
            sigma = float(np.std(resid[np.isfinite(resid)], ddof=1)) if len(resid) > 1 else float(np.std(values) * 0.15)
            half_w = 1.96 * sigma * np.sqrt(np.arange(1, horizon + 1, dtype=float))
            return {
                "predictions": preds.tolist(),
                "ci_lower": np.maximum(0.0, preds - half_w).tolist(),
                "ci_upper": (preds + half_w).tolist(),
            }

    if model_id == "sarima":
        with warnings.catch_warnings():
            warnings.simplefilter("ignore")
            order = (0, 1, 1) if n >= 6 else (1, 0, 0)
            fit = SARIMAX(
                values, order=order, enforce_stationarity=False, enforce_invertibility=False
            ).fit(disp=False, maxiter=100)
            fc_obj = fit.get_forecast(steps=horizon)
            preds = np.maximum(0.0, np.asarray(fc_obj.predicted_mean, dtype=float))
            ci = np.asarray(fc_obj.conf_int(alpha=0.05), dtype=float)
            return {
                "predictions": preds.tolist(),
                "ci_lower": np.maximum(0.0, ci[:, 0]).tolist(),
                "ci_upper": np.maximum(preds, ci[:, 1]).tolist(),
            }

    if model_id in ("random_forest", "xgboost"):
        if n < 5:
            # Linear Ridge trend fallback for tiny 3-4 month samples
            X_tr = np.arange(n, dtype=float).reshape(-1, 1)
            ridge = Ridge(alpha=1.0).fit(X_tr, values)
            X_fut = np.arange(n, n + horizon, dtype=float).reshape(-1, 1)
            preds = np.maximum(0.0, ridge.predict(X_fut))
            sigma = float(np.std(values - ridge.predict(X_tr))) if n > 2 else float(np.mean(values) * 0.15)
            half_w = 1.96 * max(sigma, float(np.mean(values)) * 0.05) * np.sqrt(np.arange(1, horizon + 1))
            return {
                "predictions": preds.tolist(),
                "ci_lower": np.maximum(0.0, preds - half_w).tolist(),
                "ci_upper": (preds + half_w).tolist(),
            }

        min_h = 3 if n >= 7 else 2
        cols = ["time_idx", "month_sin", "month_cos", "lag_1", "lag_2", "lag_3", "rolling_mean_3"]
        dates = pd.to_datetime(train_df["date"]).tolist()
        hist_list = values.tolist()
        rows = [_short_series_features(hist_list[:i], dates[i], i) for i in range(min_h, n)]
        X_df = pd.DataFrame(rows)[cols]
        y_arr = values[min_h:]

        if model_id == "random_forest":
            est = RandomForestRegressor(n_estimators=150, max_depth=5, random_state=RANDOM_SEED, n_jobs=1)
        else:
            est = xgb.XGBRegressor(
                n_estimators=80, max_depth=3, learning_rate=0.08, reg_lambda=2.0, random_state=RANDOM_SEED, n_jobs=1
            )
        est.fit(X_df, y_arr)

        rolling = list(hist_list)
        preds_list: List[float] = []
        for step_i, dt_val in enumerate(future_dates):
            f_row = _short_series_features(rolling, dt_val, n + step_i)
            p = max(0.0, float(est.predict(pd.DataFrame([f_row])[cols])[0]))
            preds_list.append(p)
            rolling.append(p)
        preds_arr = np.asarray(preds_list, dtype=float)
        in_pred = est.predict(X_df)
        sigma = float(np.std(y_arr - in_pred, ddof=1)) if len(y_arr) > 1 else float(np.std(values) * 0.15)
        half_w = 1.96 * max(sigma, 1.0) * np.sqrt(1.0 + 0.08 * np.arange(horizon))
        return {
            "predictions": preds_arr.tolist(),
            "ci_lower": np.maximum(0.0, preds_arr - half_w).tolist(),
            "ci_upper": (preds_arr + half_w).tolist(),
        }

    raise ValueError(f"Unsupported model_id '{model_id}'")


def forecast_custom_monthly_series(
    monthly_df: pd.DataFrame,
    horizon: int = 6,
    model_id: str = "auto",
    source_meta: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    """Run full or short-history adaptive ML forecasting on user-provided monthly data."""
    n = len(monthly_df)
    if n < 3:
        raise ValueError("Please provide at least 3 monthly sales values to generate a forecast.")

    # When 15+ months exist, use the full production pipeline directly
    if n >= 15:
        test_m = min(12, max(3, n // 4))
        eval_res = train_and_evaluate_all_models(
            monthly_df=monthly_df,
            requested_test_months=test_m,
            scope_label="Custom User Data",
        )
        fc_res = generate_future_forecast(
            monthly_df=monthly_df,
            evaluation_result=eval_res,
            model_id=model_id,
            horizon=horizon,
        )
        return {
            "mode": "full_ml_pipeline",
            "data_summary": source_meta or {
                "months_detected": n,
                "date_range": f"{monthly_df['year_month'].iloc[0]} to {monthly_df['year_month'].iloc[-1]}",
                "historical_total_sales": round(float(monthly_df["sales"].sum()), 2),
                "historical_avg_monthly": round(float(monthly_df["sales"].mean()), 2),
            },
            "selected_model": fc_res["selected_model"],
            "summary": fc_res["summary"],
            "forecast": fc_res["forecast"],
            "chart_series": fc_res["chart_series"],
            "leaderboard": eval_res["leaderboard"],
            "note": (
                f"Evaluated 6 approaches across {eval_res['split']['test_months']}-month holdout and refitted "
                f"{fc_res['selected_model']['model_name']} on all {n} months."
            ),
        }

    # Short-series adaptive validation (3..14 months)
    test_len = 2 if n >= 6 else 1
    train_df = monthly_df.iloc[:-test_len].copy().reset_index(drop=True)
    test_df = monthly_df.iloc[-test_len:].copy().reset_index(drop=True)
    test_dates = pd.to_datetime(test_df["date"]).tolist()
    y_test = test_df["sales"].astype(float).values

    candidate_ids = ["holt_winters", "random_forest", "xgboost", "sarima", "naive"]
    names_map = {
        "holt_winters": "Holt-Winters / Exponential Trend",
        "random_forest": "Random Forest Regressor",
        "xgboost": "XGBoost Regressor",
        "sarima": "ARIMA",
        "naive": "Naive Baseline",
    }
    leaderboard: List[Dict[str, Any]] = []
    for mid in candidate_ids:
        try:
            out = _run_short_model(mid, train_df, test_dates)
            metrics = compute_regression_metrics(y_test, np.asarray(out["predictions"], dtype=float))
            leaderboard.append(
                {
                    "model_id": mid,
                    "model_name": names_map[mid],
                    "status": "evaluated",
                    **metrics,
                }
            )
        except Exception as exc:
            leaderboard.append(
                {
                    "model_id": mid,
                    "model_name": names_map[mid],
                    "status": "failed",
                    "error": str(exc),
                    "mae": None,
                    "rmse": None,
                    "mape": None,
                    "r2": None,
                }
            )

    evaluated = [r for r in leaderboard if r["status"] == "evaluated" and r["rmse"] is not None]
    evaluated.sort(key=lambda r: (r["rmse"], r["mae"]))
    best_row = evaluated[0]
    for idx, row in enumerate(evaluated):
        row["rank"] = idx + 1
        row["is_best"] = row["model_id"] == best_row["model_id"]
    leaderboard.sort(key=lambda r: (r.get("rank") is None, r.get("rank") or 999))

    chosen_id = best_row["model_id"] if model_id == "auto" else model_id
    if chosen_id not in names_map:
        chosen_id = best_row["model_id"]

    last_dt = pd.to_datetime(monthly_df["date"].iloc[-1])
    future_dates = pd.date_range(start=last_dt + pd.DateOffset(months=1), periods=horizon, freq="MS").tolist()
    future_ym = [d.strftime("%Y-%m") for d in future_dates]

    fut_out = _run_short_model(chosen_id, monthly_df, future_dates)
    preds = np.asarray(fut_out["predictions"], dtype=float)
    ci_lo = np.asarray(fut_out["ci_lower"], dtype=float)
    ci_hi = np.asarray(fut_out["ci_upper"], dtype=float)

    chart_series: List[Dict[str, Any]] = [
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
    chart_series[-1]["forecast_sales"] = round(float(monthly_df["sales"].iloc[-1]), 2)

    forecast_rows: List[Dict[str, Any]] = []
    for i, ym in enumerate(future_ym):
        v = round(float(preds[i]), 2)
        lo = round(float(ci_lo[i]), 2)
        hi = round(float(ci_hi[i]), 2)
        forecast_rows.append(
            {"year_month": ym, "predicted_sales": v, "ci_lower": lo, "ci_upper": hi}
        )
        chart_series.append(
            {
                "year_month": ym,
                "actual_sales": None,
                "forecast_sales": v,
                "ci_lower": lo,
                "ci_upper": hi,
                "is_forecast": True,
            }
        )

    total_expected = float(np.sum(preds))
    avg_m = float(np.mean(preds))
    max_i = int(np.argmax(preds))
    min_i = int(np.argmin(preds))
    trailing = float(np.mean(monthly_df["sales"].tail(min(horizon, n)).values))
    trend_pct = ((avg_m - trailing) / trailing * 100.0) if trailing > 0 else 0.0
    trend_dir = "upward" if trend_pct > 2.0 else ("downward" if trend_pct < -2.0 else "stable")

    chosen_metrics = next((r for r in leaderboard if r["model_id"] == chosen_id), best_row)

    return {
        "mode": "short_series_adaptive",
        "data_summary": source_meta or {
            "months_detected": n,
            "date_range": f"{monthly_df['year_month'].iloc[0]} to {monthly_df['year_month'].iloc[-1]}",
            "historical_total_sales": round(float(monthly_df["sales"].sum()), 2),
            "historical_avg_monthly": round(float(monthly_df["sales"].mean()), 2),
        },
        "selected_model": {
            "model_id": chosen_id,
            "model_name": names_map[chosen_id],
            "validation_metrics": {
                "mae": chosen_metrics.get("mae"),
                "rmse": chosen_metrics.get("rmse"),
                "mape": chosen_metrics.get("mape"),
                "r2": chosen_metrics.get("r2"),
                "rank": chosen_metrics.get("rank"),
                "is_best": chosen_metrics.get("is_best", False),
            },
        },
        "summary": {
            "expected_total_revenue": round(total_expected, 2),
            "average_predicted_monthly_sales": round(avg_m, 2),
            "highest_predicted_month": {
                "year_month": future_ym[max_i],
                "predicted_sales": round(float(preds[max_i]), 2),
            },
            "lowest_predicted_month": {
                "year_month": future_ym[min_i],
                "predicted_sales": round(float(preds[min_i]), 2),
            },
            "trend_direction": trend_dir,
            "vs_trailing_window_pct": round(float(trend_pct), 2),
        },
        "forecast": forecast_rows,
        "chart_series": chart_series,
        "leaderboard": leaderboard,
        "note": (
            f"Short-series mode ({n} historical months): validated on last {test_len} month(s) and refitted "
            f"on all {n} months. Upload 24+ months for full 12-month seasonal modeling."
        ),
    }
