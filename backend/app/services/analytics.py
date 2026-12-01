"""Business analytics aggregations, filtering, and dataset explorer queries."""

from __future__ import annotations

from typing import Any, Dict, List, Optional

import numpy as np
import pandas as pd

from app.core.config import EXPECTED_COLUMNS
from app.data.features import aggregate_monthly, aggregate_weekly, analyze_time_series_diagnostics
from app.data.loader import filter_transactions


def _compute_kpis(df: pd.DataFrame) -> Dict[str, Any]:
    """Compute core revenue, profit, volume, order, AOV, and discount metrics."""
    if df.empty:
        return {
            "total_sales": 0.0,
            "total_profit": 0.0,
            "profit_margin_pct": 0.0,
            "total_orders": 0,
            "total_line_items": 0,
            "total_quantity": 0,
            "average_order_value": 0.0,
            "average_discount_pct": 0.0,
            "loss_making_rate_pct": 0.0,
        }

    total_sales = float(df["Sales"].sum())
    total_profit = float(df["Profit"].sum())
    total_orders = int(df["Order ID"].nunique())
    total_qty = int(df["Quantity"].sum())
    avg_discount = float(df["Discount"].mean()) * 100.0
    aov = total_sales / total_orders if total_orders > 0 else 0.0
    margin_pct = (total_profit / total_sales * 100.0) if total_sales > 0 else 0.0
    loss_rate = float((df["Profit"] < 0).mean() * 100.0)

    return {
        "total_sales": round(total_sales, 2),
        "total_profit": round(total_profit, 2),
        "profit_margin_pct": round(margin_pct, 2),
        "total_orders": total_orders,
        "total_line_items": int(len(df)),
        "total_quantity": total_qty,
        "average_order_value": round(aov, 2),
        "average_discount_pct": round(avg_discount, 2),
        "loss_making_rate_pct": round(loss_rate, 2),
    }


def _compute_period_comparisons(df: pd.DataFrame) -> Dict[str, Any]:
    """Compare the latest calendar year against the previous year when >= 2 full years exist."""
    if df.empty or df["Year"].nunique() < 2:
        return {"available": False, "label": None}

    years = sorted(df["Year"].unique().tolist())
    curr_year, prev_year = years[-1], years[-2]
    curr_df = df.loc[df["Year"] == curr_year]
    prev_df = df.loc[df["Year"] == prev_year]

    # Only report YoY comparison when both years have comparable month coverage (>= 6 months)
    if curr_df["Month"].nunique() < 6 or prev_df["Month"].nunique() < 6:
        return {"available": False, "label": None}

    curr_kpi = _compute_kpis(curr_df)
    prev_kpi = _compute_kpis(prev_df)

    def _pct_delta(curr_v: float, prev_v: float) -> Optional[float]:
        if abs(prev_v) < 1e-6:
            return None
        return round(((curr_v - prev_v) / abs(prev_v)) * 100.0, 2)

    return {
        "available": True,
        "label": f"{curr_year} vs {prev_year}",
        "current_year": int(curr_year),
        "previous_year": int(prev_year),
        "sales_pct": _pct_delta(curr_kpi["total_sales"], prev_kpi["total_sales"]),
        "profit_pct": _pct_delta(curr_kpi["total_profit"], prev_kpi["total_profit"]),
        "orders_pct": _pct_delta(float(curr_kpi["total_orders"]), float(prev_kpi["total_orders"])),
        "quantity_pct": _pct_delta(float(curr_kpi["total_quantity"]), float(prev_kpi["total_quantity"])),
        "aov_pct": _pct_delta(curr_kpi["average_order_value"], prev_kpi["average_order_value"]),
        "discount_diff_pp": round(
            curr_kpi["average_discount_pct"] - prev_kpi["average_discount_pct"], 2
        ),
    }


