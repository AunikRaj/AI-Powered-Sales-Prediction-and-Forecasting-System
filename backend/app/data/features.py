"""Time-series aggregation, leak-free lag/rolling features, and statistical diagnostics."""

from __future__ import annotations

import math
from typing import Any, Dict, List, Optional

import numpy as np
import pandas as pd
from scipy import stats
from statsmodels.stats.diagnostic import acorr_ljungbox
from statsmodels.tsa.seasonal import seasonal_decompose
from statsmodels.tsa.stattools import acf, adfuller, pacf


TREE_FEATURE_COLUMNS: List[str] = [
    "time_idx",
    "month",
    "quarter",
    "month_sin",
    "month_cos",
    "is_q4",
    "is_holiday_peak",
    "lag_1",
    "lag_2",
    "lag_3",
    "lag_6",
    "lag_12",
    "rolling_mean_3",
    "rolling_std_3",
    "rolling_mean_6",
    "rolling_mean_12",
    "mom_diff_1",
    "yoy_ratio_12",
]


def aggregate_monthly(
    df: pd.DataFrame,
    start_date: Optional[pd.Timestamp] = None,
    end_date: Optional[pd.Timestamp] = None,
) -> pd.DataFrame:
    """Aggregate transactional sales into a continuous monthly (MS) series."""
    if df.empty:
        return pd.DataFrame(
            columns=[
                "date",
                "year_month",
                "sales",
                "profit",
                "quantity",
                "orders",
                "line_items",
                "avg_discount",
                "aov",
                "profit_margin_pct",
            ]
        )

    min_dt = (start_date or df["Order Date"].min()).to_period("M").to_timestamp()
    max_dt = (end_date or df["Order Date"].max()).to_period("M").to_timestamp()
    full_index = pd.date_range(start=min_dt, end=max_dt, freq="MS")

    temp = df.copy()
    temp["month_start"] = temp["Order Date"].dt.to_period("M").dt.to_timestamp()

    grouped = (
        temp.groupby("month_start")
        .agg(
            sales=("Sales", "sum"),
            profit=("Profit", "sum"),
            quantity=("Quantity", "sum"),
            orders=("Order ID", "nunique"),
            line_items=("Row ID", "count"),
            avg_discount=("Discount", "mean"),
        )
        .reindex(full_index)
    )

    grouped["sales"] = grouped["sales"].fillna(0.0).astype(float)
    grouped["profit"] = grouped["profit"].fillna(0.0).astype(float)
    grouped["quantity"] = grouped["quantity"].fillna(0).astype(int)
    grouped["orders"] = grouped["orders"].fillna(0).astype(int)
    grouped["line_items"] = grouped["line_items"].fillna(0).astype(int)
    grouped["avg_discount"] = grouped["avg_discount"].fillna(0.0).astype(float)
    grouped["aov"] = np.where(
        grouped["orders"] > 0, grouped["sales"] / grouped["orders"], 0.0
    )
    grouped["profit_margin_pct"] = np.where(
        grouped["sales"] > 0, (grouped["profit"] / grouped["sales"]) * 100.0, 0.0
    )

    result = grouped.reset_index().rename(columns={"index": "date"})
    result["year_month"] = result["date"].dt.strftime("%Y-%m")
    return result


def aggregate_weekly(df: pd.DataFrame) -> pd.DataFrame:
    """Aggregate transactional sales into a continuous Monday-start weekly series."""
    if df.empty:
        return pd.DataFrame(
            columns=["date", "week_label", "sales", "profit", "quantity", "orders", "avg_discount"]
        )

    temp = df.copy()
    temp["week_start"] = temp["Order Date"].dt.to_period("W-SUN").apply(lambda p: p.start_time)
    min_wk = temp["week_start"].min()
    max_wk = temp["week_start"].max()
    full_index = pd.date_range(start=min_wk, end=max_wk, freq="W-MON")

    grouped = (
        temp.groupby("week_start")
        .agg(
            sales=("Sales", "sum"),
            profit=("Profit", "sum"),
            quantity=("Quantity", "sum"),
            orders=("Order ID", "nunique"),
            avg_discount=("Discount", "mean"),
        )
        .reindex(full_index)
    )

    grouped["sales"] = grouped["sales"].fillna(0.0).astype(float)
    grouped["profit"] = grouped["profit"].fillna(0.0).astype(float)
    grouped["quantity"] = grouped["quantity"].fillna(0).astype(int)
    grouped["orders"] = grouped["orders"].fillna(0).astype(int)
    grouped["avg_discount"] = grouped["avg_discount"].fillna(0.0).astype(float)

    result = grouped.reset_index().rename(columns={"index": "date"})
    result["week_label"] = result["date"].dt.strftime("%Y-%m-%d")
    return result


