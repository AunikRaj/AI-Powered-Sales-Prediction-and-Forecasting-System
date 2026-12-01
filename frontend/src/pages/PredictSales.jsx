import React, { useRef, useState } from 'react';
import { motion } from 'framer-motion';
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ArrowDownRight,
  ArrowUpRight,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Plus,
  Sparkles,
  Trash2,
  TrendingUp,
  UploadCloud,
} from 'lucide-react';
import { api, downloadFileFromUrl } from '../api/client';
import AnimatedCounter from '../components/ui/AnimatedCounter';
import ChartTooltip from '../components/ui/ChartTooltip';
import { GlassCard, SectionHeader } from '../components/ui/GlassCard';
import { useToast } from '../components/ui/ToastProvider';
import { formatCompactCurrency, formatCurrency } from '../utils/formatters';

const DEFAULT_MANUAL_ROWS = [
  { year_month: '2025-01', sales: '11200' },
  { year_month: '2025-02', sales: '10400' },
  { year_month: '2025-03', sales: '13200' },
  { year_month: '2025-04', sales: '12900' },
  { year_month: '2025-05', sales: '14600' },
  { year_month: '2025-06', sales: '15800' },
  { year_month: '2025-07', sales: '15100' },
  { year_month: '2025-08', sales: '16400' },
  { year_month: '2025-09', sales: '19800' },
  { year_month: '2025-10', sales: '17900' },
  { year_month: '2025-11', sales: '23400' },
  { year_month: '2025-12', sales: '25900' },
];

