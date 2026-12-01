import React, { useCallback, useEffect, useState } from 'react';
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
  Award,
  Download,
  FileText,
  Layers,
  Play,
  TrendingUp,
} from 'lucide-react';
import { api, downloadFileFromUrl } from '../api/client';
import AnimatedCounter from '../components/ui/AnimatedCounter';
import ChartTooltip from '../components/ui/ChartTooltip';
import { GlassCard, PageLoader, SectionHeader } from '../components/ui/GlassCard';
import { useToast } from '../components/ui/ToastProvider';
import { formatCompactCurrency, formatCurrency, formatPercent } from '../utils/formatters';

const MODEL_OPTIONS = [
  { id: 'auto', label: 'Auto-Selected Best Model' },
  { id: 'random_forest', label: 'Random Forest Regressor' },
  { id: 'xgboost', label: 'XGBoost Regressor' },
  { id: 'holt_winters', label: 'Holt-Winters ES' },
  { id: 'sarima', label: 'ARIMA / SARIMA' },
  { id: 'seasonal_naive', label: 'Seasonal Naive (Baseline)' },
  { id: 'naive', label: 'Naive Last-Value (Baseline)' },
];

const COMP_COLORS = {
  random_forest: '#10B981',
  xgboost: '#F59E0B',
  holt_winters: '#38BDF8',
  sarima: '#EC4899',
  seasonal_naive: '#94A3B8',
};

