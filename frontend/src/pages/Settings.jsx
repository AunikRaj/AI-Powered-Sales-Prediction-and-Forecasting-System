import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Database,
  Download,
  FileText,
  RefreshCw,
  Server,
  Settings as SettingsIcon,
} from 'lucide-react';
import { api, downloadFileFromUrl } from '../api/client';
import { GlassCard, PageLoader, SectionHeader } from '../components/ui/GlassCard';
import { useToast } from '../components/ui/ToastProvider';

export default function Settings({ onSettingsUpdated }) {
  const [settings, setSettings] = useState(null);
  const [dedup, setDedup] = useState(false);
  const [testMonths, setTestMonths] = useState(12);
  const [defaultModel, setDefaultModel] = useState(
    () => localStorage.getItem('salesiq_default_model') || 'auto'
  );
  const [defaultHorizon, setDefaultHorizon] = useState(
    () => Number(localStorage.getItem('salesiq_default_horizon')) || 6
  );
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);
  const { addToast } = useToast();

  useEffect(() => {
    api
      .getSettings()
      .then((res) => {
        setSettings(res);
        setDedup(Boolean(res.deduplicate_near_duplicates));
        setTestMonths(Number(res.test_months || 12));
      })
      .catch((err) => addToast(err.message || 'Failed to load settings.', 'error'))
      .finally(() => setLoading(false));
  }, [addToast]);

  const handleSave = async () => {
    setSaving(true);
    try {
      localStorage.setItem('salesiq_default_model', defaultModel);
      localStorage.setItem('salesiq_default_horizon', String(defaultHorizon));
      const res = await api.updateSettings({
        deduplicate_near_duplicates: dedup,
        test_months: testMonths,
      });
      setSettings((s) => ({
        ...s,
        deduplicate_near_duplicates: res.deduplicate_near_duplicates,
        test_months: res.test_months,
        active_records: res.active_records,
      }));
      if (onSettingsUpdated) onSettingsUpdated(res);
      addToast(
        `Settings applied & models retrained (${res.active_records} active records, Best: ${res.best_model?.model_name}).`,
        'success'
      );
    } catch (err) {
      addToast(err.message || 'Failed to update settings.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const triggerDownload = async (url, fname, label) => {
    try {
      await downloadFileFromUrl(url, fname);
      addToast(`Downloaded ${label}.`, 'success');
    } catch (err) {
      addToast(err.message || `Failed to download ${label}.`, 'error');
    }
  };

  if (loading && !settings) {
    return <PageLoader label="Loading system configuration..." />;
  }

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Data Preprocessing & ML Config */}
        <GlassCard className="p-5 space-y-5">
          <SectionHeader
            title="Data Pipeline & Validation Settings"
            subtitle="Configure duplicate handling, chronological split length, and forecasting defaults"
            badge="Live Retrain"
          />

          <div className="space-y-4 text-xs">
            <div className="p-4 rounded-xl bg-[#0B1020]/75 border border-slate-800 flex items-start justify-between gap-4">
              <div>
                <div className="font-semibold text-white text-sm">
                  Remove Business-Key Near-Duplicates
                </div>
                <p className="text-slate-400 mt-1 leading-relaxed">
                  Exact full-row duplicates are always removed (0 found). Enabling this also drops the 1
                  matching transaction excluding <code>Row ID</code> (Order <code>US-2014-150119</code>,
                  Row 3407) reducing records from 2,121 to 2,120.
                </p>
              </div>
              <input
                type="checkbox"
                checked={dedup}
                onChange={(e) => setDedup(e.target.checked)}
                className="h-4 w-4 accent-purple-500 mt-1 cursor-pointer"
              />
            </div>

            <div className="p-4 rounded-xl bg-[#0B1020]/75 border border-slate-800 space-y-2">
              <div className="flex justify-between">
                <span className="font-semibold text-white text-sm">
                  Chronological Holdout Validation Window
                </span>
                <span className="font-bold text-cyan-300">{testMonths} Months</span>
              </div>
              <input
                type="range"
                min={3}
                max={18}
                step={3}
                value={testMonths}
                onChange={(e) => setTestMonths(Number(e.target.value))}
                className="w-full salesiq-slider"
              />
              <div className="flex justify-between text-[11px] text-slate-500">
                <span>3M (45M Train)</span>
                <span>12M (Recommended: 36M Train / 12M Test)</span>
                <span>18M (30M Train)</span>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">
                  Default Forecast Model
                </label>
                <select
                  value={defaultModel}
                  onChange={(e) => setDefaultModel(e.target.value)}
                  className="w-full bg-[#0B1020] border border-slate-700/80 rounded-xl px-3 py-2 text-xs text-white"
                >
                  <option value="auto">Auto-Selected Best Model</option>
                  <option value="random_forest">Random Forest Regressor</option>
                  <option value="xgboost">XGBoost Regressor</option>
                  <option value="holt_winters">Holt-Winters ES</option>
                  <option value="sarima">ARIMA / SARIMA</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">
                  Default Forecast Horizon
                </label>
                <select
                  value={defaultHorizon}
                  onChange={(e) => setDefaultHorizon(Number(e.target.value))}
                  className="w-full bg-[#0B1020] border border-slate-700/80 rounded-xl px-3 py-2 text-xs text-white"
                >
                  <option value={3}>3 Months</option>
                  <option value={6}>6 Months</option>
                  <option value={12}>12 Months</option>
                </select>
              </div>
            </div>

            <button
              onClick={handleSave}
              disabled={saving}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold bg-gradient-to-r from-purple-600 to-cyan-500 hover:from-purple-500 hover:to-cyan-400 text-white shadow-glowPurple disabled:opacity-60"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${saving ? 'animate-spin' : ''}`} />
              {saving ? 'Applying & Retraining Pipeline…' : 'Save Configuration & Retrain Models'}
            </button>
          </div>
        </GlassCard>

        {/* Export Center & System Runtime */}
        <div className="space-y-5">
          <GlassCard className="p-5 space-y-4">
            <SectionHeader
              title="Export & Executive Report Center"
              subtitle="One-click CSV exports and ReportLab executive PDF generation"
            />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <button
                onClick={() =>
                  triggerDownload(
                    api.getExportPdfReportUrl({ model_id: defaultModel, horizon: defaultHorizon }),
                    `SalesIQ_Executive_Report_${defaultHorizon}M.pdf`,
                    'Executive PDF Report'
                  )
                }
                className="p-3.5 rounded-xl bg-gradient-to-br from-purple-600/20 to-cyan-500/10 border border-purple-500/35 hover:border-purple-400 text-left transition-colors"
              >
                <div className="flex items-center gap-2 font-semibold text-white">
                  <FileText className="h-4 w-4 text-purple-300" />
                  Executive PDF Report ({defaultHorizon}M)
                </div>
                <p className="text-[11px] text-slate-400 mt-1">
                  Summary KPIs, regional tables, forecasts, leaderboard & recommendations
                </p>
              </button>

              <button
                onClick={() =>
                  triggerDownload(
                    api.getExportPredictionsUrl({ model_id: defaultModel, horizon: defaultHorizon }),
                    `salesiq_forecast_${defaultHorizon}m.csv`,
                    'Forecast CSV'
                  )
                }
                className="p-3.5 rounded-xl bg-[#0B1020]/80 border border-slate-800 hover:border-cyan-500/40 text-left transition-colors"
              >
                <div className="flex items-center gap-2 font-semibold text-white">
                  <Download className="h-4 w-4 text-cyan-400" />
                  Future Forecast CSV ({defaultHorizon}M)
                </div>
                <p className="text-[11px] text-slate-400 mt-1">
                  Predicted monthly revenue with 95% confidence bounds & model comparisons
                </p>
              </button>

              <button
                onClick={() =>
                  triggerDownload(
                    api.getExportModelsUrl(),
                    'salesiq_model_comparison.csv',
                    'Model Comparison CSV'
                  )
                }
                className="p-3.5 rounded-xl bg-[#0B1020]/80 border border-slate-800 hover:border-cyan-500/40 text-left transition-colors"
              >
                <div className="flex items-center gap-2 font-semibold text-white">
                  <Download className="h-4 w-4 text-emerald-400" />
                  Model Leaderboard CSV
                </div>
                <p className="text-[11px] text-slate-400 mt-1">
                  MAE, RMSE, MAPE, sMAPE, and R² validation benchmarks across all 6 models
                </p>
              </button>

              <button
                onClick={() =>
                  triggerDownload(
                    api.getExportDatasetUrl({}),
                    'salesiq_full_cleaned_dataset.csv',
                    'Full Cleaned Dataset CSV'
                  )
                }
                className="p-3.5 rounded-xl bg-[#0B1020]/80 border border-slate-800 hover:border-cyan-500/40 text-left transition-colors"
              >
                <div className="flex items-center gap-2 font-semibold text-white">
                  <Database className="h-4 w-4 text-amber-300" />
                  Cleaned Dataset CSV
                </div>
                <p className="text-[11px] text-slate-400 mt-1">
                  Export validated Furniture Superstore records in UTF-8 CSV format
                </p>
              </button>
            </div>
          </GlassCard>

          <GlassCard className="p-5 space-y-3 text-xs">
            <div className="flex items-center gap-2 text-sm font-semibold text-white">
              <Server className="h-4 w-4 text-emerald-400" />
              <span>Backend & Dataset Runtime Diagnostics</span>
            </div>
            <div className="space-y-2">
              <div className="flex justify-between py-1.5 border-b border-slate-800">
                <span className="text-slate-400">API Engine</span>
                <span className="text-emerald-400 font-medium inline-flex items-center gap-1">
                  <CheckCircle2 className="h-3.5 w-3.5" /> FastAPI Connected
                </span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-slate-800">
                <span className="text-slate-400">Dataset File</span>
                <span className="text-white font-medium">{settings?.dataset_file}</span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-slate-800">
                <span className="text-slate-400">Encoding Detected</span>
                <span className="text-cyan-300 font-mono">{settings?.encoding_used}</span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-slate-800">
                <span className="text-slate-400">Active Cleaned Records</span>
                <span className="text-white font-semibold">{settings?.active_records?.toLocaleString()}</span>
              </div>
              <div className="flex justify-between py-1.5">
                <span className="text-slate-400">ML Stack</span>
                <span className="text-slate-200">Statsmodels · Scikit-learn · XGBoost · SciPy</span>
              </div>
            </div>
          </GlassCard>
        </div>
      </div>
    </div>
  );
}
