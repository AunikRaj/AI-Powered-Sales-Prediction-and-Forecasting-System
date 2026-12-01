"""CSV ingestion with encoding fallback, schema validation, and data quality profiling."""

from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import numpy as np
import pandas as pd

from app.core.config import ENCODINGS_TO_TRY, EXPECTED_COLUMNS, resolve_dataset_path


@dataclass
class LoadedDataset:
    """Validated dataset wrapper with cleaning audit trail and quality profile."""

    df: pd.DataFrame
    dataset_path: Path
    encoding_used: str
    quality_report: Dict[str, Any]


def _read_csv_with_fallback(path: Path) -> Tuple[pd.DataFrame, str]:
    """Read CSV trying UTF-8 first, then cp1252 and latin1 fallbacks."""
    last_error: Optional[Exception] = None
    for encoding in ENCODINGS_TO_TRY:
        try:
            frame = pd.read_csv(path, encoding=encoding)
            return frame, encoding
        except UnicodeDecodeError as exc:
            last_error = exc
            continue
    raise ValueError(
        f"Unable to decode dataset {path} using encodings {ENCODINGS_TO_TRY}: {last_error}"
    )


def _parse_dates_strict(series: pd.Series) -> pd.Series:
    """Parse date strings reliably supporting M/D/YYYY and ISO formats."""
    parsed = pd.to_datetime(series, format="%m/%d/%Y", errors="coerce")
    mask = parsed.isna() & series.notna()
    if mask.any():
        parsed.loc[mask] = pd.to_datetime(series.loc[mask], errors="coerce")
    return parsed


