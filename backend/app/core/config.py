"""Application paths, dataset discovery, and configuration constants."""

from __future__ import annotations

from pathlib import Path
from typing import List


BASE_DIR: Path = Path(__file__).resolve().parents[3]
BACKEND_DIR: Path = BASE_DIR / "backend"
DATA_DIR: Path = BASE_DIR / "data"
ARTIFACTS_DIR: Path = BACKEND_DIR / "artifacts"
ARTIFACTS_DIR.mkdir(parents=True, exist_ok=True)

CANDIDATE_DATASET_FILENAMES: List[str] = [
    "stores_sales_forecasting (2).csv",
    "stores_sales_forecasting.csv",
]

EXPECTED_COLUMNS: List[str] = [
    "Row ID",
    "Order ID",
    "Order Date",
    "Ship Date",
    "Ship Mode",
    "Customer ID",
    "Customer Name",
    "Segment",
    "Country",
    "City",
    "State",
    "Postal Code",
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

ENCODINGS_TO_TRY: List[str] = ["utf-8", "utf-8-sig", "cp1252", "latin1"]

DEFAULT_TRAIN_MONTHS: int = 36
DEFAULT_TEST_MONTHS: int = 12
RANDOM_SEED: int = 42


def resolve_dataset_path() -> Path:
    """Locate the uploaded dataset CSV across workspace data and root paths."""
    search_dirs = [DATA_DIR, BASE_DIR, BACKEND_DIR]
    for directory in search_dirs:
        for filename in CANDIDATE_DATASET_FILENAMES:
            candidate = directory / filename
            if candidate.exists() and candidate.is_file():
                return candidate
    raise FileNotFoundError(
        "Dataset CSV not found. Expected 'stores_sales_forecasting (2).csv' or "
        f"'stores_sales_forecasting.csv' inside {DATA_DIR} or {BASE_DIR}."
    )