def build_feature_row_from_history(
    history_sales: List[float],
    target_date: pd.Timestamp,
    time_idx: int,
) -> Dict[str, float]:
    """Compute strictly causal time-series features for target_date from prior sales only."""
    n = len(history_sales)
    if n < 1:
        raise ValueError("At least 1 prior observation is required to construct lag features.")

    def _lag(k: int) -> float:
        if n >= k:
            return float(history_sales[-k])
        return float(np.mean(history_sales))

    lag_1 = _lag(1)
    lag_2 = _lag(2)
    lag_3 = _lag(3)
    lag_6 = _lag(6)
    lag_12 = _lag(12)

    recent_3 = history_sales[-min(3, n):]
    recent_6 = history_sales[-min(6, n):]
    recent_12 = history_sales[-min(12, n):]

    rolling_mean_3 = float(np.mean(recent_3))
    rolling_std_3 = float(np.std(recent_3, ddof=0))
    rolling_mean_6 = float(np.mean(recent_6))
    rolling_mean_12 = float(np.mean(recent_12))

    month = int(target_date.month)
    quarter = int((month - 1) // 3 + 1)
    angle = 2.0 * math.pi * (month / 12.0)

    return {
        "time_idx": float(time_idx),
        "month": float(month),
        "quarter": float(quarter),
        "month_sin": float(math.sin(angle)),
        "month_cos": float(math.cos(angle)),
        "is_q4": 1.0 if month in (10, 11, 12) else 0.0,
        "is_holiday_peak": 1.0 if month in (11, 12) else 0.0,
        "lag_1": lag_1,
        "lag_2": lag_2,
        "lag_3": lag_3,
        "lag_6": lag_6,
        "lag_12": lag_12,
        "rolling_mean_3": rolling_mean_3,
        "rolling_std_3": rolling_std_3,
        "rolling_mean_6": rolling_mean_6,
        "rolling_mean_12": rolling_mean_12,
        "mom_diff_1": lag_1 - lag_2,
        "yoy_ratio_12": lag_1 / max(lag_12, 1.0),
    }


def add_causal_features_to_monthly(
    monthly_df: pd.DataFrame,
    min_history: int = 12,
) -> pd.DataFrame:
    """Create supervised feature dataframe using strictly past observations (no leakage)."""
    if len(monthly_df) <= min_history:
        min_history = max(3, min(6, len(monthly_df) - 1))

    rows: List[Dict[str, Any]] = []
    sales_values = monthly_df["sales"].astype(float).tolist()
    dates = pd.to_datetime(monthly_df["date"]).tolist()

    for idx in range(min_history, len(monthly_df)):
        feat = build_feature_row_from_history(
            history_sales=sales_values[:idx],
            target_date=dates[idx],
            time_idx=idx,
        )
        feat["date"] = dates[idx]
        feat["year_month"] = dates[idx].strftime("%Y-%m")
        feat["target_sales"] = sales_values[idx]
        rows.append(feat)

    return pd.DataFrame(rows)


def analyze_time_series_diagnostics(monthly_df: pd.DataFrame) -> Dict[str, Any]:
    """Run formal stationarity, autocorrelation, trend, and seasonality tests on monthly sales."""
    sales = monthly_df["sales"].astype(float).values
    n = len(sales)
    dates = pd.to_datetime(monthly_df["date"])

    # Linear trend test
    x_idx = np.arange(n, dtype=float)
    slope, intercept, r_value, trend_p, std_err = stats.linregress(x_idx, sales)

    # ADF stationarity test (raw and first difference)
    adf_raw_res: Dict[str, Any] = {"available": False}
    adf_diff_res: Dict[str, Any] = {"available": False}
    if n >= 12 and np.std(sales) > 0:
        stat, pval, usedlag, nobs, crit, _ = adfuller(sales, autolag="AIC", result_object=False)
        adf_raw_res = {
            "available": True,
            "statistic": round(float(stat), 4),
            "p_value": round(float(pval), 4),
            "used_lag": int(usedlag),
            "is_stationary_5pct": bool(pval < 0.05),
            "critical_5pct": round(float(crit.get("5%", -2.86)), 4),
        }
        diff_sales = np.diff(sales)
        if len(diff_sales) >= 10 and np.std(diff_sales) > 0:
            dstat, dpval, dlag, _, dcrit, _ = adfuller(diff_sales, autolag="AIC", result_object=False)
            adf_diff_res = {
                "available": True,
                "statistic": round(float(dstat), 4),
                "p_value": round(float(dpval), 4),
                "used_lag": int(dlag),
                "is_stationary_5pct": bool(dpval < 0.05),
                "critical_5pct": round(float(dcrit.get("5%", -2.86)), 4),
            }

    # Kruskal-Wallis test across calendar months
    kw_res: Dict[str, Any] = {"available": False}
    if n >= 24:
        month_groups = [
            monthly_df.loc[dates.dt.month == m, "sales"].values
            for m in range(1, 13)
        ]
        non_empty = [g for g in month_groups if len(g) >= 2]
        if len(non_empty) == 12:
            h_stat, kw_p = stats.kruskal(*non_empty)
            kw_res = {
                "available": True,
                "h_statistic": round(float(h_stat), 4),
                "p_value": round(float(kw_p), 6),
                "significant_5pct": bool(kw_p < 0.05),
                "observations_per_month": int(min(len(g) for g in non_empty)),
            }

    # Seasonal decomposition (additive) when >= 24 months
    decomp_res: Dict[str, Any] = {"available": False}
    if n >= 24:
        series = pd.Series(sales, index=dates)
        decomp = seasonal_decompose(series, model="additive", period=12, extrapolate_trend="period")
        resid_var = float(np.var(decomp.resid.dropna()))
        seas_resid_var = float(np.var((decomp.seasonal + decomp.resid).dropna()))
        trend_resid_var = float(np.var((decomp.trend + decomp.resid).dropna()))
        seasonal_strength = max(0.0, 1.0 - resid_var / max(seas_resid_var, 1e-9))
        trend_strength = max(0.0, 1.0 - resid_var / max(trend_resid_var, 1e-9))

        month_names = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
        seasonal_by_month = []
        seas_df = pd.DataFrame({"month": dates.dt.month, "seasonal": decomp.seasonal.values, "sales": sales})
        for m in range(1, 13):
            sub = seas_df.loc[seas_df["month"] == m]
            seasonal_by_month.append(
                {
                    "month": m,
                    "month_name": month_names[m - 1],
                    "mean_sales": round(float(sub["sales"].mean()), 2),
                    "seasonal_component": round(float(sub["seasonal"].mean()), 2),
                }
            )

        decomp_series = []
        for dt_val, obs, tr, se, re in zip(
            dates, series.values, decomp.trend.values, decomp.seasonal.values, decomp.resid.values
        ):
            decomp_series.append(
                {
                    "year_month": dt_val.strftime("%Y-%m"),
                    "observed": round(float(obs), 2),
                    "trend": round(float(tr), 2) if np.isfinite(tr) else None,
                    "seasonal": round(float(se), 2) if np.isfinite(se) else None,
                    "residual": round(float(re), 2) if np.isfinite(re) else None,
                }
            )

        decomp_res = {
            "available": True,
            "seasonal_strength": round(float(seasonal_strength), 4),
            "trend_strength": round(float(trend_strength), 4),
            "seasonal_by_month": seasonal_by_month,
            "series": decomp_series,
        }

    # ACF / PACF & Ljung-Box test
    acf_list: List[Dict[str, Any]] = []
    ljung_box_p: Optional[float] = None
    if n >= 16 and np.std(sales) > 0:
        max_lag = min(18, max(4, n // 2 - 2))
        acf_vals = acf(sales, nlags=max_lag, fft=False)
        pacf_vals = pacf(sales, nlags=min(max_lag, n // 2 - 2), method="ywm")
        ci_bound = 1.96 / math.sqrt(n)
        for lag_idx in range(1, len(acf_vals)):
            acf_list.append(
                {
                    "lag": lag_idx,
                    "acf": round(float(acf_vals[lag_idx]), 4),
                    "pacf": round(float(pacf_vals[lag_idx]), 4) if lag_idx < len(pacf_vals) else None,
                    "ci_upper": round(ci_bound, 4),
                    "ci_lower": round(-ci_bound, 4),
                }
            )
        lb_lag = min(12, n - 2)
        if lb_lag >= 1:
            lb_df = acorr_ljungbox(sales, lags=[lb_lag], return_df=True)
            ljung_box_p = round(float(lb_df["lb_pvalue"].iloc[0]), 6)

    seasonality_supported = bool(
        kw_res.get("available")
        and kw_res.get("significant_5pct")
        and decomp_res.get("available")
        and decomp_res.get("seasonal_strength", 0.0) >= 0.4
    )

    return {
        "n_months": int(n),
        "linear_trend": {
            "slope_per_month": round(float(slope), 2),
            "annualized_slope": round(float(slope * 12.0), 2),
            "r_squared": round(float(r_value ** 2), 4),
            "p_value": round(float(trend_p), 6),
            "direction": "upward" if slope > 0 and trend_p < 0.05 else ("downward" if slope < 0 and trend_p < 0.05 else "flat/uncertain"),
        },
        "adf_raw": adf_raw_res,
        "adf_first_diff": adf_diff_res,
        "kruskal_wallis_monthly": kw_res,
        "ljung_box_lag12_p_value": ljung_box_p,
        "decomposition": decomp_res,
        "autocorrelation": acf_list,
        "seasonality_statistically_supported": seasonality_supported,
        "limitation_note": (
            f"Series spans {n} monthly periods ({n / 12.0:.1f} years). "
            "While Q4 (Nov-Dec) and September surges recur across the 4 observed cycles "
            f"(Kruskal-Wallis p={kw_res.get('p_value', 'N/A')}, seasonal strength={decomp_res.get('seasonal_strength', 'N/A')}), "
            "only 4 observations exist per calendar month—meaning annual seasonal amplitude estimates carry substantial sampling uncertainty."
        ),
    }
