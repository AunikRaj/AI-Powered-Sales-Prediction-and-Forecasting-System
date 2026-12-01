"""CSV export helpers and executive PDF business report generation using ReportLab."""

from __future__ import annotations

import io
from datetime import datetime
from typing import Any, Dict, List

import pandas as pd
from reportlab.lib import colors
from reportlab.lib.pagesizes import letter
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import inch
from reportlab.platypus import (
    Paragraph,
    SimpleDocTemplate,
    Spacer,
    Table,
    TableStyle,
)


def dataframe_to_csv_bytes(df: pd.DataFrame) -> bytes:
    """Serialize a Pandas DataFrame cleanly to UTF-8 CSV bytes."""
    buf = io.StringIO()
    df.to_csv(buf, index=False)
    return buf.getvalue().encode("utf-8-sig")


def build_forecast_csv_bytes(forecast_payload: Dict[str, Any]) -> bytes:
    """Convert forecast response payload into downloadable CSV bytes."""
    rows = []
    sel = forecast_payload["selected_model"]
    for pt in forecast_payload["forecast"]:
        row = {
            "Month": pt["year_month"],
            "Selected_Model": sel["model_name"],
            "Predicted_Sales": pt["predicted_sales"],
            "CI_95_Lower": pt["ci_lower"],
            "CI_95_Upper": pt["ci_upper"],
        }
        for comp in forecast_payload.get("comparison_models", []):
            mid = comp["model_id"]
            if mid in pt:
                row[f"Model_{comp['model_name']}"] = pt[mid]
        rows.append(row)
    return dataframe_to_csv_bytes(pd.DataFrame(rows))


def build_model_comparison_csv_bytes(evaluation_result: Dict[str, Any]) -> bytes:
    """Convert model comparison leaderboard into downloadable CSV bytes."""
    rows = []
    for item in evaluation_result["leaderboard"]:
        rows.append(
            {
                "Rank": item.get("rank"),
                "Model_ID": item.get("model_id"),
                "Model_Name": item.get("model_name"),
                "Family": item.get("family"),
                "Is_Best": item.get("is_best"),
                "MAE": item.get("mae"),
                "RMSE": item.get("rmse"),
                "MAPE_Pct": item.get("mape"),
                "sMAPE_Pct": item.get("smape"),
                "R2": item.get("r2"),
                "Train_Period": evaluation_result["split"]["train_period"],
                "Test_Period": evaluation_result["split"]["test_period"],
                "Status": item.get("status"),
            }
        )
    return dataframe_to_csv_bytes(pd.DataFrame(rows))