export default function PredictSales() {
  const [inputMode, setInputMode] = useState('csv'); // 'csv' | 'values'
  const [horizon, setHorizon] = useState(6);
  const [modelId, setModelId] = useState('auto');

  // CSV state
  const fileInputRef = useRef(null);
  const [csvFile, setCsvFile] = useState(null);
  const [csvMeta, setCsvMeta] = useState(null);
  const [dateColumn, setDateColumn] = useState('');
  const [salesColumn, setSalesColumn] = useState('');
  const [dragOver, setDragOver] = useState(false);

  // Manual values state
  const [manualRows, setManualRows] = useState(DEFAULT_MANUAL_ROWS);
  const [pasteText, setPasteText] = useState('');

  // Result state
  const [result, setResult] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const { addToast } = useToast();

  const handleFileChosen = async (file) => {
    if (!file) return;
    setCsvFile(file);
    setResult(null);
    try {
      const info = await api.inspectCustomCsv(file);
      setCsvMeta(info);
      setDateColumn(info.guessed_date_column);
      setSalesColumn(info.guessed_sales_column);
      addToast(`Loaded "${file.name}" (${info.row_count.toLocaleString()} rows).`, 'success');
    } catch (err) {
      setCsvFile(null);
      setCsvMeta(null);
      addToast(err.message || 'Could not read CSV file.', 'error');
    }
  };

  const handlePredictCsv = async () => {
    if (!csvFile) {
      addToast('Please upload a CSV file first.', 'error');
      return;
    }
    setSubmitting(true);
    try {
      const res = await api.predictCustomCsv({
        file: csvFile,
        dateColumn,
        salesColumn,
        horizon,
        modelId,
      });
      setResult(res);
      addToast(`Predicted next ${horizon} months using ${res.selected_model.model_name}!`, 'success');
    } catch (err) {
      addToast(err.message || 'Prediction failed.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleApplyPaste = () => {
    const nums = pasteText
      .split(/[\s,;|\n]+/)
      .map((s) => s.replace(/[$,]/g, '').trim())
      .filter((s) => s !== '' && !Number.isNaN(Number(s)) && Number(s) >= 0);

    if (nums.length < 3) {
      addToast('Paste at least 3 valid numbers separated by commas or newlines.', 'error');
      return;
    }

    const baseYear = 2024;
    const rows = nums.map((val, i) => {
      const yr = baseYear + Math.floor(i / 12);
      const mo = String((i % 12) + 1).padStart(2, '0');
      return { year_month: `${yr}-${mo}`, sales: val };
    });
    setManualRows(rows);
    setPasteText('');
    addToast(`Loaded ${rows.length} monthly values from pasted numbers.`, 'success');
  };

  const handleAddRow = () => {
    const last = manualRows[manualRows.length - 1];
    let nextYm = '2026-01';
    if (last && /^\d{4}-\d{2}$/.test(last.year_month)) {
      const [y, m] = last.year_month.split('-').map(Number);
      const nextDate = new Date(y, m, 1);
      nextYm = `${nextDate.getFullYear()}-${String(nextDate.getMonth() + 1).padStart(2, '0')}`;
    }
    setManualRows((r) => [...r, { year_month: nextYm, sales: '' }]);
  };

  const handlePredictValues = async () => {
    const valid = manualRows
      .filter((r) => r.sales !== '' && !Number.isNaN(Number(r.sales)) && Number(r.sales) >= 0)
      .map((r) => ({
        year_month: r.year_month || undefined,
        sales: Number(r.sales),
      }));

    if (valid.length < 3) {
      addToast('Please enter at least 3 valid sales numbers.', 'error');
      return;
    }

    setSubmitting(true);
    try {
      const res = await api.predictCustomValues({
        values: valid,
        horizon,
        model_id: modelId,
      });
      setResult(res);
      addToast(`Predicted next ${horizon} months using ${res.selected_model.model_name}!`, 'success');
    } catch (err) {
      addToast(err.message || 'Prediction failed.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDownloadSample = async () => {
    try {
      await downloadFileFromUrl(api.getSampleCsvUrl(), 'salesiq_sample_template.csv');
      addToast('Sample CSV template downloaded.', 'success');
    } catch (err) {
      addToast(err.message || 'Failed to download sample CSV.', 'error');
    }
  };

  const handleDownloadResultCsv = () => {
    if (!result?.forecast?.length) return;
    const header = 'Month,Predicted_Sales,Lower_Bound,Upper_Bound\n';
    const rows = result.forecast
      .map((r) => `${r.year_month},${r.predicted_sales},${r.ci_lower},${r.ci_upper}`)
      .join('\n');
    const blob = new Blob([header + rows], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `my_sales_forecast_${horizon}m.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    addToast('Downloaded your custom forecast CSV.', 'success');
  };

  const splitMarker = result?.chart_series?.find(
    (p) => !p.is_forecast && p.forecast_sales !== null
  )?.year_month;

  return (
    <div className="space-y-6">
      {/* Friendly Hero Header */}
      <GlassCard className="p-6 border border-purple-500/25 relative overflow-hidden">
        <div className="absolute -right-12 -top-12 h-40 w-40 rounded-full bg-purple-500/20 blur-3xl pointer-events-none" />
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1 rounded-full bg-cyan-500/15 text-cyan-300 border border-cyan-500/30 mb-2">
              <Sparkles className="h-3.5 w-3.5" />
              Predict Anyone&apos;s Business Sales
            </div>
            <h2 className="text-xl sm:text-2xl font-bold text-white tracking-tight">
              Upload a CSV or Enter Your Numbers to Forecast Future Sales
            </h2>
            <p className="text-sm text-slate-400 mt-1">
              Bring your own sales spreadsheet or simply type a few past monthly totals — SalesIQ automatically picks the best AI model for your data.
            </p>
          </div>

          <button
            onClick={handleDownloadSample}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-cyan-300 border border-slate-700 shrink-0 transition-colors"
          >
            <Download className="h-3.5 w-3.5" />
            Download Sample CSV
          </button>
        </div>

        {/* Simple Mode Toggle */}
        <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-xl">
          <button
            onClick={() => {
              setInputMode('csv');
              setResult(null);
            }}
            className={`p-3.5 rounded-2xl border text-left transition-all flex items-center gap-3 ${
              inputMode === 'csv'
                ? 'bg-gradient-to-r from-purple-600/25 to-cyan-500/15 border-purple-400/50 shadow-glowPurple text-white'
                : 'bg-[#0B1020]/70 border-slate-800 text-slate-400 hover:text-white'
            }`}
          >
            <div className="h-10 w-10 rounded-xl bg-purple-500/20 flex items-center justify-center text-purple-300 shrink-0">
              <UploadCloud className="h-5 w-5" />
            </div>
            <div>
              <div className="text-sm font-semibold">Option 1: Upload CSV File</div>
              <div className="text-xs text-slate-400">Any CSV with Date &amp; Sales columns</div>
            </div>
          </button>

          <button
            onClick={() => {
              setInputMode('values');
              setResult(null);
            }}
            className={`p-3.5 rounded-2xl border text-left transition-all flex items-center gap-3 ${
              inputMode === 'values'
                ? 'bg-gradient-to-r from-purple-600/25 to-cyan-500/15 border-cyan-400/50 shadow-glowCyan text-white'
                : 'bg-[#0B1020]/70 border-slate-800 text-slate-400 hover:text-white'
            }`}
          >
            <div className="h-10 w-10 rounded-xl bg-cyan-500/20 flex items-center justify-center text-cyan-300 shrink-0">
              <FileSpreadsheet className="h-5 w-5" />
            </div>
            <div>
              <div className="text-sm font-semibold">Option 2: Enter Values</div>
              <div className="text-xs text-slate-400">Type or paste monthly sales numbers</div>
            </div>
          </button>
        </div>
      </GlassCard>

      {/* Input Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <GlassCard className="p-5 lg:col-span-2 space-y-5">
          {inputMode === 'csv' ? (
            <div key="csv-mode" className="space-y-5">
              <SectionHeader
                title="Step 1: Upload Your Sales CSV"
                subtitle="Works with daily orders, weekly logs, or monthly summaries (e.g., Date + Sales)"
              />

              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragOver(true);
                }}
                onDragLeave={() => setDragOver(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragOver(false);
                  const file = e.dataTransfer.files?.[0];
                  if (file) handleFileChosen(file);
                }}
                onClick={() => fileInputRef.current?.click()}
                className={`cursor-pointer rounded-2xl border-2 border-dashed p-8 text-center transition-all ${
                  dragOver
                    ? 'border-cyan-400 bg-cyan-500/10'
                    : csvFile
                    ? 'border-emerald-500/40 bg-emerald-500/5'
                    : 'border-slate-700 hover:border-purple-400/60 bg-[#0B1020]/60'
                }`}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".csv,text/csv"
                  className="hidden"
                  onChange={(e) => handleFileChosen(e.target.files?.[0])}
                />
                <UploadCloud className="h-10 w-10 mx-auto text-cyan-400 mb-3" />
                {csvFile ? (
                  <div className="space-y-1">
                    <div className="text-sm font-semibold text-emerald-300 flex items-center justify-center gap-1.5">
                      <CheckCircle2 className="h-4 w-4" />
                      {csvFile.name}
                    </div>
                    <p className="text-xs text-slate-400">
                      {csvMeta?.row_count?.toLocaleString()} rows · Encoding: {csvMeta?.encoding_used} · Click to replace
                    </p>
                  </div>
                ) : (
                  <div className="space-y-1">
                    <div className="text-sm font-semibold text-white">
                      Drag &amp; drop your CSV here, or click to browse
                    </div>
                    <p className="text-xs text-slate-400">
                      Supports UTF-8, Windows cp1252, and standard date/currency formats
                    </p>
                  </div>
                )}
              </div>

              {csvMeta && (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-medium text-slate-300 mb-1.5">
                        Which column is the Date?
                      </label>
                      <select
                        value={dateColumn ?? ''}
                        onChange={(e) => setDateColumn(e.target.value)}
                        className="w-full bg-[#0B1020] border border-slate-700 rounded-xl px-3.5 py-2 text-xs text-white"
                      >
                        {csvMeta.columns.map((c) => (
                          <option key={c.name} value={c.name}>
                            {c.name} {c.is_date_candidate ? '(Detected Date)' : ''}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-300 mb-1.5">
                        Which column is Sales / Revenue?
                      </label>
                      <select
                        value={salesColumn ?? ''}
                        onChange={(e) => setSalesColumn(e.target.value)}
                        className="w-full bg-[#0B1020] border border-slate-700 rounded-xl px-3.5 py-2 text-xs text-white"
                      >
                        {csvMeta.columns.map((c) => (
                          <option key={c.name} value={c.name}>
                            {c.name} {c.is_numeric_candidate ? '(Numeric)' : ''}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="overflow-x-auto rounded-xl border border-slate-800">
                    <table className="w-full text-[11px] text-left">
                      <thead className="bg-[#0B1020] text-slate-400">
                        <tr>
                          {csvMeta.columns.slice(0, 6).map((c) => (
                            <th key={c.name} className="py-2 px-3">
                              {c.name}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/70">
                        {csvMeta.preview.map((row, idx) => (
                          <tr key={idx}>
                            {csvMeta.columns.slice(0, 6).map((c) => (
                              <td key={c.name} className="py-1.5 px-3 text-slate-300 truncate max-w-[140px]">
                                {row[c.name]}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div key="values-mode" className="space-y-5">
              <SectionHeader
                title="Step 1: Enter Past Monthly Sales Values"
                subtitle="Edit the numbers below or paste comma-separated sales values (minimum 3 months)"
                action={
                  <button
                    onClick={() => {
                      setManualRows(DEFAULT_MANUAL_ROWS);
                      addToast('Loaded 12-month sample business numbers.', 'info');
                    }}
                    className="text-xs px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-cyan-300 border border-slate-700"
                  >
                    Load 12M Sample
                  </button>
                }
              />

              {/* Quick Paste Box */}
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={pasteText ?? ''}
                  onChange={(e) => setPasteText(e.target.value)}
                  placeholder="Quick paste numbers: e.g. 12000, 14500, 13800, 16200, 18900, 21000"
                  className="flex-1 bg-[#0B1020] border border-slate-700 rounded-xl px-3.5 py-2 text-xs text-white placeholder:text-slate-500"
                />
                <button
                  onClick={handleApplyPaste}
                  className="px-4 py-2 rounded-xl text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-white border border-slate-700 shrink-0"
                >
                  Apply Pasted Values
                </button>
              </div>

              {/* Clean Editable Grid */}
              <div className="max-h-72 overflow-y-auto pr-1 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {manualRows.map((row, idx) => (
                  <div
                    key={idx}
                    className="flex items-center gap-2 p-2.5 rounded-xl bg-[#0B1020]/80 border border-slate-800"
                  >
                    <input
                      type="month"
                      value={row.year_month ?? ''}
                      onChange={(e) =>
                        setManualRows((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, year_month: e.target.value } : item
                          )
                        )
                      }
                      className="bg-transparent text-xs text-slate-300 w-[122px] shrink-0 focus:outline-none"
                    />
                    <input
                      type="number"
                      min="0"
                      step="any"
                      value={row.sales ?? ''}
                      placeholder="Sales $"
                      onChange={(e) =>
                        setManualRows((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, sales: e.target.value } : item
                          )
                        )
                      }
                      className="bg-[#172033] border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white flex-1 min-w-[95px] focus:outline-none focus:border-cyan-400"
                    />
                    {manualRows.length > 3 && (
                      <button
                        onClick={() =>
                          setManualRows((prev) => prev.filter((_, i) => i !== idx))
                        }
                        aria-label="Remove month"
                        className="text-slate-500 hover:text-rose-400 p-1"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                ))}
              </div>

              <div className="flex items-center justify-between pt-1">
                <button
                  onClick={handleAddRow}
                  className="inline-flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700"
                >
                  <Plus className="h-3.5 w-3.5 text-cyan-400" />
                  Add Month
                </button>
                <span className="text-xs text-slate-400">
                  {manualRows.filter((r) => r.sales !== '').length} months entered
                </span>
              </div>
            </div>
          )}
        </GlassCard>

        {/* Step 2: Simple Options & Run */}
        <GlassCard className="p-5 flex flex-col justify-between gap-5">
          <div className="space-y-5">
            <SectionHeader
              title="Step 2: Forecast Options"
              subtitle="Choose duration and let AI select the best model"
            />

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-2">
                How many months ahead?
              </label>
              <div className="grid grid-cols-3 gap-2">
                {[3, 6, 12].map((h) => (
                  <button
                    key={h}
                    onClick={() => setHorizon(h)}
                    className={`py-2.5 rounded-xl text-xs font-semibold border transition-all ${
                      horizon === h
                        ? 'bg-gradient-to-r from-purple-600 to-cyan-500 text-white border-transparent shadow-glowPurple'
                        : 'bg-[#0B1020] text-slate-300 border-slate-700 hover:border-slate-500'
                    }`}
                  >
                    {h} Months
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-2">
                Forecasting Method
              </label>
              <select
                value={modelId}
                onChange={(e) => setModelId(e.target.value)}
                className="w-full bg-[#0B1020] border border-slate-700 rounded-xl px-3.5 py-2.5 text-xs text-white"
              >
                <option value="auto">Auto-Best AI Model (Recommended)</option>
                <option value="random_forest">Random Forest</option>
                <option value="xgboost">XGBoost</option>
                <option value="holt_winters">Holt-Winters Exponential Smoothing</option>
                <option value="sarima">ARIMA / SARIMA</option>
              </select>
            </div>
          </div>

          <button
            onClick={inputMode === 'csv' ? handlePredictCsv : handlePredictValues}
            disabled={submitting}
            className="w-full py-3 px-4 rounded-xl text-sm font-semibold bg-gradient-to-r from-purple-600 via-indigo-600 to-cyan-500 hover:from-purple-500 hover:to-cyan-400 text-white shadow-glowPurple transition-all flex items-center justify-center gap-2 disabled:opacity-60"
          >
            <TrendingUp className="h-4 w-4" />
            {submitting ? 'Training AI & Predicting…' : `Predict Next ${horizon} Months`}
          </button>
        </GlassCard>
      </div>

      {/* Results Area */}
      {result && (
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          className="space-y-6"
        >
          {/* Summary Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <GlassCard hover className="p-5">
              <p className="text-[11px] uppercase tracking-wider text-slate-400">
                Predicted Total ({horizon}M)
              </p>
              <div className="mt-2 text-2xl font-bold text-white">
                <AnimatedCounter value={result.summary.expected_total_revenue} prefix="$" />
              </div>
              <p className="text-xs text-cyan-300 mt-1">
                Model: {result.selected_model.model_name}
              </p>
            </GlassCard>

            <GlassCard hover className="p-5">
              <p className="text-[11px] uppercase tracking-wider text-slate-400">
                Avg Monthly Sales
              </p>
              <div className="mt-2 text-2xl font-bold text-white">
                <AnimatedCounter value={result.summary.average_predicted_monthly_sales} prefix="$" />
              </div>
              <p className="text-xs text-slate-400 mt-1">
                Historical avg: {formatCurrency(result.data_summary?.historical_avg_monthly)}
              </p>
            </GlassCard>

            <GlassCard hover className="p-5">
              <p className="text-[11px] uppercase tracking-wider text-slate-400">
                Best Expected Month
              </p>
              <div className="mt-2 text-xl font-bold text-emerald-400 tabular-nums">
                {formatCurrency(result.summary.highest_predicted_month?.predicted_sales)}
              </div>
              <p className="text-xs text-slate-300 mt-1">
                {result.summary.highest_predicted_month?.year_month}
              </p>
            </GlassCard>

            <GlassCard hover className="p-5">
              <p className="text-[11px] uppercase tracking-wider text-slate-400">
                Trend Direction
              </p>
              <div className="mt-2 flex items-center gap-2 text-xl font-bold text-white capitalize">
                {result.summary.trend_direction === 'upward' ? (
                  <ArrowUpRight className="h-5 w-5 text-emerald-400" />
                ) : result.summary.trend_direction === 'downward' ? (
                  <ArrowDownRight className="h-5 w-5 text-rose-400" />
                ) : (
                  <TrendingUp className="h-5 w-5 text-cyan-400" />
                )}
                <span>{result.summary.trend_direction}</span>
              </div>
              <p className="text-xs text-slate-400 mt-1">
                {result.summary.vs_trailing_window_pct >= 0 ? '+' : ''}
                {result.summary.vs_trailing_window_pct}% vs recent months
              </p>
            </GlassCard>
          </div>

          {/* Chart & Monthly Forecast Table */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            <GlassCard className="p-5 lg:col-span-2">
              <SectionHeader
                title="Your Historical Sales (Solid) & Future Forecast (Dashed)"
                subtitle={result.note}
                action={
                  <button
                    onClick={handleDownloadResultCsv}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-cyan-300 border border-slate-700"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Download CSV
                  </button>
                }
              />
              <div className="h-80">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart data={result.chart_series}>
                    <defs>
                      <linearGradient id="customCi" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#8B5CF6" stopOpacity={0.28} />
                        <stop offset="95%" stopColor="#8B5CF6" stopOpacity={0.04} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.12)" />
                    <XAxis dataKey="year_month" stroke="#94A3B8" fontSize={11} />
                    <YAxis stroke="#94A3B8" fontSize={11} tickFormatter={formatCompactCurrency} />
                    <Tooltip content={<ChartTooltip />} />
                    <Legend wrapperStyle={{ fontSize: '12px' }} />
                    {splitMarker && (
                      <ReferenceLine x={splitMarker} stroke="#64748B" strokeDasharray="4 4" />
                    )}
                    <Area
                      type="monotone"
                      dataKey="ci_upper"
                      name="Upper Range"
                      stroke="rgba(139,92,246,0.4)"
                      fill="url(#customCi)"
                      connectNulls={false}
                    />
                    <Line
                      type="monotone"
                      dataKey="ci_lower"
                      name="Lower Range"
                      stroke="rgba(139,92,246,0.4)"
                      strokeDasharray="2 3"
                      dot={false}
                      connectNulls={false}
                    />
                    <Line
                      type="monotone"
                      dataKey="actual_sales"
                      name="Your Historical Sales"
                      stroke="#22D3EE"
                      strokeWidth={2.6}
                      dot={{ r: 3 }}
                      connectNulls={false}
                    />
                    <Line
                      type="monotone"
                      dataKey="forecast_sales"
                      name="Predicted Sales"
                      stroke="#8B5CF6"
                      strokeWidth={3}
                      strokeDasharray="7 4"
                      dot={{ r: 4, fill: '#8B5CF6', stroke: '#fff', strokeWidth: 1.5 }}
                      connectNulls={false}
                    />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            </GlassCard>

            <GlassCard className="p-5">
              <SectionHeader title="Month-by-Month Predictions" subtitle="Ready to export or plan" />
              <div className="max-h-80 overflow-y-auto">
                <table className="w-full text-xs text-left">
                  <thead>
                    <tr className="border-b border-slate-800 text-slate-400">
                      <th className="py-2 pr-2">Month</th>
                      <th className="py-2 pr-2 text-right">Predicted</th>
                      <th className="py-2 text-right">Range</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {result.forecast.map((row) => (
                      <tr key={row.year_month}>
                        <td className="py-2 pr-2 font-semibold text-white">{row.year_month}</td>
                        <td className="py-2 pr-2 text-right font-bold text-cyan-300 tabular-nums">
                          {formatCurrency(row.predicted_sales)}
                        </td>
                        <td className="py-2 text-right text-[11px] text-slate-400 tabular-nums">
                          {formatCompactCurrency(row.ci_lower)} – {formatCompactCurrency(row.ci_upper)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </GlassCard>
          </div>
        </motion.div>
      )}
    </div>
  );
}
