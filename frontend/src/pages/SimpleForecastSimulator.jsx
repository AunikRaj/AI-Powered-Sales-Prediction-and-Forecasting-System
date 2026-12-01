import React, { useCallback, useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import {
  Area,
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  Award,
  Download,
  RotateCcw,
  Sliders,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import { api, downloadFileFromUrl } from '../api/client';
import AnimatedCounter from '../components/ui/AnimatedCounter';
import ChartTooltip from '../components/ui/ChartTooltip';
import { GlassCard, PageLoader, SectionHeader } from '../components/ui/GlassCard';
import { useToast } from '../components/ui/ToastProvider';
import { formatCompactCurrency, formatCurrency, formatPercent } from '../utils/formatters';

const MODEL_OPTIONS = [
  { id: 'auto', label: 'Auto-Select Best Model (Recommended)' },
  { id: 'random_forest', label: 'Random Forest Regressor' },
  { id: 'xgboost', label: 'XGBoost Regressor' },
  { id: 'holt_winters', label: 'Holt-Winters Smoothing' },
  { id: 'sarima', label: 'ARIMA / SARIMA' },
  { id: 'seasonal_naive', label: 'Seasonal Naive Baseline' },
];

export default function SimpleForecastSimulator() {
  const [horizon, setHorizon] = useState(6);
  const [modelId, setModelId] = useState('auto');
  const [forecastData, setForecastData] = useState(null);
  const [loadingForecast, setLoadingForecast] = useState(true);

  const [growthPct, setGrowthPct] = useState(5);
  const [discountPct, setDiscountPct] = useState(12.0);
  const [simData, setSimData] = useState(null);
  const [loadingSim, setLoadingSim] = useState(true);

  const { addToast } = useToast();

  const fetchForecast = useCallback(
    async (nextModel, nextHorizon) => {
      setLoadingForecast(true);
      try {
        const res = await api.predictForecast({
          model_id: nextModel,
          horizon: nextHorizon,
        });
        setForecastData(res);
      } catch (err) {
        addToast(err.message || 'Could not generate store forecast.', 'error');
      } finally {
        setLoadingForecast(false);
      }
    },
    [addToast]
  );

  useEffect(() => {
    fetchForecast(modelId, horizon);
  }, [modelId, horizon, fetchForecast]);

  useEffect(() => {
    const timer = setTimeout(async () => {
      try {
        const res = await api.runSimulator({
          expected_sales_growth_pct: growthPct,
          discount_pct: discountPct,
          quantity_adjustment_pct: 0,
          horizon,
          model_id: modelId,
        });
        setSimData(res);
      } catch (err) {
        addToast(err.message || 'Simulation update failed.', 'error');
      } finally {
        setLoadingSim(false);
      }
    }, 180);

    return () => clearTimeout(timer);
  }, [growthPct, discountPct, horizon, modelId, addToast]);

  const applyMarginRecovery = () => {
    setGrowthPct(4);
    setDiscountPct(8);
    addToast('Applied Margin Recovery preset (8% discount target).', 'info');
  };

  const resetSimulator = () => {
    setGrowthPct(0);
    setDiscountPct(17.4);
    addToast('Reset simulator to historical 17.4% average discount.', 'info');
  };

  const handleDownloadCsv = async () => {
    try {
      await downloadFileFromUrl(
        api.getExportPredictionsUrl({ model_id: modelId, horizon }),
        `salesiq_forecast_${horizon}m.csv`
      );
      addToast('Forecast CSV downloaded.', 'success');
    } catch (err) {
      addToast(err.message || 'Failed to download forecast CSV.', 'error');
    }
  };

  if (loadingForecast && !forecastData) {
    return <PageLoader label="Running AI sales forecast & business simulator..." />;
  }

  const sel = forecastData?.selected_model || {};
  const summary = forecastData?.summary || {};
  const chartData = forecastData?.chart_series || [];
  const splitMarker = chartData.find((p) => !p.is_forecast && p.forecast_sales !== null)?.year_month;

  const impact = simData?.impact_summary || {};
  const calib = simData?.historical_calibration || {};

  return (
    <div className="space-y-6">
      {/* Section 1: Store AI Forecast Controls & Trajectory */}
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35 }}
      >
        <GlassCard className="p-5">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div>
              <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-cyan-300 mb-1">
                <Award className="h-3.5 w-3.5" />
                <span>Store AI Forecast · Active: {sel.model_name || 'Best Model'}</span>
              </div>
              <h2 className="text-lg font-bold text-white">Future Furniture Store Revenue</h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Choose how many months ahead to predict and switch forecasting engines anytime.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <div>
                <span className="block text-[11px] text-slate-400 mb-1">Duration</span>
                <div className="inline-flex rounded-xl bg-[#0B1020] p-1 border border-slate-700/80">
                  {[3, 6, 12].map((h) => (
                    <button
                      key={h}
                      onClick={() => setHorizon(h)}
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
                <span className="block text-[11px] text-slate-400 mb-1">Prediction Model</span>
                <select
                  value={modelId}
                  onChange={(e) => setModelId(e.target.value)}
                  className="bg-[#0B1020] border border-slate-700/80 rounded-xl px-3.5 py-2 text-xs text-white focus:outline-none focus:border-purple-500 min-w-[220px]"
                >
                  {MODEL_OPTIONS.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="self-end">
                <button
                  onClick={handleDownloadCsv}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-white border border-slate-700 transition-colors"
                >
                  <Download className="h-3.5 w-3.5 text-cyan-400" />
                  Download CSV
                </button>
              </div>
            </div>
          </div>
        </GlassCard>
      </motion.div>

      {/* 4 Summary KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <GlassCard hover className="p-5">
          <p className="text-[11px] uppercase tracking-wider text-slate-400">Expected Total Sales</p>
          <div className="mt-2 text-2xl font-bold text-white">
            <AnimatedCounter value={summary.expected_total_revenue || 0} prefix="$" decimals={0} />
          </div>
          <p className="text-xs text-cyan-300 mt-1.5">Next {horizon} months projected</p>
        </GlassCard>

        <GlassCard hover className="p-5">
          <p className="text-[11px] uppercase tracking-wider text-slate-400">Avg Monthly Forecast</p>
          <div className="mt-2 text-2xl font-bold text-white">
            <AnimatedCounter
              value={summary.average_predicted_monthly_sales || 0}
              prefix="$"
              decimals={0}
            />
          </div>
          <p className="text-xs text-slate-400 mt-1.5">Projected monthly run-rate</p>
        </GlassCard>

        <GlassCard hover className="p-5">
          <p className="text-[11px] uppercase tracking-wider text-slate-400">Peak Month Estimate</p>
          <div className="mt-2 text-2xl font-bold text-emerald-400 tabular-nums">
            {formatCurrency(summary.highest_predicted_month?.predicted_sales || 0)}
          </div>
          <p className="text-xs text-slate-300 mt-1.5">
            {summary.highest_predicted_month?.year_month || '—'}
          </p>
        </GlassCard>

        <GlassCard hover className="p-5">
          <p className="text-[11px] uppercase tracking-wider text-slate-400">Outlook Direction</p>
          <div className="mt-2 flex items-center gap-2 text-2xl font-bold text-white capitalize">
            {summary.trend_direction === 'upward' ? (
              <ArrowUpRight className="h-6 w-6 text-emerald-400" />
            ) : summary.trend_direction === 'downward' ? (
              <ArrowDownRight className="h-6 w-6 text-rose-400" />
            ) : (
              <TrendingUp className="h-6 w-6 text-cyan-400" />
            )}
            <span>{summary.trend_direction || 'Steady'}</span>
          </div>
          <p className="text-xs text-slate-400 mt-1.5">
            {summary.vs_trailing_window_pct >= 0 ? '+' : ''}
            {summary.vs_trailing_window_pct ?? 0}% vs previous {horizon}M
          </p>
        </GlassCard>
      </div>

      {/* Main Forecast Chart (Solid Historical + Dashed Future + 95% Band) */}
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4, delay: 0.1 }}
      >
        <GlassCard className="p-5">
          <SectionHeader
            title="Past Sales (Solid) vs Predicted Future Sales (Dashed)"
            subtitle={`Shaded area shows the 95% confidence range · Model: ${sel.model_name || 'Auto'}`}
            badge={`${horizon}-Month Forecast`}
          />
          <div className="h-80 sm:h-96">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={chartData}>
                <defs>
                  <linearGradient id="simpleCiFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#8B5CF6" stopOpacity={0.28} />
                    <stop offset="95%" stopColor="#8B5CF6" stopOpacity={0.04} />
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
                    label={{
                      value: 'Forecast Start',
                      fill: '#94A3B8',
                      fontSize: 10,
                      position: 'insideTopRight',
                    }}
                  />
                )}
                <Area
                  type="monotone"
                  dataKey="ci_upper"
                  name="Upper Estimate"
                  stroke="rgba(139,92,246,0.4)"
                  strokeDasharray="2 3"
                  fill="url(#simpleCiFill)"
                  connectNulls={false}
                />
                <Line
                  type="monotone"
                  dataKey="ci_lower"
                  name="Lower Estimate"
                  stroke="rgba(139,92,246,0.4)"
                  strokeDasharray="2 3"
                  dot={false}
                  connectNulls={false}
                />
                <Line
                  type="monotone"
                  dataKey="actual_sales"
                  name="Actual Past Sales (Solid)"
                  stroke="#22D3EE"
                  strokeWidth={2.5}
                  dot={{ r: 2 }}
                  connectNulls={false}
                />
                <Line
                  type="monotone"
                  dataKey="forecast_sales"
                  name="AI Future Forecast (Dashed)"
                  stroke="#8B5CF6"
                  strokeWidth={3}
                  strokeDasharray="7 4"
                  dot={{ r: 4, fill: '#8B5CF6', stroke: '#F8FAFC', strokeWidth: 1.5 }}
                  connectNulls={false}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </GlassCard>
      </motion.div>

      {/* Section 2: Interactive What-If Business Simulator */}
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4, delay: 0.16 }}
        className="space-y-5"
      >
        <GlassCard className="p-5 sm:p-6 space-y-5 border border-cyan-500/20">
          <SectionHeader
            title="What-If Business Simulator"
            subtitle="Move the sliders below to test how growth and discounting affect future revenue & profit"
            badge="Interactive Scenarios"
            action={
              <div className="flex flex-wrap gap-2">
                <button
                  onClick={applyMarginRecovery}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 hover:bg-emerald-500/25 transition-colors"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  Margin Recovery 8%
                </button>
                <button
                  onClick={resetSimulator}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium bg-slate-800 text-slate-300 border border-slate-700 hover:text-white transition-colors"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Reset
                </button>
              </div>
            }
          />

          {/* 2 Intuitive Sliders */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="p-4 rounded-2xl bg-[#0B1020]/70 border border-slate-800">
              <div className="flex justify-between items-center text-xs mb-3">
                <span className="font-semibold text-slate-200 flex items-center gap-1.5">
                  <Sliders className="h-3.5 w-3.5 text-cyan-400" />
                  Expected Sales Growth %
                </span>
                <span className="text-sm font-bold text-cyan-300 tabular-nums">
                  {growthPct >= 0 ? '+' : ''}
                  {growthPct}%
                </span>
              </div>
              <input
                type="range"
                aria-label="Expected Sales Growth Percentage"
                min={-25}
                max={50}
                step={1}
                value={growthPct}
                onChange={(e) => setGrowthPct(Number(e.target.value))}
                className="w-full salesiq-slider"
              />
              <div className="flex justify-between text-[11px] text-slate-500 mt-1.5">
                <span>-25%</span>
                <span>0% Baseline</span>
                <span>+50%</span>
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-[#0B1020]/70 border border-slate-800">
              <div className="flex justify-between items-center text-xs mb-3">
                <span className="font-semibold text-slate-200 flex items-center gap-1.5">
                  <Sliders className="h-3.5 w-3.5 text-amber-400" />
                  Average Discount %
                </span>
                <span className="text-sm font-bold text-amber-300 tabular-nums">
                  {discountPct.toFixed(1)}%
                </span>
              </div>
              <input
                type="range"
                aria-label="Average Discount Percentage"
                min={0}
                max={40}
                step={0.5}
                value={discountPct}
                onChange={(e) => setDiscountPct(Number(e.target.value))}
                className="w-full salesiq-slider"
              />
              <div className="flex justify-between text-[11px] text-slate-500 mt-1.5">
                <span>0% (Full Price)</span>
                <span>Store Avg: {calib.historical_avg_discount_pct || 17.4}%</span>
                <span>40%</span>
              </div>
            </div>
          </div>

          {/* Live Simulated Impact Summary */}
          {!loadingSim && simData && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="p-4 rounded-2xl bg-[#0B1020]/75 border border-slate-800">
                <p className="text-[11px] uppercase tracking-wider text-slate-400">
                  Simulated {horizon}M Revenue
                </p>
                <div className="text-2xl font-bold text-cyan-300 mt-1">
                  <AnimatedCounter value={impact.simulated_total_revenue || 0} prefix="$" decimals={0} />
                </div>
                <p
                  className={`text-xs font-medium mt-1 ${
                    (impact.revenue_impact_amount || 0) >= 0 ? 'text-emerald-400' : 'text-rose-400'
                  }`}
                >
                  {(impact.revenue_impact_amount || 0) >= 0 ? '+' : ''}
                  {formatCurrency(impact.revenue_impact_amount)} vs baseline
                </p>
              </div>

              <div className="p-4 rounded-2xl bg-[#0B1020]/75 border border-slate-800">
                <p className="text-[11px] uppercase tracking-wider text-slate-400">
                  Simulated {horizon}M Profit
                </p>
                <div
                  className={`text-2xl font-bold mt-1 ${
                    (impact.simulated_total_profit || 0) >= 0 ? 'text-emerald-400' : 'text-rose-400'
                  }`}
                >
                  <AnimatedCounter value={impact.simulated_total_profit || 0} prefix="$" decimals={0} />
                </div>
                <p
                  className={`text-xs font-medium mt-1 ${
                    (impact.profit_impact_amount || 0) >= 0 ? 'text-emerald-400' : 'text-rose-400'
                  }`}
                >
                  {(impact.profit_impact_amount || 0) >= 0 ? '+' : ''}
                  {formatCurrency(impact.profit_impact_amount)} vs baseline
                </p>
              </div>

              <div className="p-4 rounded-2xl bg-[#0B1020]/75 border border-slate-800">
                <p className="text-[11px] uppercase tracking-wider text-slate-400">
                  Estimated Profit Margin
                </p>
                <div
                  className={`text-2xl font-bold mt-1 ${
                    (calib.simulated_margin_pct || 0) >= 0 ? 'text-emerald-400' : 'text-rose-400'
                  }`}
                >
                  {formatPercent(calib.simulated_margin_pct ?? 0, 2)}
                </div>
                <p className="text-xs text-slate-400 mt-1">
                  Baseline avg margin: {calib.historical_aggregate_margin_pct ?? 2.49}%
                </p>
              </div>
            </div>
          )}

          {/* Non-Causality Disclaimer */}
          <div className="rounded-xl border border-amber-500/25 bg-amber-500/10 px-4 py-3 text-xs text-amber-100/90 flex items-start gap-2.5">
            <AlertTriangle className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" />
            <p className="leading-relaxed">
              <strong>Planning Estimate Only (Non-Causal):</strong> Margin changes reflect the
              historical pattern between Furniture discounts and profit across 2,121 orders, not a
              guaranteed causal pricing rule.
            </p>
          </div>
        </GlassCard>

        {/* Live Comparison Charts */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <GlassCard className="p-5">
            <SectionHeader
              title="Baseline vs Simulated Revenue"
              subtitle={`Monthly revenue impact over ${horizon} months`}
            />
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={simData?.monthly_comparison || []}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.12)" />
                  <XAxis dataKey="year_month" stroke="#94A3B8" fontSize={11} />
                  <YAxis stroke="#94A3B8" fontSize={11} tickFormatter={formatCompactCurrency} />
                  <Tooltip content={<ChartTooltip />} />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                  <Bar dataKey="baseline_revenue" name="Baseline Revenue" fill="#64748B" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="simulated_revenue" name="Simulated Revenue" fill="#22D3EE" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </GlassCard>

          <GlassCard className="p-5">
            <SectionHeader
              title="Baseline vs Simulated Profit"
              subtitle="Shows how changing average discounts lifts or shrinks profit"
            />
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={simData?.monthly_comparison || []}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.12)" />
                  <XAxis dataKey="year_month" stroke="#94A3B8" fontSize={11} />
                  <YAxis stroke="#94A3B8" fontSize={11} tickFormatter={formatCompactCurrency} />
                  <ReferenceLine y={0} stroke="#64748B" />
                  <Tooltip content={<ChartTooltip />} />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                  <Line
                    type="monotone"
                    dataKey="baseline_profit"
                    name="Baseline Profit"
                    stroke="#94A3B8"
                    strokeWidth={2}
                    strokeDasharray="4 4"
                    dot={false}
                  />
                  <Line
                    type="monotone"
                    dataKey="simulated_profit"
                    name="Simulated Profit"
                    stroke="#10B981"
                    strokeWidth={2.8}
                    dot={{ r: 3 }}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </GlassCard>
        </div>
      </motion.div>
    </div>
  );
}
