"""REST API endpoints for SalesIQ analytics, forecasting, insights, simulator, and exports."""

from __future__ import annotations

from typing import Any, Dict, Optional

import pandas as pd
from fastapi import APIRouter, File, Form, HTTPException, Query, UploadFile
from fastapi.responses import Response

from app.ml.custom_forecaster import (
    forecast_custom_monthly_series,
    inspect_uploaded_csv,
    prepare_monthly_df_from_csv,
)
from app.ml.evaluator import generate_future_forecast
from app.models.schemas import (
    CustomValuesPredictRequest,
    PredictRequest,
    PreprocessingSettingsRequest,
    SimulatorRequest,
    TrainRequest,
)
from app.services.analytics import (
    build_overview_payload,
    build_products_payload,
    build_regional_payload,
    build_sales_trends_payload,
    query_explorer_records,
)
from app.services.insights import generate_business_insights
from app.services.reports import (
    build_forecast_csv_bytes,
    build_model_comparison_csv_bytes,
    dataframe_to_csv_bytes,
    generate_executive_pdf_bytes,
)
from app.services.simulator import run_business_simulation
from app.services.state import app_state

router = APIRouter(prefix="/api", tags=["SalesIQ API"])


@router.get("/health")
def health_check() -> Dict[str, Any]:
    """Verify API readiness and dataset availability."""
    ds = app_state.get_dataset()
    return {
        "status": "ok",
        "dataset": ds.quality_report["file_name"],
        "records": ds.quality_report["cleaned_records"],
        "encoding": ds.encoding_used,
    }


@router.get("/overview")
def get_overview(
    start_date: Optional[str] = Query(default=None),
    end_date: Optional[str] = Query(default=None),
    region: Optional[str] = Query(default=None),
    sub_category: Optional[str] = Query(default=None),
) -> Dict[str, Any]:
    """Return Overview KPIs, dynamic filters, and all 8 overview chart datasets."""
    ds = app_state.get_dataset()
    evaluation = app_state.get_or_train_evaluation()
    return build_overview_payload(
        ds.df,
        start_date=start_date,
        end_date=end_date,
        region=region,
        sub_category=sub_category,
        evaluation_result=evaluation,
    )


@router.get("/dataset/info")
def get_dataset_info() -> Dict[str, Any]:
    """Return data quality profile, schema metadata, missing values, and duplicate audit."""
    ds = app_state.get_dataset()
    return ds.quality_report


@router.get("/dataset/records")
def get_dataset_records(
    search: Optional[str] = Query(default=None),
    region: Optional[str] = Query(default=None),
    sub_category: Optional[str] = Query(default=None),
    segment: Optional[str] = Query(default=None),
    ship_mode: Optional[str] = Query(default=None),
    profitability: Optional[str] = Query(default=None),
    start_date: Optional[str] = Query(default=None),
    end_date: Optional[str] = Query(default=None),
    sort_by: str = Query(default="Order Date"),
    sort_dir: str = Query(default="desc"),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=25, ge=5, le=100),
) -> Dict[str, Any]:
    """Search, sort, filter, and paginate records for the Dataset Explorer."""
    ds = app_state.get_dataset()
    res = query_explorer_records(
        ds.df,
        search=search,
        region=region,
        sub_category=sub_category,
        segment=segment,
        ship_mode=ship_mode,
        profitability=profitability,
        start_date=start_date,
        end_date=end_date,
        sort_by=sort_by,
        sort_dir=sort_dir,
        page=page,
        page_size=page_size,
    )
    res.pop("filtered_df", None)
    return res


@router.get("/sales/trends")
def get_sales_trends(
    start_date: Optional[str] = Query(default=None),
    end_date: Optional[str] = Query(default=None),
    region: Optional[str] = Query(default=None),
    sub_category: Optional[str] = Query(default=None),
) -> Dict[str, Any]:
    """Return monthly, weekly, YoY matrix, and statistical trend diagnostics."""
    ds = app_state.get_dataset()
    return build_sales_trends_payload(
        ds.df,
        start_date=start_date,
        end_date=end_date,
        region=region,
        sub_category=sub_category,
    )


@router.get("/sales/regional")
def get_regional_sales(
    start_date: Optional[str] = Query(default=None),
    end_date: Optional[str] = Query(default=None),
    sub_category: Optional[str] = Query(default=None),
) -> Dict[str, Any]:
    """Return regional, state, city, segment, and shipping mode analytics."""
    ds = app_state.get_dataset()
    return build_regional_payload(
        ds.df, start_date=start_date, end_date=end_date, sub_category=sub_category
    )


