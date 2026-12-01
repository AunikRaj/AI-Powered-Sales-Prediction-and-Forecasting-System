# SalesIQ — AI-Powered Sales Forecasting & Business Intelligence Platform

SalesIQ is a full-stack enterprise analytics and time-series forecasting platform built on the Furniture Superstore dataset (`2,121` transactional records, `21` columns, Jan 2014 – Dec 2017). It combines a FastAPI + Scikit-learn / Statsmodels / XGBoost machine learning backend with a dark-navy glassmorphic React + Tailwind CSS + Recharts + Framer Motion frontend.

---

## Architecture Overview

```text
AI SALES FORECASTING/
├── data/
│   └── stores_sales_forecasting.csv        # 2,121 Furniture records (cp1252)
├── backend/
│   ├── requirements.txt
│   ├── app/
│   │   ├── main.py                         # FastAPI app + CORS + startup lifespan
│   │   ├── core/config.py                  # Paths, encoding fallbacks, constants
│   │   ├── models/schemas.py               # Pydantic request/response schemas
│   │   ├── data/
│   │   │   ├── loader.py                   # Encoding fallback (cp1252), validation, quality audit
│   │   │   └── features.py                 # Weekly/monthly aggregation, causal lags, ADF/KW/STL/ACF
│   │   ├── ml/
│   │   │   ├── baselines.py                # Naive & Seasonal Naive baselines
│   │   │   ├── statistical.py              # SARIMA/ARIMA & Holt-Winters ES
│   │   │   ├── tree_models.py              # Random Forest & XGBoost (recursive + native TreeSHAP)
│   │   │   ├── evaluator.py                # Chronological split, MAE/RMSE/MAPE/R², residuals, auto-select
│   │   │   └── custom_forecaster.py        # Adaptive CSV upload & manual values forecasting engine
│   │   ├── services/
│   │   │   ├── state.py                    # Thread-safe model/dataset cache
│   │   │   ├── analytics.py                # KPIs, trends, regional, products, dataset explorer
│   │   │   ├── insights.py                 # Offline statistical business insights engine
│   │   │   ├── simulator.py                # Empirical OLS What-If business simulator
│   │   │   └── reports.py                  # CSV exports & ReportLab Executive PDF generator
│   │   └── api/routes.py                   # REST API endpoints
│   └── tests/
│       └── test_api_and_ml.py              # Data, leakage, metric, API, custom-forecast, and PDF tests
└── frontend/
    ├── package.json
    ├── vite.config.js                      # /api proxy to http://127.0.0.1:8000
    ├── tailwind.config.js
    └── src/
        ├── api/client.js                   # Typed API client, FormData uploads & file export helpers
        ├── components/Layout.jsx           # Clean 5-page sidebar + top navigation
        ├── components/ui/                  # GlassCard, AnimatedCounter, ChartTooltip, Toast, Modal
        └── pages/                          # Overview, PredictSales, SimpleForecastSimulator, SimpleInsightsModels, SimpleDataExport
```

---

## Machine Learning & Statistical Validation

- **Dataset Validation**: Reads CSV with encoding fallback (`utf-8` → `utf-8-sig` → `cp1252` → `latin1`), parses `Order Date` and `Ship Date`, verifies schema, detects exact and business-key near-duplicates (`Order US-2014-150119`, Row IDs `3406/3407`), and builds continuous monthly (`48` months) and weekly (`207` weeks) series.
- **Forecasting Models**:
  1. **ARIMA / SARIMA** (`statsmodels.tsa.statespace.sarimax.SARIMAX`) with stationary/invertible constraints and internal training validation.
  2. **Holt-Winters Exponential Smoothing** (`statsmodels.tsa.holtwinters.ExponentialSmoothing`) with bootstrap simulation prediction intervals.
  3. **Random Forest Regressor** (`scikit-learn`) with strictly causal lag/rolling/calendar features and recursive multi-step prediction.
  4. **XGBoost Regressor** (`xgboost`) with regularized shallow trees, recursive forecasting, permutation importance, and native exact **TreeSHAP** (`pred_contribs=True`).
  5. **Naive & Seasonal Naive** baselines (`12`-month cycle).
- **Leakage Prevention & Evaluation**: Uses strict chronological splitting (default `36` training months `2014-01`..`2016-12` and `12` test months `2017-01`..`2017-12`). All lag and rolling features use strictly `t-1` or earlier observations, and tree models evaluate recursively on the holdout without inspecting future actuals. Automatically selects the lowest-RMSE model and refits on all 48 months for 3/6/12-month future projections.
- **Honest Caveats**: With 48 monthly points (4 observations per calendar month), seasonal amplitude estimates carry sampling uncertainty, tree intervals use empirical residual-scaled bands rather than parametric Gaussian intervals, and no external promotional/macro covariates are available.

---

## Backend API Endpoints

- `GET /api/health` — Service & dataset readiness
- `GET /api/overview` — Dynamic KPIs & 8 overview charts (supports `start_date`, `end_date`, `region`, `sub_category`)
- `GET /api/dataset/info` — Schema, dtypes, missing values, and duplicate audit
- `GET /api/dataset/records` — Search, filter, sort, and paginate raw rows
- `GET /api/sales/trends` — Monthly/weekly trends, YoY matrix, ADF, Kruskal-Wallis, STL, ACF/PACF
- `GET /api/sales/regional` — Region, state, city, segment, shipping mode, and cross-tab matrix
- `GET /api/sales/products` — Sub-category, product profitability rankings, and discount elasticity buckets
- `POST /api/forecast/train` — Chronological training & evaluation across all 6 approaches
- `POST /api/forecast/predict` — Generate 3, 6, or 12-month forecasts + multi-model comparisons
- `POST /api/custom-forecast/inspect-csv` — Inspect any uploaded user CSV and auto-detect Date & Sales columns
- `POST /api/custom-forecast/predict-csv` — Forecast custom user CSV files (automatically adapts to 3–14M or 15M+ histories)
- `POST /api/custom-forecast/predict-values` — Forecast directly from manually typed or pasted monthly revenue numbers
- `GET /api/custom-forecast/sample-csv` — Download a sample monthly CSV template
- `GET /api/models/performance` — Leaderboard, residuals, feature importance, TreeSHAP, limitations
- `GET /api/insights` — Local rule-based statistical AI insights & recommendations (no API key required)
- `POST /api/simulator/run` — Interactive What-If business simulator calibrated with OLS discount elasticity
- `GET /api/export/predictions.csv` | `models.csv` | `dataset.csv` | `report.pdf`

---

## Local Setup & Startup Instructions

### 1. Backend (FastAPI + ML Engine)

From the project root (`AI SALES FORECASTING`):

```powershell
pip install -r backend/requirements.txt
python -m uvicorn app.main:app --app-dir backend --host 127.0.0.1 --port 8000
```

Interactive Swagger docs will be available at `http://127.0.0.1:8000/docs`.

### 2. Frontend (React + Vite)

In a second terminal from `AI SALES FORECASTING/frontend`:

```powershell
npm install
npm run dev
```

Open `http://127.0.0.1:5173` in your browser. Vite proxies all `/api/*` requests directly to `http://127.0.0.1:8000`.

### 3. Run Automated Tests

```powershell
python -m pytest backend/tests -v
```