def build_overview_payload(
    df: pd.DataFrame,
    start_date: Optional[str] = None,
    end_date: Optional[str] = None,
    region: Optional[str] = None,
    sub_category: Optional[str] = None,
    evaluation_result: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    """Generate dynamic KPIs and all 8 overview dashboard chart datasets."""
    filtered = filter_transactions(
        df,
        start_date=start_date,
        end_date=end_date,
        region=region,
        sub_category=sub_category,
    )

    kpis = _compute_kpis(filtered)
    comparisons = _compute_period_comparisons(filtered)
    monthly = aggregate_monthly(filtered)

    monthly_series = [
        {
            "year_month": str(r["year_month"]),
            "sales": round(float(r["sales"]), 2),
            "profit": round(float(r["profit"]), 2),
            "quantity": int(r["quantity"]),
            "orders": int(r["orders"]),
            "aov": round(float(r["aov"]), 2),
            "avg_discount_pct": round(float(r["avg_discount"]) * 100.0, 2),
            "profit_margin_pct": round(float(r["profit_margin_pct"]), 2),
        }
        for _, r in monthly.iterrows()
    ]

    # Regional breakdown
    by_region: List[Dict[str, Any]] = []
    if not filtered.empty:
        reg_grp = (
            filtered.groupby("Region")
            .agg(
                sales=("Sales", "sum"),
                profit=("Profit", "sum"),
                quantity=("Quantity", "sum"),
                orders=("Order ID", "nunique"),
                avg_discount=("Discount", "mean"),
            )
            .sort_values("sales", ascending=False)
        )
        for reg_name, r in reg_grp.iterrows():
            s = float(r["sales"])
            p = float(r["profit"])
            by_region.append(
                {
                    "region": str(reg_name),
                    "sales": round(s, 2),
                    "profit": round(p, 2),
                    "quantity": int(r["quantity"]),
                    "orders": int(r["orders"]),
                    "avg_discount_pct": round(float(r["avg_discount"]) * 100.0, 2),
                    "profit_margin_pct": round((p / s * 100.0) if s > 0 else 0.0, 2),
                }
            )

    # Sub-Category breakdown
    by_sub_category: List[Dict[str, Any]] = []
    if not filtered.empty:
        sub_grp = (
            filtered.groupby("Sub-Category")
            .agg(
                sales=("Sales", "sum"),
                profit=("Profit", "sum"),
                quantity=("Quantity", "sum"),
                orders=("Order ID", "nunique"),
                avg_discount=("Discount", "mean"),
            )
            .sort_values("sales", ascending=False)
        )
        for sub_name, r in sub_grp.iterrows():
            s = float(r["sales"])
            p = float(r["profit"])
            by_sub_category.append(
                {
                    "sub_category": str(sub_name),
                    "sales": round(s, 2),
                    "profit": round(p, 2),
                    "quantity": int(r["quantity"]),
                    "orders": int(r["orders"]),
                    "avg_discount_pct": round(float(r["avg_discount"]) * 100.0, 2),
                    "profit_margin_pct": round((p / s * 100.0) if s > 0 else 0.0, 2),
                }
            )

    # Top 10 Products by Sales
    top_products: List[Dict[str, Any]] = []
    if not filtered.empty:
        prod_grp = (
            filtered.groupby("Product Name")
            .agg(
                sub_category=("Sub-Category", "first"),
                sales=("Sales", "sum"),
                profit=("Profit", "sum"),
                quantity=("Quantity", "sum"),
                orders=("Order ID", "nunique"),
                avg_discount=("Discount", "mean"),
            )
            .sort_values("sales", ascending=False)
            .head(10)
        )
        for pname, r in prod_grp.iterrows():
            s = float(r["sales"])
            p = float(r["profit"])
            short_name = str(pname)[:42] + ("…" if len(str(pname)) > 42 else "")
            top_products.append(
                {
                    "product_name": str(pname),
                    "short_name": short_name,
                    "sub_category": str(r["sub_category"]),
                    "sales": round(s, 2),
                    "profit": round(p, 2),
                    "quantity": int(r["quantity"]),
                    "orders": int(r["orders"]),
                    "avg_discount_pct": round(float(r["avg_discount"]) * 100.0, 2),
                    "profit_margin_pct": round((p / s * 100.0) if s > 0 else 0.0, 2),
                }
            )

    # Actual vs Predicted overlay from best validated model (scoped to unfiltered or filtered months)
    actual_vs_predicted: List[Dict[str, Any]] = []
    best_model_info: Optional[Dict[str, Any]] = None
    is_unfiltered_cat = (not region or region.lower() == "all") and (
        not sub_category or sub_category.lower() == "all"
    )
    if evaluation_result:
        best_id = evaluation_result["best_model"]["model_id"]
        best_model_info = evaluation_result["best_model"]
        val_points = evaluation_result.get("validation_by_model", {}).get(best_id, [])
        if is_unfiltered_cat:
            allowed_months = set(monthly["year_month"].tolist())
            actual_vs_predicted = [pt for pt in val_points if pt["year_month"] in allowed_months]
        else:
            # Scale reference or compute lightweight slice validation if enough history
            if len(monthly) >= 18:
                from app.ml.baselines import forecast_seasonal_naive
                from app.ml.statistical import forecast_holt_winters

                split_i = max(12, len(monthly) - min(12, max(3, len(monthly) // 4)))
                tr_s = monthly.iloc[:split_i]["sales"]
                te_df = monthly.iloc[split_i:]
                try:
                    slice_fc = forecast_holt_winters(tr_s, horizon=len(te_df))
                except Exception:
                    slice_fc = forecast_seasonal_naive(tr_s.values, horizon=len(te_df))
                for (_, row), pred_val, lo, hi in zip(
                    te_df.iterrows(),
                    slice_fc["predictions"],
                    slice_fc["ci_lower"],
                    slice_fc["ci_upper"],
                ):
                    actual_vs_predicted.append(
                        {
                            "year_month": str(row["year_month"]),
                            "actual": round(float(row["sales"]), 2),
                            "predicted": round(float(pred_val), 2),
                            "ci_lower": round(float(lo), 2),
                            "ci_upper": round(float(hi), 2),
                        }
                    )
                best_model_info = {
                    **best_model_info,
                    "scope_note": "Filtered slice evaluated with Holt-Winters / Seasonal Baseline",
                }

    return {
        "filters_applied": {
            "start_date": start_date or df["Order Date"].min().strftime("%Y-%m-%d"),
            "end_date": end_date or df["Order Date"].max().strftime("%Y-%m-%d"),
            "region": region or "All",
            "sub_category": sub_category or "All",
            "matched_records": int(len(filtered)),
        },
        "available_filters": {
            "regions": ["All"] + sorted(df["Region"].unique().tolist()),
            "sub_categories": ["All"] + sorted(df["Sub-Category"].unique().tolist()),
            "min_date": df["Order Date"].min().strftime("%Y-%m-%d"),
            "max_date": df["Order Date"].max().strftime("%Y-%m-%d"),
        },
        "kpis": kpis,
        "comparisons": comparisons,
        "charts": {
            "monthly_series": monthly_series,
            "sales_by_region": by_region,
            "sales_by_sub_category": by_sub_category,
            "top_10_products": top_products,
            "actual_vs_predicted": actual_vs_predicted,
            "actual_vs_predicted_model": best_model_info,
        },
    }


def build_sales_trends_payload(
    df: pd.DataFrame,
    start_date: Optional[str] = None,
    end_date: Optional[str] = None,
    region: Optional[str] = None,
    sub_category: Optional[str] = None,
) -> Dict[str, Any]:
    """Return monthly, weekly, YoY calendar comparison, and statistical trend diagnostics."""
    filtered = filter_transactions(
        df, start_date=start_date, end_date=end_date, region=region, sub_category=sub_category
    )
    monthly = aggregate_monthly(filtered)
    weekly = aggregate_weekly(filtered)

    monthly_enriched: List[Dict[str, Any]] = []
    if not monthly.empty:
        monthly["ma_3"] = monthly["sales"].rolling(3, min_periods=1).mean()
        monthly["ma_6"] = monthly["sales"].rolling(6, min_periods=1).mean()
        monthly["mom_growth_pct"] = monthly["sales"].pct_change() * 100.0
        for _, r in monthly.iterrows():
            monthly_enriched.append(
                {
                    "year_month": str(r["year_month"]),
                    "sales": round(float(r["sales"]), 2),
                    "profit": round(float(r["profit"]), 2),
                    "quantity": int(r["quantity"]),
                    "orders": int(r["orders"]),
                    "aov": round(float(r["aov"]), 2),
                    "avg_discount_pct": round(float(r["avg_discount"]) * 100.0, 2),
                    "ma_3": round(float(r["ma_3"]), 2),
                    "ma_6": round(float(r["ma_6"]), 2),
                    "mom_growth_pct": round(float(r["mom_growth_pct"]), 2)
                    if np.isfinite(r["mom_growth_pct"])
                    else None,
                }
            )

    weekly_list = [
        {
            "week": str(r["week_label"]),
            "sales": round(float(r["sales"]), 2),
            "profit": round(float(r["profit"]), 2),
            "quantity": int(r["quantity"]),
            "orders": int(r["orders"]),
        }
        for _, r in weekly.iterrows()
    ]

    # Year-over-Year Monthly Matrix (Jan..Dec with columns for each year)
    month_names = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
    yoy_matrix: List[Dict[str, Any]] = []
    if not monthly.empty:
        monthly["year"] = pd.to_datetime(monthly["date"]).dt.year
        monthly["month"] = pd.to_datetime(monthly["date"]).dt.month
        years = sorted(monthly["year"].unique().tolist())
        pivot = monthly.pivot(index="month", columns="year", values="sales")
        for m_num in range(1, 13):
            row: Dict[str, Any] = {"month": m_num, "month_name": month_names[m_num - 1]}
            for yr in years:
                val = pivot.loc[m_num, yr] if (m_num in pivot.index and yr in pivot.columns) else np.nan
                row[str(yr)] = round(float(val), 2) if pd.notna(val) else None
            yoy_matrix.append(row)

    # Yearly rollup
    yearly_summary: List[Dict[str, Any]] = []
    if not filtered.empty:
        yr_grp = (
            filtered.groupby("Year")
            .agg(
                sales=("Sales", "sum"),
                profit=("Profit", "sum"),
                quantity=("Quantity", "sum"),
                orders=("Order ID", "nunique"),
                avg_discount=("Discount", "mean"),
            )
            .sort_index()
        )
        for yr, r in yr_grp.iterrows():
            s = float(r["sales"])
            p = float(r["profit"])
            yearly_summary.append(
                {
                    "year": int(yr),
                    "sales": round(s, 2),
                    "profit": round(p, 2),
                    "profit_margin_pct": round((p / s * 100.0) if s > 0 else 0.0, 2),
                    "quantity": int(r["quantity"]),
                    "orders": int(r["orders"]),
                    "avg_discount_pct": round(float(r["avg_discount"]) * 100.0, 2),
                }
            )

    diagnostics = analyze_time_series_diagnostics(monthly) if len(monthly) >= 12 else {"n_months": len(monthly)}

    return {
        "monthly": monthly_enriched,
        "weekly": weekly_list,
        "yoy_matrix": yoy_matrix,
        "yearly_summary": yearly_summary,
        "diagnostics": diagnostics,
    }


def build_regional_payload(
    df: pd.DataFrame,
    start_date: Optional[str] = None,
    end_date: Optional[str] = None,
    sub_category: Optional[str] = None,
) -> Dict[str, Any]:
    """Build regional, state-wise, city-wise, segment, and shipping mode analytics."""
    filtered = filter_transactions(
        df, start_date=start_date, end_date=end_date, sub_category=sub_category
    )
    if filtered.empty:
        return {
            "regions": [],
            "states": [],
            "top_cities": [],
            "bottom_cities": [],
            "segments": [],
            "ship_modes": [],
            "region_sub_category_matrix": [],
        }

    def _agg_group(group_col: str) -> List[Dict[str, Any]]:
        grp = (
            filtered.groupby(group_col)
            .agg(
                sales=("Sales", "sum"),
                profit=("Profit", "sum"),
                quantity=("Quantity", "sum"),
                orders=("Order ID", "nunique"),
                line_items=("Row ID", "count"),
                avg_discount=("Discount", "mean"),
                avg_delivery_days=("Delivery Days", "mean"),
            )
            .sort_values("sales", ascending=False)
        )
        out: List[Dict[str, Any]] = []
        for key, r in grp.iterrows():
            s = float(r["sales"])
            p = float(r["profit"])
            out.append(
                {
                    "name": str(key),
                    "sales": round(s, 2),
                    "profit": round(p, 2),
                    "profit_margin_pct": round((p / s * 100.0) if s > 0 else 0.0, 2),
                    "quantity": int(r["quantity"]),
                    "orders": int(r["orders"]),
                    "line_items": int(r["line_items"]),
                    "avg_discount_pct": round(float(r["avg_discount"]) * 100.0, 2),
                    "avg_delivery_days": round(float(r["avg_delivery_days"]), 2),
                }
            )
        return out

    states_raw = (
        filtered.groupby(["State", "Region"])
        .agg(
            sales=("Sales", "sum"),
            profit=("Profit", "sum"),
            quantity=("Quantity", "sum"),
            orders=("Order ID", "nunique"),
            avg_discount=("Discount", "mean"),
        )
        .reset_index()
        .sort_values("sales", ascending=False)
    )
    states = [
        {
            "state": str(r["State"]),
            "region": str(r["Region"]),
            "sales": round(float(r["sales"]), 2),
            "profit": round(float(r["profit"]), 2),
            "profit_margin_pct": round(
                (float(r["profit"]) / float(r["sales"]) * 100.0) if float(r["sales"]) > 0 else 0.0, 2
            ),
            "quantity": int(r["quantity"]),
            "orders": int(r["orders"]),
            "avg_discount_pct": round(float(r["avg_discount"]) * 100.0, 2),
        }
        for _, r in states_raw.iterrows()
    ]

    city_raw = (
        filtered.groupby(["City", "State", "Region"])
        .agg(
            sales=("Sales", "sum"),
            profit=("Profit", "sum"),
            quantity=("Quantity", "sum"),
            orders=("Order ID", "nunique"),
            avg_discount=("Discount", "mean"),
        )
        .reset_index()
    )
    city_records = [
        {
            "city": str(r["City"]),
            "state": str(r["State"]),
            "region": str(r["Region"]),
            "label": f"{r['City']}, {r['State']}",
            "sales": round(float(r["sales"]), 2),
            "profit": round(float(r["profit"]), 2),
            "quantity": int(r["quantity"]),
            "orders": int(r["orders"]),
            "avg_discount_pct": round(float(r["avg_discount"]) * 100.0, 2),
        }
        for _, r in city_raw.iterrows()
    ]
    top_cities = sorted(city_records, key=lambda x: x["sales"], reverse=True)[:15]
    bottom_cities = sorted(city_records, key=lambda x: x["profit"])[:15]

    matrix_grp = (
        filtered.groupby(["Region", "Sub-Category"])
        .agg(sales=("Sales", "sum"), profit=("Profit", "sum"), avg_discount=("Discount", "mean"))
        .reset_index()
    )
    region_sub_matrix = [
        {
            "region": str(r["Region"]),
            "sub_category": str(r["Sub-Category"]),
            "sales": round(float(r["sales"]), 2),
            "profit": round(float(r["profit"]), 2),
            "avg_discount_pct": round(float(r["avg_discount"]) * 100.0, 2),
        }
        for _, r in matrix_grp.iterrows()
    ]

    return {
        "regions": _agg_group("Region"),
        "states": states,
        "top_cities": top_cities,
        "bottom_cities": bottom_cities,
        "segments": _agg_group("Segment"),
        "ship_modes": _agg_group("Ship Mode"),
        "region_sub_category_matrix": region_sub_matrix,
    }


def build_products_payload(
    df: pd.DataFrame,
    start_date: Optional[str] = None,
    end_date: Optional[str] = None,
    region: Optional[str] = None,
    sub_category: Optional[str] = None,
) -> Dict[str, Any]:
    """Build sub-category performance, product profitability rankings, and discount-profit analysis."""
    filtered = filter_transactions(
        df, start_date=start_date, end_date=end_date, region=region, sub_category=sub_category
    )
    if filtered.empty:
        return {
            "sub_categories": [],
            "top_revenue_products": [],
            "most_profitable_products": [],
            "loss_making_products": [],
            "discount_buckets": [],
            "discount_profit_correlation": None,
        }

    sub_grp = (
        filtered.groupby("Sub-Category")
        .agg(
            sales=("Sales", "sum"),
            profit=("Profit", "sum"),
            quantity=("Quantity", "sum"),
            orders=("Order ID", "nunique"),
            avg_discount=("Discount", "mean"),
            loss_count=("Profit", lambda s: int((s < 0).sum())),
            line_items=("Row ID", "count"),
        )
        .sort_values("sales", ascending=False)
    )
    sub_categories = []
    for sub_name, r in sub_grp.iterrows():
        s = float(r["sales"])
        p = float(r["profit"])
        sub_categories.append(
            {
                "sub_category": str(sub_name),
                "sales": round(s, 2),
                "profit": round(p, 2),
                "profit_margin_pct": round((p / s * 100.0) if s > 0 else 0.0, 2),
                "quantity": int(r["quantity"]),
                "orders": int(r["orders"]),
                "avg_discount_pct": round(float(r["avg_discount"]) * 100.0, 2),
                "loss_rate_pct": round((int(r["loss_count"]) / max(int(r["line_items"]), 1)) * 100.0, 2),
            }
        )

    prod_grp = (
        filtered.groupby("Product Name")
        .agg(
            product_id=("Product ID", "first"),
            sub_category=("Sub-Category", "first"),
            sales=("Sales", "sum"),
            profit=("Profit", "sum"),
            quantity=("Quantity", "sum"),
            orders=("Order ID", "nunique"),
            avg_discount=("Discount", "mean"),
        )
        .reset_index()
    )
    prod_list = []
    for _, r in prod_grp.iterrows():
        s = float(r["sales"])
        p = float(r["profit"])
        pname = str(r["Product Name"])
        prod_list.append(
            {
                "product_id": str(r["product_id"]),
                "product_name": pname,
                "short_name": pname[:40] + ("…" if len(pname) > 40 else ""),
                "sub_category": str(r["sub_category"]),
                "sales": round(s, 2),
                "profit": round(p, 2),
                "profit_margin_pct": round((p / s * 100.0) if s > 0 else 0.0, 2),
                "quantity": int(r["quantity"]),
                "orders": int(r["orders"]),
                "avg_discount_pct": round(float(r["avg_discount"]) * 100.0, 2),
            }
        )

    top_revenue = sorted(prod_list, key=lambda x: x["sales"], reverse=True)[:15]
    most_profitable = sorted(prod_list, key=lambda x: x["profit"], reverse=True)[:15]
    loss_making = [p for p in sorted(prod_list, key=lambda x: x["profit"]) if p["profit"] < 0][:15]

    # Discount buckets analysis
    temp = filtered.copy()
    bins = [-0.001, 0.0, 0.2, 0.4, 1.0]
    labels = ["0% (No Discount)", "1% – 20%", "21% – 40%", "41%+"]
    temp["discount_bucket"] = pd.cut(temp["Discount"], bins=bins, labels=labels)
    bkt_grp = temp.groupby("discount_bucket", observed=False).agg(
        transactions=("Row ID", "count"),
        sales=("Sales", "sum"),
        profit=("Profit", "sum"),
        avg_profit=("Profit", "mean"),
        loss_count=("Profit", lambda s: int((s < 0).sum())),
    )
    discount_buckets = []
    for label, r in bkt_grp.iterrows():
        s = float(r["sales"])
        p = float(r["profit"])
        cnt = int(r["transactions"])
        discount_buckets.append(
            {
                "bucket": str(label),
                "transactions": cnt,
                "sales": round(s, 2),
                "profit": round(p, 2),
                "avg_profit": round(float(r["avg_profit"]) if cnt > 0 else 0.0, 2),
                "profit_margin_pct": round((p / s * 100.0) if s > 0 else 0.0, 2),
                "loss_rate_pct": round((int(r["loss_count"]) / max(cnt, 1)) * 100.0, 2),
            }
        )

    corr_val = (
        round(float(filtered["Discount"].corr(filtered["Profit"])), 4)
        if len(filtered) > 2 and filtered["Discount"].std() > 0
        else None
    )

    return {
        "sub_categories": sub_categories,
        "top_revenue_products": top_revenue,
        "most_profitable_products": most_profitable,
        "loss_making_products": loss_making,
        "discount_buckets": discount_buckets,
        "discount_profit_correlation": corr_val,
    }


def query_explorer_records(
    df: pd.DataFrame,
    search: Optional[str] = None,
    region: Optional[str] = None,
    sub_category: Optional[str] = None,
    segment: Optional[str] = None,
    ship_mode: Optional[str] = None,
    profitability: Optional[str] = None,
    start_date: Optional[str] = None,
    end_date: Optional[str] = None,
    sort_by: str = "Order Date",
    sort_dir: str = "desc",
    page: int = 1,
    page_size: int = 25,
) -> Dict[str, Any]:
    """Filter, search, sort, and paginate dataset rows for Dataset Explorer."""
    filtered = filter_transactions(
        df,
        start_date=start_date,
        end_date=end_date,
        region=region,
        sub_category=sub_category,
        segment=segment,
        ship_mode=ship_mode,
    )

    if profitability == "profitable":
        filtered = filtered.loc[filtered["Profit"] > 0]
    elif profitability == "loss_making":
        filtered = filtered.loc[filtered["Profit"] < 0]

    if search and search.strip():
        q = search.strip().lower()
        search_cols = [
            "Order ID",
            "Customer Name",
            "Customer ID",
            "City",
            "State",
            "Product Name",
            "Product ID",
            "Sub-Category",
            "Region",
        ]
        mask = pd.Series(False, index=filtered.index)
        for col in search_cols:
            mask |= filtered[col].astype(str).str.lower().str.contains(q, regex=False)
        filtered = filtered.loc[mask]

    valid_sort_cols = set(EXPECTED_COLUMNS)
    sort_col = sort_by if sort_by in valid_sort_cols else "Order Date"
    ascending = sort_dir.lower() == "asc"
    filtered = filtered.sort_values(sort_col, ascending=ascending, kind="mergesort")

    total_matched = int(len(filtered))
    total_pages = max(1, (total_matched + page_size - 1) // page_size)
    safe_page = max(1, min(page, total_pages))
    start_idx = (safe_page - 1) * page_size
    page_df = filtered.iloc[start_idx : start_idx + page_size]

    records: List[Dict[str, Any]] = []
    for _, r in page_df.iterrows():
        records.append(
            {
                "row_id": int(r["Row ID"]),
                "order_id": str(r["Order ID"]),
                "order_date": str(r["Order Date Str"]),
                "ship_date": str(r["Ship Date Str"]),
                "ship_mode": str(r["Ship Mode"]),
                "customer_id": str(r["Customer ID"]),
                "customer_name": str(r["Customer Name"]),
                "segment": str(r["Segment"]),
                "city": str(r["City"]),
                "state": str(r["State"]),
                "postal_code": str(r["Postal Code Str"]),
                "region": str(r["Region"]),
                "product_id": str(r["Product ID"]),
                "category": str(r["Category"]),
                "sub_category": str(r["Sub-Category"]),
                "product_name": str(r["Product Name"]),
                "sales": round(float(r["Sales"]), 2),
                "quantity": int(r["Quantity"]),
                "discount": round(float(r["Discount"]) * 100.0, 1),
                "profit": round(float(r["Profit"]), 2),
                "profit_margin_pct": round(float(r["Profit Margin Pct"]), 2),
            }
        )

    return {
        "total_records": total_matched,
        "page": safe_page,
        "page_size": page_size,
        "total_pages": total_pages,
        "sort_by": sort_col,
        "sort_dir": "asc" if ascending else "desc",
        "summary": _compute_kpis(filtered),
        "records": records,
        "filtered_df": filtered,
    }