def load_and_validate_dataset(
    path: Optional[Path] = None,
    deduplicate_near_duplicates: bool = False,
) -> LoadedDataset:
    """Load, validate, clean, and profile the Furniture Superstore CSV."""
    dataset_path = path or resolve_dataset_path()
    raw_df, encoding_used = _read_csv_with_fallback(dataset_path)

    missing_cols = [col for col in EXPECTED_COLUMNS if col not in raw_df.columns]
    if missing_cols:
        raise ValueError(f"Dataset missing required columns: {missing_cols}")

    raw_rows = int(len(raw_df))
    raw_missing_by_col = {col: int(raw_df[col].isna().sum()) for col in raw_df.columns}
    raw_total_missing = int(sum(raw_missing_by_col.values()))

    df = raw_df.copy()
    macroman_in_cp1252_map = str.maketrans({
        "Ò": '"',
        "Ó": '"',
        "š": "ö",
        "Š": "ä",
        "ˆ": "a",
    })
    for col in df.select_dtypes(include=["object", "string"]).columns:
        df[col] = df[col].astype(str).str.strip().str.translate(macroman_in_cp1252_map)
        df.loc[df[col].isin(["nan", "None", ""]), col] = np.nan

    df["Order Date"] = _parse_dates_strict(df["Order Date"])
    df["Ship Date"] = _parse_dates_strict(df["Ship Date"])
    unparsed_order_dates = int(df["Order Date"].isna().sum())
    unparsed_ship_dates = int(df["Ship Date"].isna().sum())

    numeric_cols = ["Row ID", "Postal Code", "Sales", "Quantity", "Discount", "Profit"]
    for col in numeric_cols:
        df[col] = pd.to_numeric(df[col], errors="coerce")

    # Drop records only if critical keys/dates/targets remain null after parsing
    critical_cols = ["Order ID", "Order Date", "Sales", "Quantity", "Profit"]
    before_critical_drop = len(df)
    df = df.dropna(subset=critical_cols).copy()
    dropped_critical_nulls = int(before_critical_drop - len(df))

    # Impute non-critical missing numeric values with median if any exist
    imputed_counts: Dict[str, int] = {}
    for col in ["Discount", "Postal Code"]:
        n_miss = int(df[col].isna().sum())
        if n_miss > 0:
            df[col] = df[col].fillna(float(df[col].median()))
            imputed_counts[col] = n_miss

    # Exact duplicate removal across all columns
    exact_duplicates_count = int(df.duplicated().sum())
    if exact_duplicates_count > 0:
        df = df.drop_duplicates().copy()

    # Near-duplicate detection excluding Row ID
    business_cols = [col for col in EXPECTED_COLUMNS if col != "Row ID"]
    near_dup_mask = df.duplicated(subset=business_cols, keep=False)
    near_dup_records = df.loc[near_dup_mask, ["Row ID", "Order ID", "Order Date", "Product Name", "Sales", "Quantity", "Profit"]]
    near_duplicate_extra_rows = int(df.duplicated(subset=business_cols, keep="first").sum())

    near_duplicate_examples: List[Dict[str, Any]] = []
    if not near_dup_records.empty:
        for _, row in near_dup_records.head(6).iterrows():
            near_duplicate_examples.append(
                {
                    "row_id": int(row["Row ID"]),
                    "order_id": str(row["Order ID"]),
                    "order_date": row["Order Date"].strftime("%Y-%m-%d"),
                    "product_name": str(row["Product Name"]),
                    "sales": round(float(row["Sales"]), 4),
                    "quantity": int(row["Quantity"]),
                    "profit": round(float(row["Profit"]), 4),
                }
            )

    if deduplicate_near_duplicates and near_duplicate_extra_rows > 0:
        df = df.drop_duplicates(subset=business_cols, keep="first").copy()

    # Enforce clean integer/float types and derived features
    df["Row ID"] = df["Row ID"].astype(int)
    df["Postal Code"] = df["Postal Code"].astype(int)
    df["Postal Code Str"] = df["Postal Code"].astype(str).str.zfill(5)
    df["Quantity"] = df["Quantity"].astype(int)
    df["Sales"] = df["Sales"].astype(float)
    df["Discount"] = df["Discount"].astype(float)
    df["Profit"] = df["Profit"].astype(float)

    df["Delivery Days"] = (df["Ship Date"] - df["Order Date"]).dt.days
    invalid_delivery_days = int((df["Delivery Days"] < 0).sum())
    if invalid_delivery_days > 0:
        df.loc[df["Delivery Days"] < 0, "Delivery Days"] = 0

    df["Profit Margin Pct"] = np.where(df["Sales"] > 0, (df["Profit"] / df["Sales"]) * 100.0, 0.0)
    df["Year"] = df["Order Date"].dt.year
    df["Month"] = df["Order Date"].dt.month
    df["Quarter"] = df["Order Date"].dt.quarter
    df["YearMonth"] = df["Order Date"].dt.to_period("M").astype(str)
    df["Order Date Str"] = df["Order Date"].dt.strftime("%Y-%m-%d")
    df["Ship Date Str"] = df["Ship Date"].dt.strftime("%Y-%m-%d")

    df = df.sort_values(["Order Date", "Row ID"]).reset_index(drop=True)

    column_profiles: List[Dict[str, Any]] = []
    for col in EXPECTED_COLUMNS:
        series = df[col]
        dtype_label = "datetime64[ns]" if pd.api.types.is_datetime64_any_dtype(series) else str(series.dtype)
        samples = series.dropna().head(3).tolist()
        formatted_samples = [
            s.strftime("%Y-%m-%d") if isinstance(s, pd.Timestamp) else s for s in samples
        ]
        column_profiles.append(
            {
                "column": col,
                "dtype": dtype_label,
                "non_null_count": int(series.notna().sum()),
                "missing_raw": raw_missing_by_col.get(col, 0),
                "missing_after_cleaning": int(series.isna().sum()),
                "missing_pct": round((int(series.isna().sum()) / max(len(df), 1)) * 100.0, 2),
                "unique_count": int(series.nunique(dropna=True)),
                "sample_values": formatted_samples,
            }
        )

    negative_sales_count = int((df["Sales"] <= 0).sum())
    negative_profit_count = int((df["Profit"] < 0).sum())
    discount_out_of_range = int(((df["Discount"] < 0) | (df["Discount"] > 1)).sum())

    quality_report: Dict[str, Any] = {
        "file_name": dataset_path.name,
        "file_size_bytes": int(dataset_path.stat().st_size),
        "encoding_used": encoding_used,
        "raw_records": raw_rows,
        "cleaned_records": int(len(df)),
        "column_count": len(EXPECTED_COLUMNS),
        "raw_total_missing_values": raw_total_missing,
        "remaining_missing_values": int(df[EXPECTED_COLUMNS].isna().sum().sum()),
        "unparsed_order_dates": unparsed_order_dates,
        "unparsed_ship_dates": unparsed_ship_dates,
        "dropped_critical_nulls": dropped_critical_nulls,
        "imputed_counts": imputed_counts,
        "exact_duplicates_removed": exact_duplicates_count,
        "near_duplicates_detected": near_duplicate_extra_rows,
        "near_duplicates_removed": near_duplicate_extra_rows if deduplicate_near_duplicates else 0,
        "near_duplicate_examples": near_duplicate_examples,
        "deduplicate_near_duplicates_enabled": deduplicate_near_duplicates,
        "invalid_delivery_days_fixed": invalid_delivery_days,
        "non_positive_sales_count": negative_sales_count,
        "loss_making_transactions_count": negative_profit_count,
        "loss_making_transactions_pct": round((negative_profit_count / max(len(df), 1)) * 100.0, 2),
        "discount_out_of_range_count": discount_out_of_range,
        "date_range": {
            "start": df["Order Date"].min().strftime("%Y-%m-%d"),
            "end": df["Order Date"].max().strftime("%Y-%m-%d"),
            "months_covered": int(df["YearMonth"].nunique()),
        },
        "categories": sorted(df["Category"].dropna().unique().tolist()),
        "sub_categories": sorted(df["Sub-Category"].dropna().unique().tolist()),
        "regions": sorted(df["Region"].dropna().unique().tolist()),
        "segments": sorted(df["Segment"].dropna().unique().tolist()),
        "ship_modes": sorted(df["Ship Mode"].dropna().unique().tolist()),
        "columns": column_profiles,
    }

    return LoadedDataset(
        df=df,
        dataset_path=dataset_path,
        encoding_used=encoding_used,
        quality_report=quality_report,
    )


def filter_transactions(
    df: pd.DataFrame,
    start_date: Optional[str] = None,
    end_date: Optional[str] = None,
    region: Optional[str] = None,
    sub_category: Optional[str] = None,
    segment: Optional[str] = None,
    ship_mode: Optional[str] = None,
) -> pd.DataFrame:
    """Apply optional date and categorical filters without mutating the source dataframe."""
    mask = pd.Series(True, index=df.index)
    if start_date:
        start_ts = pd.to_datetime(start_date, errors="coerce")
        if pd.notna(start_ts):
            mask &= df["Order Date"] >= start_ts
    if end_date:
        end_ts = pd.to_datetime(end_date, errors="coerce")
        if pd.notna(end_ts):
            mask &= df["Order Date"] <= end_ts
    if region and region.lower() != "all":
        mask &= df["Region"].str.lower() == region.strip().lower()
    if sub_category and sub_category.lower() != "all":
        mask &= df["Sub-Category"].str.lower() == sub_category.strip().lower()
    if segment and segment.lower() != "all":
        mask &= df["Segment"].str.lower() == segment.strip().lower()
    if ship_mode and ship_mode.lower() != "all":
        mask &= df["Ship Mode"].str.lower() == ship_mode.strip().lower()
    return df.loc[mask].copy()