def generate_executive_pdf_bytes(
    overview: Dict[str, Any],
    forecast_payload: Dict[str, Any],
    evaluation_result: Dict[str, Any],
    insights_payload: Dict[str, Any],
    regional_payload: Dict[str, Any],
    products_payload: Dict[str, Any],
) -> bytes:
    """Build a multi-section SalesIQ PDF executive intelligence report."""
    buffer = io.BytesIO()
    doc = SimpleDocTemplate(
        buffer,
        pagesize=letter,
        leftMargin=0.6 * inch,
        rightMargin=0.6 * inch,
        topMargin=0.6 * inch,
        bottomMargin=0.6 * inch,
        title="SalesIQ Executive Business Intelligence & Forecast Report",
    )

    styles = getSampleStyleSheet()
    navy = colors.HexColor("#0B1020")
    slate = colors.HexColor("#1E293B")
    purple = colors.HexColor("#6D28D9")
    cyan = colors.HexColor("#0891B2")
    muted = colors.HexColor("#475569")
    light_bg = colors.HexColor("#F8FAFC")
    border_clr = colors.HexColor("#CBD5E1")

    title_style = ParagraphStyle(
        "SalesIQTitle",
        parent=styles["Heading1"],
        fontSize=20,
        leading=24,
        textColor=navy,
        spaceAfter=4,
    )
    subtitle_style = ParagraphStyle(
        "SalesIQSubtitle",
        parent=styles["Normal"],
        fontSize=10,
        leading=14,
        textColor=muted,
        spaceAfter=14,
    )
    h2_style = ParagraphStyle(
        "SalesIQH2",
        parent=styles["Heading2"],
        fontSize=13,
        leading=17,
        textColor=purple,
        spaceBefore=12,
        spaceAfter=6,
    )
    body_style = ParagraphStyle(
        "SalesIQBody",
        parent=styles["Normal"],
        fontSize=9.5,
        leading=13.5,
        textColor=slate,
        spaceAfter=6,
    )

    def _styled_table(data: List[List[str]], col_widths: List[float]) -> Table:
        tbl = Table(data, colWidths=col_widths, repeatRows=1)
        tbl.setStyle(
            TableStyle(
                [
                    ("BACKGROUND", (0, 0), (-1, 0), navy),
                    ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                    ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                    ("FONTSIZE", (0, 0), (-1, 0), 8.5),
                    ("FONTNAME", (0, 1), (-1, -1), "Helvetica"),
                    ("FONTSIZE", (0, 1), (-1, -1), 8.5),
                    ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, light_bg]),
                    ("GRID", (0, 0), (-1, -1), 0.4, border_clr),
                    ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                    ("LEFTPADDING", (0, 0), (-1, -1), 6),
                    ("RIGHTPADDING", (0, 0), (-1, -1), 6),
                    ("TOPPADDING", (0, 0), (-1, -1), 5),
                    ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
                ]
            )
        )
        return tbl

    story: List[Any] = []
    kpis = overview["kpis"]
    best = evaluation_result["best_model"]
    fc_sum = forecast_payload["summary"]
    sel_fc = forecast_payload["selected_model"]

    story.append(Paragraph("SalesIQ — AI Sales Forecasting & Business Intelligence Report", title_style))
    story.append(
        Paragraph(
            f"Generated {datetime.now().strftime('%Y-%m-%d %H:%M')} | Dataset: Furniture Superstore (2014–2017, {kpis['total_line_items']:,} line items)",
            subtitle_style,
        )
    )

    # 1. Executive Summary
    story.append(Paragraph("1. Executive Summary", h2_style))
    story.append(
        Paragraph(
            f"Across {kpis['total_orders']:,} unique orders ({kpis['total_quantity']:,} units), historical Furniture revenue "
            f"reached <b>${kpis['total_sales']:,.2f}</b> with net profit of <b>${kpis['total_profit']:,.2f}</b> "
            f"(<b>{kpis['profit_margin_pct']:.2f}%</b> operating margin) and an average discount of <b>{kpis['average_discount_pct']:.2f}%</b>. "
            f"Chronological validation across {evaluation_result['split']['test_period']} automatically selected "
            f"<b>{best['model_name']}</b> (RMSE ${best['rmse']:,.2f}, MAE ${best['mae']:,.2f}, MAPE {best['mape']}%). "
            f"Over the next {forecast_payload['horizon_months']} months, expected total revenue is "
            f"<b>${fc_sum['expected_total_revenue']:,.2f}</b> (averaging ${fc_sum['average_predicted_monthly_sales']:,.2f}/month).",
            body_style,
        )
    )

    kpi_table = [
        ["Metric", "Value", "Metric", "Value"],
        ["Total Sales", f"${kpis['total_sales']:,.2f}", "Total Profit", f"${kpis['total_profit']:,.2f}"],
        ["Total Orders", f"{kpis['total_orders']:,}", "Total Quantity", f"{kpis['total_quantity']:,}"],
        ["Average Order Value", f"${kpis['average_order_value']:,.2f}", "Average Discount", f"{kpis['average_discount_pct']:.2f}%"],
        ["Operating Margin", f"{kpis['profit_margin_pct']:.2f}%", "Loss-Making Line Rate", f"{kpis['loss_making_rate_pct']:.2f}%"],
    ]
    story.append(_styled_table(kpi_table, [1.7 * inch, 1.8 * inch, 1.7 * inch, 1.8 * inch]))
    story.append(Spacer(1, 8))

    # 2. Historical Performance by Region & Sub-Category
    story.append(Paragraph("2. Historical Sales & Profitability Breakdown", h2_style))
    reg_rows = [["Region", "Sales", "Profit", "Margin %", "Orders", "Avg Discount"]]
    for r in regional_payload["regions"]:
        reg_rows.append(
            [
                r["name"],
                f"${r['sales']:,.2f}",
                f"${r['profit']:,.2f}",
                f"{r['profit_margin_pct']:.2f}%",
                f"{r['orders']:,}",
                f"{r['avg_discount_pct']:.1f}%",
            ]
        )
    story.append(_styled_table(reg_rows, [1.2 * inch, 1.3 * inch, 1.2 * inch, 1.0 * inch, 0.9 * inch, 1.4 * inch]))
    story.append(Spacer(1, 8))

    sub_rows = [["Sub-Category", "Sales", "Profit", "Margin %", "Quantity", "Loss Rate"]]
    for s in products_payload["sub_categories"]:
        sub_rows.append(
            [
                s["sub_category"],
                f"${s['sales']:,.2f}",
                f"${s['profit']:,.2f}",
                f"{s['profit_margin_pct']:.2f}%",
                f"{s['quantity']:,}",
                f"{s['loss_rate_pct']:.1f}%",
            ]
        )
    story.append(_styled_table(sub_rows, [1.2 * inch, 1.3 * inch, 1.2 * inch, 1.0 * inch, 0.9 * inch, 1.4 * inch]))
    story.append(Spacer(1, 8))

    # 3. Future Sales Forecast
    story.append(
        Paragraph(
            f"3. {forecast_payload['horizon_months']}-Month Revenue Forecast ({sel_fc['model_name']})",
            h2_style,
        )
    )
    story.append(
        Paragraph(
            f"Peak month: <b>{fc_sum['highest_predicted_month']['year_month']}</b> "
            f"(${fc_sum['highest_predicted_month']['predicted_sales']:,.2f}) | "
            f"Lowest month: <b>{fc_sum['lowest_predicted_month']['year_month']}</b> "
            f"(${fc_sum['lowest_predicted_month']['predicted_sales']:,.2f}) | "
            f"Trend direction: <b>{fc_sum['trend_direction'].title()}</b>.",
            body_style,
        )
    )
    fc_rows = [["Month", "Predicted Sales", "95% Lower Bound", "95% Upper Bound"]]
    for pt in forecast_payload["forecast"]:
        fc_rows.append(
            [
                pt["year_month"],
                f"${pt['predicted_sales']:,.2f}",
                f"${pt['ci_lower']:,.2f}",
                f"${pt['ci_upper']:,.2f}",
            ]
        )
    story.append(_styled_table(fc_rows, [1.4 * inch, 1.9 * inch, 1.85 * inch, 1.85 * inch]))
    story.append(Spacer(1, 8))

    # 4. Model Comparison
    story.append(Paragraph("4. Machine Learning Model Comparison", h2_style))
    story.append(
        Paragraph(
            f"Train Split: <b>{evaluation_result['split']['train_period']}</b> ({evaluation_result['split']['train_months']} months) | "
            f"Test Split: <b>{evaluation_result['split']['test_period']}</b> ({evaluation_result['split']['test_months']} months).",
            body_style,
        )
    )
    mod_rows = [["Rank", "Model", "MAE", "RMSE", "MAPE %", "R²"]]
    for m in evaluation_result["leaderboard"]:
        mod_rows.append(
            [
                str(m.get("rank") or "-"),
                m["model_name"] + (" *" if m.get("is_best") else ""),
                f"${m['mae']:,.2f}" if m.get("mae") is not None else "N/A",
                f"${m['rmse']:,.2f}" if m.get("rmse") is not None else "N/A",
                f"{m['mape']:.2f}%" if m.get("mape") is not None else "N/A",
                f"{m['r2']:.4f}" if m.get("r2") is not None else "N/A",
            ]
        )
    story.append(_styled_table(mod_rows, [0.6 * inch, 2.4 * inch, 1.0 * inch, 1.1 * inch, 0.95 * inch, 0.95 * inch]))
    story.append(Spacer(1, 8))

    # 5. Business Insights & Recommendations
    story.append(Paragraph("5. Statistical Business Insights & Recommendations", h2_style))
    for idx, ins in enumerate(insights_payload["insights"][:7], start=1):
        story.append(
            Paragraph(
                f"<b>{idx}. [{ins['severity_label']}] {ins['title']}</b><br/>"
                f"{ins['summary']}<br/>"
                f"<i>Recommendation:</i> {ins['recommendation']}",
                body_style,
            )
        )

    # 6. Methodological Limitations
    story.append(Paragraph("6. Model Limitations & Statistical Caveats", h2_style))
    for lim in evaluation_result["limitations"]:
        story.append(Paragraph(f"• {lim}", body_style))

    doc.build(story)
    return buffer.getvalue()