export default function AIForecasting() {
  const [modelId, setModelId] = useState(() => localStorage.getItem('salesiq_default_model') || 'auto');
  const [horizon, setHorizon] = useState(() => Number(localStorage.getItem('salesiq_default_horizon')) || 6);
  const [region, setRegion] = useState('All');
  const [subCategory, setSubCategory] = useState('All');
  const [compareModels, setCompareModels] = useState(false);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [running, setRunning] = useState(false);
  const { addToast } = useToast();

  const runForecast = useCallback(
    async (opts = {}) => {
      const mId = opts.modelId ?? modelId;
      const h = opts.horizon ?? horizon;
      const reg = opts.region ?? region;
      const sub = opts.subCategory ?? subCategory;
      setRunning(true);
      try {
        const res = await api.predictForecast({
          model_id: mId,
          horizon: h,
          region: reg === 'All' ? null : reg,
          sub_category: sub === 'All' ? null : sub,
        });
        setData(res);
      } catch (err) {
        addToast(err.message || 'Forecast generation failed.', 'error');
      } finally {
        setRunning(false);
        setLoading(false);
      }
    },
    [modelId, horizon, region, subCategory, addToast]
  );

  useEffect(() => {
    runForecast();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleDownloadCsv = async () => {
    try {
      await downloadFileFromUrl(
        api.getExportPredictionsUrl({
          model_id: modelId,
          horizon,
          region: region === 'All' ? '' : region,
          sub_category: subCategory === 'All' ? '' : subCategory,
        }),
        `salesiq_forecast_${horizon}m.csv`
      );
      addToast(`Downloaded ${horizon}-month forecast CSV.`, 'success');
    } catch (err) {
      addToast(err.message || 'Failed to export CSV.', 'error');
    }
  };

  const handleDownloadPdf = async () => {
    try {
      await downloadFileFromUrl(
        api.getExportPdfReportUrl({ model_id: modelId, horizon }),
        `SalesIQ_Executive_Report_${horizon}M.pdf`
      );
      addToast('Downloaded executive PDF forecast report.', 'success');
    } catch (err) {
      addToast(err.message || 'Failed to generate PDF report.', 'error');
    }
  };

  if (loading && !data) {
    return <PageLoader label="Refitting validated forecasting engine on historical series..." />;
  }

  const sel = data?.selected_model || {};
  const valMetrics = sel.validation_metrics || {};
  const summary = data?.summary || {};
  const chartData = (data?.chart_series || []).map((pt) => ({
    ...pt,
    ci_band:
      pt.ci_lower !== null && pt.ci_upper !== null ? [pt.ci_lower, pt.ci_upper] : null,
  }));

  const splitMarker = data?.chart_series?.find((p) => !p.is_forecast && p.forecast_sales !== null)?.year_month;

  return (
    <div className="space-y-6">
      {/* Control Studio Bar */}
      <GlassCard className="p-5">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="flex flex-wrap items-end gap-3.5">
            <div>
              <label className="block text-[11px] font-medium text-slate-400 mb-1.5">
                Forecasting Algorithm
              </label>
              <select
                value={modelId}
                onChange={(e) => {
                  const v = e.target.value;
                  setModelId(v);
                  runForecast({ modelId: v });
                }}
                className="bg-[#0B1020] border border-slate-700/80 rounded-xl px-3.5 py-2 text-xs text-white focus:outline-none focus:border-purple-500 min-w-[220px]"
              >
                {MODEL_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-400 mb-1.5">
                Forecast Duration
              </label>
              <div className="inline-flex rounded-xl bg-[#0B1020] p-1 border border-slate-700/80">
                {[3, 6, 12].map((h) => (
                  <button
                    key={h}
                    onClick={() => {
                      setHorizon(h);
                      runForecast({ horizon: h });
                    }}
                    className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                      horizon === h
                        ? 'bg-gradient-to-r from-purple-600 to-cyan-500 text-white shadow-glowPurple'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {h}M
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-400 mb-1.5">Region</label>
              <select
                value={region}
                onChange={(e) => {
                  const r = e.target.value;
                  setRegion(r);
                  runForecast({ region: r });
                }}
                className="bg-[#0B1020] border border-slate-700/80 rounded-xl px-3 py-2 text-xs text-white"
              >
                {['All', 'West', 'East', 'Central', 'South'].map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-400 mb-1.5">Sub-Category</label>
              <select
                value={subCategory}
                onChange={(e) => {
                  const s = e.target.value;
                  setSubCategory(s);
                  runForecast({ subCategory: s });
                }}
                className="bg-[#0B1020] border border-slate-700/80 rounded-xl px-3 py-2 text-xs text-white"
              >
                {['All', 'Chairs', 'Tables', 'Bookcases', 'Furnishings'].map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              onClick={() => setCompareModels((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-medium border transition-colors ${
                compareModels
                  ? 'bg-cyan-500/20 text-cyan-200 border-cyan-500/40'
                  : 'bg-[#0B1020] text-slate-300 border-slate-700/80 hover:border-slate-500'
              }`}
            >
              <Layers className="h-3.5 w-3.5" />
              Compare Models
            </button>

            <button
              onClick={() => runForecast()}
              disabled={running}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-gradient-to-r from-purple-600 to-cyan-500 hover:from-purple-500 hover:to-cyan-400 text-white shadow-glowPurple transition-all disabled:opacity-60"
            >
              <Play className="h-3.5 w-3.5" />
              {running ? 'Forecasting…' : 'Generate Forecast'}
            </button>

            <button
              onClick={handleDownloadCsv}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-100 border border-slate-700"
            >
              <Download className="h-3.5 w-3.5 text-cyan-400" />
              CSV
            </button>

            <button
              onClick={handleDownloadPdf}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-100 border border-slate-700"
            >
              <FileText className="h-3.5 w-3.5 text-purple-400" />
              PDF
            </button>
          </div>
        </div>
      </GlassCard>

      {/* Forecast Summary KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-4">
        <GlassCard hover className="p-4">
          <p className="text-[11px] uppercase tracking-wider text-slate-400">Expected Total Revenue</p>
          <div className="mt-2 text-2xl font-bold text-white">
            <AnimatedCounter value={summary.expected_total_revenue || 0} prefix="$" decimals={0} />
          </div>
          <p className="text-xs text-cyan-300 mt-1.5">Next {data?.horizon_months} months cumulative</p>
        </GlassCard>

        <GlassCard hover className="p-4">
          <p className="text-[11px] uppercase tracking-wider text-slate-400">Avg Monthly Forecast</p>
          <div className="mt-2 text-2xl font-bold text-white">
            <AnimatedCounter value={summary.average_predicted_monthly_sales || 0} prefix="$" decimals={0} />
          </div>
          <p className="text-xs text-slate-400 mt-1.5">Per-month revenue run-rate</p>
        </GlassCard>

        <GlassCard hover className="p-4">
          <p className="text-[11px] uppercase tracking-wider text-slate-400">Highest Predicted Month</p>
          <div className="mt-2 text-xl font-bold text-emerald-400 tabular-nums">
            {formatCurrency(summary.highest_predicted_month?.predicted_sales)}
          </div>
          <p className="text-xs text-slate-300 mt-1.5">{summary.highest_predicted_month?.year_month}</p>
        </GlassCard>

        <GlassCard hover className="p-4">
          <p className="text-[11px] uppercase tracking-wider text-slate-400">Lowest Predicted Month</p>
          <div className="mt-2 text-xl font-bold text-amber-300 tabular-nums">
            {formatCurrency(summary.lowest_predicted_month?.predicted_sales)}
          </div>
          <p className="text-xs text-slate-300 mt-1.5">{summary.lowest_predicted_month?.year_month}</p>
        </GlassCard>

        <GlassCard hover className="p-4">
          <p className="text-[11px] uppercase tracking-wider text-slate-400">Trend Direction</p>
          <div className="mt-2 flex items-center gap-2 text-xl font-bold text-white capitalize">
            {summary.trend_direction === 'upward' ? (
              <ArrowUpRight className="h-5 w-5 text-emerald-400" />
            ) : summary.trend_direction === 'downward' ? (
              <ArrowDownRight className="h-5 w-5 text-rose-400" />
            ) : (
              <TrendingUp className="h-5 w-5 text-cyan-400" />
            )}
            <span>{summary.trend_direction || '—'}</span>
          </div>
          <p className="text-xs text-slate-400 mt-1.5">
            {summary.vs_trailing_window_pct >= 0 ? '+' : ''}
            {summary.vs_trailing_window_pct}% vs trailing {data?.horizon_months}M
          </p>
        </GlassCard>
      </div>

      {/* Interactive Forecast Visualization */}
      <GlassCard className="p-5">
        <SectionHeader
          title="Historical Revenue (Solid) & Future AI Forecast (Dashed)"
          subtitle={`Active model: ${sel.model_name} (${sel.family}) · Shaded band represents 95% prediction interval`}
          badge={valMetrics.is_best ? 'Best Validated Model' : `Rank #${valMetrics.rank || '-'}`}
        />
        <div className="h-[400px]">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={chartData}>
              <defs>
                <linearGradient id="ciFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#8B5CF6" stopOpacity={0.28} />
                  <stop offset="95%" stopColor="#8B5CF6" stopOpacity={0.05} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.12)" />
              <XAxis dataKey="year_month" stroke="#94A3B8" fontSize={11} minTickGap={18} />
              <YAxis stroke="#94A3B8" fontSize={11} tickFormatter={formatCompactCurrency} />
              <Tooltip content={<ChartTooltip />} />
              <Legend wrapperStyle={{ fontSize: '12px' }} />
              {splitMarker && (
                <ReferenceLine
                  x={splitMarker}
                  stroke="#64748B"
                  strokeDasharray="4 4"
                  label={{ value: 'Forecast Start', fill: '#94A3B8', fontSize: 10, position: 'insideTopRight' }}
                />
              )}

              {/* Upper & Lower interval lines */}
              <Area
                type="monotone"
                dataKey="ci_upper"
                name="95% Upper Bound"
                stroke="rgba(139,92,246,0.45)"
                strokeDasharray="2 3"
                fill="url(#ciFill)"
                connectNulls={false}
              />
              <Line
                type="monotone"
                dataKey="ci_lower"
                name="95% Lower Bound"
                stroke="rgba(139,92,246,0.45)"
                strokeDasharray="2 3"
                dot={false}
                connectNulls={false}
              />

              {/* Solid historical line */}
              <Line
                type="monotone"
                dataKey="actual_sales"
                name="Historical Sales (Solid)"
                stroke="#22D3EE"
                strokeWidth={2.6}
                dot={{ r: 2 }}
                connectNulls={false}
              />

              {/* Distinct dashed forecast line */}
              <Line
                type="monotone"
                dataKey="forecast_sales"
                name={`${sel.model_name} Forecast (Dashed)`}
                stroke="#8B5CF6"
                strokeWidth={3}
                strokeDasharray="7 4"
                dot={{ r: 4, fill: '#8B5CF6', stroke: '#F8FAFC', strokeWidth: 1.5 }}
                connectNulls={false}
              />

              {/* Optional comparison model trajectories */}
              {compareModels &&
                (data?.comparison_models || [])
                  .filter((c) => c.model_id !== sel.model_id)
                  .map((c) => (
                    <Line
                      key={c.model_id}
                      type="monotone"
                      dataKey={c.model_id}
                      name={c.model_name}
                      stroke={COMP_COLORS[c.model_id] || '#CBD5E1'}
                      strokeWidth={1.8}
                      strokeDasharray="3 3"
                      dot={false}
                      connectNulls={false}
                    />
                  ))}
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </GlassCard>

      {/* Model Validation Metrics + Monthly Prediction Table */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <GlassCard className="p-5 space-y-4">
          <div className="flex items-center gap-2.5">
            <Award className="h-5 w-5 text-purple-400" />
            <div>
              <h3 className="text-base font-semibold text-white">{sel.model_name}</h3>
              <p className="text-xs text-slate-400">{sel.family}</p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="p-3 rounded-xl bg-[#0B1020]/75 border border-slate-800">
              <div className="text-[11px] text-slate-400">Validation RMSE</div>
              <div className="text-base font-bold text-white mt-0.5 tabular-nums">
                {formatCurrency(valMetrics.rmse)}
              </div>
            </div>
            <div className="p-3 rounded-xl bg-[#0B1020]/75 border border-slate-800">
              <div className="text-[11px] text-slate-400">Validation MAE</div>
              <div className="text-base font-bold text-white mt-0.5 tabular-nums">
                {formatCurrency(valMetrics.mae)}
              </div>
            </div>
            <div className="p-3 rounded-xl bg-[#0B1020]/75 border border-slate-800">
              <div className="text-[11px] text-slate-400">Validation MAPE</div>
              <div className="text-base font-bold text-cyan-300 mt-0.5 tabular-nums">
                {valMetrics.mape !== null && valMetrics.mape !== undefined
                  ? formatPercent(valMetrics.mape, 2)
                  : '—'}
              </div>
            </div>
            <div className="p-3 rounded-xl bg-[#0B1020]/75 border border-slate-800">
              <div className="text-[11px] text-slate-400">Validation R²</div>
              <div className="text-base font-bold text-emerald-400 mt-0.5 tabular-nums">
                {valMetrics.r2 ?? '—'}
              </div>
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-purple-500/10 border border-purple-500/20 text-xs text-slate-300 space-y-1.5">
            <div className="font-semibold text-purple-200">Interval Methodology</div>
            <p>{sel.interval_support}</p>
            <p className="text-slate-400 pt-1">{data?.disclaimer}</p>
          </div>
        </GlassCard>

        <GlassCard className="p-5 lg:col-span-2 overflow-hidden">
          <SectionHeader
            title="Predicted Monthly Revenue Schedule"
            subtitle="Point forecasts with 95% lower and upper bounds"
          />
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead>
                <tr className="border-b border-slate-800 text-slate-400 uppercase tracking-wider">
                  <th className="py-2.5 pr-4">Month</th>
                  <th className="py-2.5 pr-4 text-right">Predicted Sales</th>
                  <th className="py-2.5 pr-4 text-right">95% Lower</th>
                  <th className="py-2.5 pr-4 text-right">95% Upper</th>
                  <th className="py-2.5 text-right">Interval Width</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {(data?.forecast || []).map((row) => (
                  <tr key={row.year_month} className="hover:bg-slate-800/35 transition-colors">
                    <td className="py-2.5 pr-4 font-semibold text-slate-100">{row.year_month}</td>
                    <td className="py-2.5 pr-4 text-right font-bold text-cyan-300 tabular-nums">
                      {formatCurrency(row.predicted_sales, 2)}
                    </td>
                    <td className="py-2.5 pr-4 text-right text-slate-300 tabular-nums">
                      {formatCurrency(row.ci_lower, 2)}
                    </td>
                    <td className="py-2.5 pr-4 text-right text-slate-300 tabular-nums">
                      {formatCurrency(row.ci_upper, 2)}
                    </td>
                    <td className="py-2.5 text-right text-slate-400 tabular-nums">
                      ±{formatCurrency((row.ci_upper - row.ci_lower) / 2, 0)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </GlassCard>
      </div>
    </div>
  );
}
