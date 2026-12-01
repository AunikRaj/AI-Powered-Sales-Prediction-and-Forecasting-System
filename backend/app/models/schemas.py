"""Request and response schemas for SalesIQ FastAPI endpoints."""

from __future__ import annotations

from typing import Any, Dict, List, Literal, Optional
from pydantic import BaseModel, Field


class TrainRequest(BaseModel):
    """Configuration for training and evaluating forecasting models."""

    test_months: int = Field(default=12, ge=3, le=18, description="Chronological holdout months.")
    region: Optional[str] = Field(default=None, description="Optional region filter.")
    sub_category: Optional[str] = Field(default=None, description="Optional sub-category filter.")
    deduplicate_near_duplicates: bool = Field(
        default=False,
        description="Whether to drop business-key duplicate lines excluding Row ID.",
    )


class PredictRequest(BaseModel):
    """Parameters for generating future monthly forecasts."""

    model_id: str = Field(
        default="auto",
        description="Model identifier ('auto', 'sarima', 'holt_winters', 'random_forest', 'xgboost', 'naive', 'seasonal_naive').",
    )
    horizon: Literal[3, 6, 12] = Field(default=6, description="Forecast horizon in months.")
    region: Optional[str] = Field(default=None, description="Optional region filter.")
    sub_category: Optional[str] = Field(default=None, description="Optional sub-category filter.")


class SimulatorRequest(BaseModel):
    """Parameters for What-If business scenario simulation."""

    expected_sales_growth_pct: float = Field(
        default=10.0, ge=-50.0, le=100.0, description="Assumed monthly revenue growth adjustment (%)."
    )
    discount_pct: float = Field(
        default=17.4, ge=0.0, le=70.0, description="Assumed average discount rate (%)."
    )
    quantity_adjustment_pct: float = Field(
        default=5.0, ge=-50.0, le=100.0, description="Assumed unit volume adjustment (%)."
    )
    horizon: Literal[3, 6, 12] = Field(default=6, description="Simulation duration in months.")
    model_id: str = Field(default="auto", description="Baseline forecasting model identifier.")


class PreprocessingSettingsRequest(BaseModel):
    """Settings to adjust data preprocessing preferences."""

    deduplicate_near_duplicates: bool = Field(default=False)
    test_months: int = Field(default=12, ge=3, le=18)


class CustomValueEntry(BaseModel):
    """Single historical monthly observation entered manually by a user."""

    year_month: Optional[str] = Field(default=None, description="Optional YYYY-MM label.")
    sales: float = Field(..., ge=0.0, description="Observed sales revenue.")


class CustomValuesPredictRequest(BaseModel):
    """Manual historical sales series forecast request."""

    values: List[CustomValueEntry] = Field(..., min_length=3, max_length=120)
    start_month: str = Field(default="2024-01", description="Starting YYYY-MM if entries omit dates.")
    horizon: Literal[3, 6, 12] = Field(default=6)
    model_id: str = Field(default="auto")


class ApiStatusResponse(BaseModel):
    """Standard health/status response."""

    status: str
    message: str
    details: Optional[Dict[str, Any]] = None