@router.get("/sales/products")
def get_product_sales(
    start_date: Optional[str] = Query(default=None),
    end_date: Optional[str] = Query(default=None),
    region: Optional[str] = Query(default=None),
    sub_category: Optional[str] = Query(default=None),
) -> Dict[str, Any]:
    """Return sub-category, top/bottom product profitability, and discount impact analytics."""
    ds = app_state.get_dataset()
    return build_products_payload(
        ds.df,
        start_date=start_date,
        end_date=end_date,
        region=region,
        sub_category=sub_category,
    )


@router.post("/forecast/train")
def train_forecast_models(payload: TrainRequest) -> Dict[str, Any]:
    """Train and chronologically evaluate all 6 forecasting approaches."""
    try:
        if payload.deduplicate_near_duplicates != app_state.deduplicate_near_duplicates:
            app_state.update_settings(
                deduplicate_near_duplicates=payload.deduplicate_near_duplicates,
                test_months=payload.test_months,
            )
        return app_state.get_or_train_evaluation(
            region=payload.region,
            sub_category=payload.sub_category,
            test_months=payload.test_months,
            force_retrain=True,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Training error: {exc}") from exc


@router.post("/forecast/predict")
def predict_future_sales(payload: PredictRequest) -> Dict[str, Any]:
    """Generate 3, 6, or 12-month future forecasts using selected or auto-best model."""
    try:
        evaluation = app_state.get_or_train_evaluation(
            region=payload.region, sub_category=payload.sub_category
        )
        monthly_df = app_state.get_scoped_monthly(
            region=payload.region, sub_category=payload.sub_category
        )
        return generate_future_forecast(
            monthly_df=monthly_df,
            evaluation_result=evaluation,
            model_id=payload.model_id,
            horizon=payload.horizon,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Forecasting error: {exc}") from exc


@router.get("/models/performance")
def get_models_performance(
    region: Optional[str] = Query(default=None),
    sub_category: Optional[str] = Query(default=None),
) -> Dict[str, Any]:
    """Return model comparison leaderboard, residuals, feature importances, and TreeSHAP."""
    try:
        return app_state.get_or_train_evaluation(region=region, sub_category=sub_category)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.get("/insights")
def get_business_insights() -> Dict[str, Any]:
    """Return automated statistical business insights and actionable recommendations."""
    ds = app_state.get_dataset()
    evaluation = app_state.get_or_train_evaluation()
    return generate_business_insights(ds.df, evaluation_result=evaluation)


@router.post("/simulator/run")
def run_simulator(payload: SimulatorRequest) -> Dict[str, Any]:
    """Execute What-If business scenario simulation against baseline ML forecast."""
    try:
        ds = app_state.get_dataset()
        evaluation = app_state.get_or_train_evaluation()
        monthly_df = app_state.get_scoped_monthly()
        return run_business_simulation(
            df=ds.df,
            monthly_df=monthly_df,
            evaluation_result=evaluation,
            expected_sales_growth_pct=payload.expected_sales_growth_pct,
            discount_pct=payload.discount_pct,
            quantity_adjustment_pct=payload.quantity_adjustment_pct,
            horizon=payload.horizon,
            model_id=payload.model_id,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.get("/settings")
def get_settings() -> Dict[str, Any]:
    """Return active preprocessing and validation settings."""
    ds = app_state.get_dataset()
    return {
        "deduplicate_near_duplicates": app_state.deduplicate_near_duplicates,
        "test_months": app_state.test_months,
        "dataset_file": ds.quality_report["file_name"],
        "encoding_used": ds.encoding_used,
        "active_records": ds.quality_report["cleaned_records"],
        "near_duplicates_detected": ds.quality_report["near_duplicates_detected"],
    }


@router.post("/settings")
def update_settings(payload: PreprocessingSettingsRequest) -> Dict[str, Any]:
    """Update preprocessing / validation settings and retrain models cleanly."""
    evaluation = app_state.update_settings(
        deduplicate_near_duplicates=payload.deduplicate_near_duplicates,
        test_months=payload.test_months,
    )
    ds = app_state.get_dataset()
    return {
        "status": "updated",
        "deduplicate_near_duplicates": app_state.deduplicate_near_duplicates,
        "test_months": app_state.test_months,
        "active_records": ds.quality_report["cleaned_records"],
        "best_model": evaluation["best_model"],
    }


@router.get("/export/predictions.csv")
def export_predictions_csv(
    model_id: str = Query(default="auto"),
    horizon: int = Query(default=6),
    region: Optional[str] = Query(default=None),
    sub_category: Optional[str] = Query(default=None),
) -> Response:
    """Download future predictions as CSV."""
    if horizon not in (3, 6, 12):
        raise HTTPException(status_code=400, detail="horizon must be 3, 6, or 12.")
    evaluation = app_state.get_or_train_evaluation(region=region, sub_category=sub_category)
    monthly_df = app_state.get_scoped_monthly(region=region, sub_category=sub_category)
    forecast_payload = generate_future_forecast(
        monthly_df=monthly_df,
        evaluation_result=evaluation,
        model_id=model_id,
        horizon=horizon,
    )
    csv_bytes = build_forecast_csv_bytes(forecast_payload)
    return Response(
        content=csv_bytes,
        media_type="text/csv",
        headers={"Content-Disposition": f'attachment; filename="salesiq_forecast_{horizon}m.csv"'},
    )


@router.get("/export/models.csv")
def export_models_csv() -> Response:
    """Download model comparison metrics as CSV."""
    evaluation = app_state.get_or_train_evaluation()
    csv_bytes = build_model_comparison_csv_bytes(evaluation)
    return Response(
        content=csv_bytes,
        media_type="text/csv",
        headers={"Content-Disposition": 'attachment; filename="salesiq_model_comparison.csv"'},
    )


@router.get("/export/dataset.csv")
def export_filtered_dataset_csv(
    search: Optional[str] = Query(default=None),
    region: Optional[str] = Query(default=None),
    sub_category: Optional[str] = Query(default=None),
    segment: Optional[str] = Query(default=None),
    ship_mode: Optional[str] = Query(default=None),
    profitability: Optional[str] = Query(default=None),
    start_date: Optional[str] = Query(default=None),
    end_date: Optional[str] = Query(default=None),
    sort_by: str = Query(default="Order Date"),
    sort_dir: str = Query(default="desc"),
) -> Response:
    """Download filtered transactional records as CSV."""
    ds = app_state.get_dataset()
    res = query_explorer_records(
        ds.df,
        search=search,
        region=region,
        sub_category=sub_category,
        segment=segment,
        ship_mode=ship_mode,
        profitability=profitability,
        start_date=start_date,
        end_date=end_date,
        sort_by=sort_by,
        sort_dir=sort_dir,
        page=1,
        page_size=len(ds.df) + 1,
    )
    export_cols = [
        "Row ID",
        "Order ID",
        "Order Date Str",
        "Ship Date Str",
        "Ship Mode",
        "Customer ID",
        "Customer Name",
        "Segment",
        "Country",
        "City",
        "State",
        "Postal Code Str",
        "Region",
        "Product ID",
        "Category",
        "Sub-Category",
        "Product Name",
        "Sales",
        "Quantity",
        "Discount",
        "Profit",
    ]
    csv_bytes = dataframe_to_csv_bytes(res["filtered_df"][export_cols])
    return Response(
        content=csv_bytes,
        media_type="text/csv",
        headers={"Content-Disposition": 'attachment; filename="salesiq_filtered_dataset.csv"'},
    )


@router.get("/export/report.pdf")
def export_executive_pdf(
    model_id: str = Query(default="auto"),
    horizon: int = Query(default=6),
) -> Response:
    """Generate and download a professional SalesIQ PDF executive report."""
    if horizon not in (3, 6, 12):
        raise HTTPException(status_code=400, detail="horizon must be 3, 6, or 12.")
    ds = app_state.get_dataset()
    evaluation = app_state.get_or_train_evaluation()
    monthly_df = app_state.get_scoped_monthly()
    overview = build_overview_payload(ds.df, evaluation_result=evaluation)
    forecast_payload = generate_future_forecast(
        monthly_df=monthly_df,
        evaluation_result=evaluation,
        model_id=model_id,
        horizon=horizon,
    )
    insights_payload = generate_business_insights(ds.df, evaluation_result=evaluation)
    regional_payload = build_regional_payload(ds.df)
    products_payload = build_products_payload(ds.df)

    pdf_bytes = generate_executive_pdf_bytes(
        overview=overview,
        forecast_payload=forecast_payload,
        evaluation_result=evaluation,
        insights_payload=insights_payload,
        regional_payload=regional_payload,
        products_payload=products_payload,
    )
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="SalesIQ_Executive_Report_{horizon}M.pdf"'},
    )


@router.post("/custom-forecast/inspect-csv")
async def custom_inspect_csv(file: UploadFile = File(...)) -> Dict[str, Any]:
    """Inspect user-uploaded CSV and auto-detect date & sales columns."""
    try:
        raw = await file.read()
        if not raw:
            raise ValueError("Uploaded file is empty.")
        return inspect_uploaded_csv(raw, filename=file.filename or "upload.csv")
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Invalid CSV file: {exc}") from exc


@router.post("/custom-forecast/predict-csv")
async def custom_predict_csv(
    file: UploadFile = File(...),
    date_column: str = Form(...),
    sales_column: str = Form(...),
    horizon: int = Form(default=6),
    model_id: str = Form(default="auto"),
) -> Dict[str, Any]:
    """Train ML models on a user-uploaded CSV and predict future sales."""
    if horizon not in (3, 6, 12):
        raise HTTPException(status_code=400, detail="horizon must be 3, 6, or 12.")
    try:
        raw = await file.read()
        monthly_df, meta = prepare_monthly_df_from_csv(
            raw, date_column=date_column, sales_column=sales_column
        )
        return forecast_custom_monthly_series(
            monthly_df=monthly_df,
            horizon=horizon,
            model_id=model_id,
            source_meta=meta,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Custom CSV forecasting error: {exc}") from exc


@router.post("/custom-forecast/predict-values")
def custom_predict_values(payload: CustomValuesPredictRequest) -> Dict[str, Any]:
    """Train ML models on manually entered historical sales values and predict future months."""
    try:
        try:
            start_ts = pd.to_datetime(f"{payload.start_month}-01", format="%Y-%m-%d")
        except Exception:
            start_ts = pd.to_datetime("2024-01-01")

        dates = pd.date_range(start=start_ts, periods=len(payload.values), freq="MS")
        parsed_dates = []
        sales_vals = []
        for idx, item in enumerate(payload.values):
            if item.year_month:
                dt_try = pd.to_datetime(item.year_month, errors="coerce")
                parsed_dates.append(
                    dt_try.to_period("M").to_timestamp() if pd.notna(dt_try) else dates[idx]
                )
            else:
                parsed_dates.append(dates[idx])
            sales_vals.append(float(item.sales))

        monthly_df = pd.DataFrame({"date": parsed_dates, "sales": sales_vals})
        monthly_df = monthly_df.groupby("date", as_index=False)["sales"].sum().sort_values("date")
        monthly_df["year_month"] = pd.to_datetime(monthly_df["date"]).dt.strftime("%Y-%m")

        return forecast_custom_monthly_series(
            monthly_df=monthly_df,
            horizon=payload.horizon,
            model_id=payload.model_id,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Custom values forecasting error: {exc}") from exc


@router.get("/custom-forecast/sample-csv")
def download_sample_csv() -> Response:
    """Provide a clean 24-month sample CSV template for anyone testing custom forecasts."""
    sample_rows = [
        ("2024-01-01", 11200), ("2024-02-01", 9800), ("2024-03-01", 13400),
        ("2024-04-01", 12900), ("2024-05-01", 14100), ("2024-06-01", 15600),
        ("2024-07-01", 14800), ("2024-08-01", 15200), ("2024-09-01", 18900),
        ("2024-10-01", 16400), ("2024-11-01", 22500), ("2024-12-01", 24800),
        ("2025-01-01", 12800), ("2025-02-01", 11100), ("2025-03-01", 14900),
        ("2025-04-01", 14300), ("2025-05-01", 16200), ("2025-06-01", 17400),
        ("2025-07-01", 16900), ("2025-08-01", 17500), ("2025-09-01", 21400),
        ("2025-10-01", 18700), ("2025-11-01", 25900), ("2025-12-01", 28100),
    ]
    sample_df = pd.DataFrame(sample_rows, columns=["Date", "Sales"])
    return Response(
        content=sample_df.to_csv(index=False).encode("utf-8"),
        media_type="text/csv",
        headers={"Content-Disposition": 'attachment; filename="salesiq_sample_template.csv"'},
    )

