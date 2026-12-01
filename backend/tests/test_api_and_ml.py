"""Backend integration and ML validation tests for SalesIQ."""

from __future__ import annotations

import sys
from pathlib import Path

import numpy as np
import pandas as pd
import pytest
from fastapi.testclient import TestClient

BACKEND_ROOT = Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from app.data.features import add_causal_features_to_monthly, aggregate_monthly  # noqa: E402
from app.data.loader import load_and_validate_dataset  # noqa: E402
from app.main import app  # noqa: E402
from app.ml.evaluator import compute_regression_metrics  # noqa: E402


def test_dataset_loading_cp1252_and_quality():
    ds = load_and_validate_dataset()
    assert ds.encoding_used == "cp1252"
    assert len(ds.df) == 2121
    assert ds.quality_report["column_count"] == 21
    assert ds.quality_report["remaining_missing_values"] == 0
    assert ds.quality_report["date_range"]["months_covered"] == 48
    assert ds.quality_report["near_duplicates_detected"] == 1
    assert not ds.df["Product Name"].str.contains("Ò|Ó", regex=True).any()


def test_no_future_leakage_in_causal_features():
    ds = load_and_validate_dataset()
    monthly = aggregate_monthly(ds.df)
    # Perturb the final month drastically and ensure features for earlier months are unchanged
    perturbed = monthly.copy()
    perturbed.loc[perturbed.index[-1], "sales"] = 9_999_999.0

    feat_orig = add_causal_features_to_monthly(monthly, min_history=6)
    feat_pert = add_causal_features_to_monthly(perturbed, min_history=6)

    # All rows prior to the last month must have identical features
    pd.testing.assert_frame_equal(
        feat_orig.iloc[:-1].drop(columns=["target_sales"]),
        feat_pert.iloc[:-1].drop(columns=["target_sales"]),
    )


def test_mape_handles_zero_values():
    y_true = np.array([0.0, 100.0, 200.0])
    y_pred = np.array([10.0, 110.0, 180.0])
    metrics = compute_regression_metrics(y_true, y_pred)
    assert metrics["zero_actuals_excluded"] == 1
    assert metrics["mape"] == pytest.approx(10.0, rel=1e-3)


def test_api_endpoints_end_to_end():
    with TestClient(app) as client:
        health = client.get("/api/health")
        assert health.status_code == 200
        assert health.json()["records"] == 2121

        overview = client.get("/api/overview")
        assert overview.status_code == 200
        ov_data = overview.json()
        assert ov_data["kpis"]["total_orders"] == 1764
        assert ov_data["kpis"]["total_quantity"] == 8028
        assert len(ov_data["charts"]["monthly_series"]) == 48
        assert len(ov_data["charts"]["top_10_products"]) == 10

        # Filtered overview
        ov_west = client.get("/api/overview", params={"region": "West", "sub_category": "Chairs"})
        assert ov_west.status_code == 200
        assert ov_west.json()["kpis"]["total_sales"] < ov_data["kpis"]["total_sales"]

        ds_info = client.get("/api/dataset/info")
        assert ds_info.status_code == 200
        assert len(ds_info.json()["columns"]) == 21

        explorer = client.get("/api/dataset/records", params={"search": "Henderson", "page_size": 10})
        assert explorer.status_code == 200
        assert explorer.json()["total_records"] > 0

        trends = client.get("/api/sales/trends")
        assert trends.status_code == 200
        assert len(trends.json()["monthly"]) == 48
        assert "diagnostics" in trends.json()

        regional = client.get("/api/sales/regional")
        assert regional.status_code == 200
        assert len(regional.json()["regions"]) == 4

        products = client.get("/api/sales/products")
        assert products.status_code == 200
        assert len(products.json()["sub_categories"]) == 4

        perf = client.get("/api/models/performance")
        assert perf.status_code == 200
        perf_data = perf.json()
        assert len(perf_data["leaderboard"]) == 6
        assert perf_data["best_model"]["model_id"] in {
            "sarima",
            "holt_winters",
            "random_forest",
            "xgboost",
            "seasonal_naive",
            "naive",
        }
        assert len(perf_data["xgboost_shap_summary"]) > 0

        train_resp = client.post("/api/forecast/train", json={"test_months": 12})
        assert train_resp.status_code == 200
        assert train_resp.json()["split"]["test_months"] == 12

        predict_resp = client.post("/api/forecast/predict", json={"model_id": "auto", "horizon": 6})
        assert predict_resp.status_code == 200
        pred_data = predict_resp.json()
        assert len(pred_data["forecast"]) == 6
        assert pred_data["summary"]["expected_total_revenue"] > 0

        insights_resp = client.get("/api/insights")
        assert insights_resp.status_code == 200
        assert len(insights_resp.json()["insights"]) >= 6

        sim_resp = client.post(
            "/api/simulator/run",
            json={
                "expected_sales_growth_pct": 12.0,
                "discount_pct": 10.0,
                "quantity_adjustment_pct": 5.0,
                "horizon": 6,
            },
        )
        assert sim_resp.status_code == 200
        sim_data = sim_resp.json()
        assert len(sim_data["monthly_comparison"]) == 6
        assert sim_data["impact_summary"]["simulated_total_profit"] > sim_data["impact_summary"]["baseline_total_profit"]

        # Exports
        csv_pred = client.get("/api/export/predictions.csv", params={"horizon": 6})
        assert csv_pred.status_code == 200
        assert "Predicted_Sales" in csv_pred.text

        csv_mod = client.get("/api/export/models.csv")
        assert csv_mod.status_code == 200
        assert "RMSE" in csv_mod.text

        csv_ds = client.get("/api/export/dataset.csv", params={"region": "West"})
        assert csv_ds.status_code == 200
        assert "West" in csv_ds.text

        pdf_resp = client.get("/api/export/report.pdf", params={"horizon": 6})
        assert pdf_resp.status_code == 200
        assert pdf_resp.content[:4] == b"%PDF"


