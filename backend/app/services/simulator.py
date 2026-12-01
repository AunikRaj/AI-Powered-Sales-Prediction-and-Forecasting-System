"""Interactive What-If Business Simulator with empirical discount-margin calibration."""

from __future__ import annotations

from typing import Any, Dict, List

import numpy as np
import pandas as pd
from scipy import stats

from app.ml.evaluator import generate_future_forecast


def run_business_simulation(
    df: pd.DataFrame,
    monthly_df: pd.DataFrame,
    evaluation_result: Dict[str, Any],
    expected_sales_growth_pct: float = 10.0,
    discount_pct: float = 17.4,
    quantity_adjustment_pct: float = 5.0,
    horizon: int = 6,
    model_id: str = "auto",
) -> Dict[str, Any]:
    """Simulate hypothetical revenue and profit scenarios relative to the baseline forecast."""
    baseline_fc = generate_future_forecast(
        monthly_df=monthly_df,
        evaluation_result=evaluation_result,
        model_id=model_id,
        horizon=horizon,
    )

    # Estimate empirical margin sensitivity to discount directly from historical transactions
    disc_pct_series = df["Discount"].astype(float).values * 100.0
    margin_pct_series = np.where(
        df["Sales"].values > 0, (df["Profit"].values / df["Sales"].values) * 100.0, 0.0
    )
    slope_margin_per_disc, intercept_margin, r_val, p_val, _ = stats.linregress(
        disc_pct_series, margin_pct_series
    )

    hist_avg_discount_pct = float(np.mean(disc_pct_series))
    hist_total_sales = float(df["Sales"].sum())
    hist_total_profit = float(df["Profit"].sum())
    hist_agg_margin_pct = (hist_total_profit / hist_total_sales * 100.0) if hist_total_sales > 0 else 0.0

    # Baseline forecast assumes historical aggregate margin at historical avg discount
    baseline_margin_rate = hist_agg_margin_pct / 100.0

    # Simulated margin shifts according to empirical discount-margin slope
    discount_delta_pp = discount_pct - hist_avg_discount_pct
    simulated_margin_pct = hist_agg_margin_pct + (slope_margin_per_disc * discount_delta_pp)
    simulated_margin_pct = float(np.clip(simulated_margin_pct, -60.0, 45.0))
    simulated_margin_rate = simulated_margin_pct / 100.0

    # Revenue multiplier combines expected sales growth assumption, quantity scaling, and net price realization
    growth_mult = 1.0 + (expected_sales_growth_pct / 100.0)
    qty_mult = 1.0 + (quantity_adjustment_pct / 100.0)
    # Net price realization change from discount adjustment relative to historical baseline
    price_realization_mult = max(0.25, (1.0 - discount_pct / 100.0) / max(1.0 - hist_avg_discount_pct / 100.0, 0.25))
    combined_rev_mult = max(0.1, growth_mult * qty_mult * price_realization_mult)

    monthly_comparison: List[Dict[str, Any]] = []
    base_rev_total = 0.0
    base_profit_total = 0.0
    sim_rev_total = 0.0
    sim_profit_total = 0.0

    for item in baseline_fc["forecast"]:
        base_rev = float(item["predicted_sales"])
        base_prof = base_rev * baseline_margin_rate
        sim_rev = base_rev * combined_rev_mult
        sim_prof = sim_rev * simulated_margin_rate

        base_rev_total += base_rev
        base_profit_total += base_prof
        sim_rev_total += sim_rev
        sim_profit_total += sim_prof

        monthly_comparison.append(
            {
                "year_month": item["year_month"],
                "baseline_revenue": round(base_rev, 2),
                "simulated_revenue": round(sim_rev, 2),
                "revenue_delta": round(sim_rev - base_rev, 2),
                "baseline_profit": round(base_prof, 2),
                "simulated_profit": round(sim_prof, 2),
                "profit_delta": round(sim_prof - base_prof, 2),
            }
        )

    rev_impact_pct = (
        ((sim_rev_total - base_rev_total) / base_rev_total * 100.0) if base_rev_total > 0 else 0.0
    )
    prof_delta = sim_profit_total - base_profit_total
    prof_impact_pct = (
        (prof_delta / abs(base_profit_total) * 100.0) if abs(base_profit_total) > 1e-6 else 0.0
    )

    return {
        "inputs": {
            "expected_sales_growth_pct": expected_sales_growth_pct,
            "discount_pct": discount_pct,
            "quantity_adjustment_pct": quantity_adjustment_pct,
            "horizon": horizon,
            "model_id": baseline_fc["selected_model"]["model_id"],
            "model_name": baseline_fc["selected_model"]["model_name"],
        },
        "historical_calibration": {
            "historical_avg_discount_pct": round(hist_avg_discount_pct, 2),
            "historical_aggregate_margin_pct": round(hist_agg_margin_pct, 2),
            "empirical_margin_slope_per_1pp_discount": round(float(slope_margin_per_disc), 4),
            "empirical_r_squared": round(float(r_val ** 2), 4),
            "empirical_p_value": float(p_val),
            "simulated_margin_pct": round(simulated_margin_pct, 2),
            "combined_revenue_multiplier": round(float(combined_rev_mult), 4),
        },
        "impact_summary": {
            "baseline_total_revenue": round(base_rev_total, 2),
            "simulated_total_revenue": round(sim_rev_total, 2),
            "revenue_impact_amount": round(sim_rev_total - base_rev_total, 2),
            "revenue_impact_pct": round(float(rev_impact_pct), 2),
            "baseline_total_profit": round(base_profit_total, 2),
            "simulated_total_profit": round(sim_profit_total, 2),
            "profit_impact_amount": round(float(prof_delta), 2),
            "profit_impact_pct": round(float(prof_impact_pct), 2),
        },
        "monthly_comparison": monthly_comparison,
        "disclaimer": (
            "IMPORTANT: What-If simulator outputs are hypothetical scenario estimates derived from "
            "user-specified growth/volume assumptions and historical linear discount-to-margin correlation "
            f"(slope = {slope_margin_per_disc:.2f} pp margin per 1 pp discount). They are directional "
            "sensitivity projections, NOT causal guarantees of future business outcomes."
        ),
    }