def test_custom_forecast_csv_and_values():
    """Verify sample CSV, inspect-csv, predict-csv, and short/long predict-values flows."""
    with TestClient(app) as client:
        sample_resp = client.get("/api/custom-forecast/sample-csv")
        assert sample_resp.status_code == 200
        assert "Date,Sales" in sample_resp.text
        sample_bytes = sample_resp.content

        inspect_resp = client.post(
            "/api/custom-forecast/inspect-csv",
            files={"file": ("sample.csv", sample_bytes, "text/csv")},
        )
        assert inspect_resp.status_code == 200
        inspect_data = inspect_resp.json()
        assert inspect_data["guessed_date_column"] == "Date"
        assert inspect_data["guessed_sales_column"] == "Sales"
        assert inspect_data["row_count"] == 24

        predict_csv_resp = client.post(
            "/api/custom-forecast/predict-csv",
            files={"file": ("sample.csv", sample_bytes, "text/csv")},
            data={
                "date_column": "Date",
                "sales_column": "Sales",
                "horizon": "6",
                "model_id": "auto",
            },
        )
        assert predict_csv_resp.status_code == 200
        csv_pred = predict_csv_resp.json()
        assert len(csv_pred["forecast"]) == 6
        assert csv_pred["summary"]["expected_total_revenue"] > 0
        assert csv_pred["selected_model"]["model_name"]

        # Short 6-month series (adaptive short-history branch)
        short_values = [
            {"year_month": f"2025-0{m}", "sales": 10000 + m * 650}
            for m in range(1, 7)
        ]
        short_resp = client.post(
            "/api/custom-forecast/predict-values",
            json={"values": short_values, "horizon": 3, "model_id": "auto"},
        )
        assert short_resp.status_code == 200
        short_pred = short_resp.json()
        assert len(short_pred["forecast"]) == 3
        assert short_pred["summary"]["expected_total_revenue"] > 0

        # Longer 16-month series (full validation + tree/stat models branch)
        long_values = [
            {
                "year_month": f"{2024 + (i // 12)}-{(i % 12) + 1:02d}",
                "sales": 12000 + (i * 380) + (2500 if (i % 12) in (10, 11) else 0),
            }
            for i in range(16)
        ]
        long_resp = client.post(
            "/api/custom-forecast/predict-values",
            json={"values": long_values, "horizon": 6, "model_id": "auto"},
        )
        assert long_resp.status_code == 200
        long_pred = long_resp.json()
        assert len(long_pred["forecast"]) == 6
        assert long_pred["summary"]["expected_total_revenue"] > 0
