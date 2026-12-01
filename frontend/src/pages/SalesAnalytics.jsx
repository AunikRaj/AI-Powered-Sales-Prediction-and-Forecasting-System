import React, { useCallback, useEffect, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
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
import { Activity, Calendar, CheckCircle2, Info, TrendingUp } from 'lucide-react';
import { api } from '../api/client';
import ChartTooltip from '../components/ui/ChartTooltip';
import { GlassCard, PageLoader, SectionHeader } from '../components/ui/GlassCard';
import { useToast } from '../components/ui/ToastProvider';
import { formatCompactCurrency, formatCurrency, formatPercent } from '../utils/formatters';

export default function SalesAnalytics() {
  const [region, setRegion] = useState('All');
  const [subCategory, setSubCategory] = useState('All');
  const [granularity, setGranularity] = useState('monthly');
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const { addToast } = useToast();

  const fetchTrends = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.getSalesTrends({ region, sub_category: subCategory });
      setData(res);
    } catch (err) {
      addToast(err.message || 'Failed to load sales analytics.', 'error');
    } finally {
      setLoading(false);
    }
  }, [region, subCategory, addToast]);

  useEffect(() => {
    fetchTrends();
  }, [fetchTrends]);

  if (loading && !data) {
    return <PageLoader label="Running time-series decomposition & stationarity diagnostics..." />;
  }

  const diag = data?.diagnostics || {};
  const trend = diag.linear_trend || {};
  const adfRaw = diag.adf_raw || {};
  const adfDiff = diag.adf_first_diff || {};
  const kw = diag.kruskal_wallis_monthly || {};
  const decomp = diag.decomposition || {};

  return (
    <div className="space-y-6">
      {/* Scope & Granularity Bar */}
      <GlassCard className="p-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <div>
              <label className="block text-[11px] text-slate-400 mb-1">Region Scope</label>
              <select
                value={region}
                onChange={(e) => setRegion(e.target.value)}
                className="bg-[#0B1020] border border-slate-700/80 rounded-xl px-3 py-1.5 text-xs text-slate-100"
              >
                {['All', 'West', 'East', 'Central', 'South'].map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] text-slate-400 mb-1">Sub-Category</label>
              <select
                value={subCategory}
                onChange={(e) => setSubCategory(e.target.value)}
                className="bg-[#0B1020] border border-slate-700/80 rounded-xl px-3 py-1.5 text-xs text-slate-100"
              >
                {['All', 'Chairs', 'Tables', 'Bookcases', 'Furnishings'].map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="inline-flex rounded-xl bg-[#0B1020] p-1 border border-slate-700/80">
            {['monthly', 'weekly'].map((g) => (
              <button
                key={g}
                onClick={() => setGranularity(g)}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-medium capitalize transition-colors ${
                  granularity === g
                    ? 'bg-gradient-to-r from-purple-600 to-cyan-500 text-white'
                    : 'text-slate-400 hover:text-slate-100'
                }`}
              >
                {g} Series ({g === 'monthly' ? data?.monthly?.length || 0 : data?.weekly?.length || 0})
              </button>
            ))}
          </div>
        </div>
      </GlassCard>

      {/* Primary Time-Series Chart */}
      <GlassCard className="p-5">
        <SectionHeader
          title={
            granularity === 'monthly'
              ? 'Monthly Revenue with 3M & 6M Rolling Moving Averages'
              : 'Weekly Furniture Revenue & Order Cadence'
          }
          subtitle={
            granularity === 'monthly'
              ? 'Smooths short-term order spikes to reveal underlying growth trajectory'
              : 'Continuous Monday-start weekly aggregation across 2014–2017'
          }
          badge={trend.direction ? `Trend: ${trend.direction.toUpperCase()}` : undefined}
        />
        <div className="h-80">
          <ResponsiveContainer width="100%" height="100%">
            {granularity === 'monthly' ? (
              <ComposedChart data={data?.monthly || []}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.12)" />
                <XAxis dataKey="year_month" stroke="#94A3B8" fontSize={11} minTickGap={20} />
                <YAxis stroke="#94A3B8" fontSize={11} tickFormatter={formatCompactCurrency} />
                <Tooltip content={<ChartTooltip />} />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Area
                  type="monotone"
                  dataKey="sales"
                  name="Actual Monthly Sales"
                  stroke="#22D3EE"
                  fill="rgba(34,211,238,0.14)"
                  strokeWidth={2}
                />
                <Line
                  type="monotone"
                  dataKey="ma_3"
                  name="3M Rolling Mean"
                  stroke="#8B5CF6"
                  strokeWidth={2}
                  dot={false}
                />
                <Line
                  type="monotone"
                  dataKey="ma_6"
                  name="6M Rolling Mean"
                  stroke="#10B981"
                  strokeWidth={2}
                  strokeDasharray="5 3"
                  dot={false}
                />
              </ComposedChart>
            ) : (
              <AreaChart data={data?.weekly || []}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.12)" />
                <XAxis dataKey="week" stroke="#94A3B8" fontSize={11} minTickGap={35} />
                <YAxis stroke="#94A3B8" fontSize={11} tickFormatter={formatCompactCurrency} />
                <Tooltip content={<ChartTooltip />} />
                <Area
                  type="monotone"
                  dataKey="sales"
                  name="Weekly Sales"
                  stroke="#8B5CF6"
                  fill="rgba(139,92,246,0.22)"
                  strokeWidth={1.8}
                />
              </AreaChart>
            )}
          </ResponsiveContainer>
        </div>
      </GlassCard>

      {/* YoY Matrix & Annual Rollup */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <GlassCard className="p-5 lg:col-span-2">
          <SectionHeader
            title="Year-over-Year Monthly Seasonal Matrix (2014–2017)"
            subtitle="Direct calendar comparison showing recurring Sep & Nov–Dec peaks and Feb trough"
            badge={diag.seasonality_statistically_supported ? 'Seasonality Supported' : 'Limited Sample'}
          />
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={data?.yoy_matrix || []}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.12)" />
                <XAxis dataKey="month_name" stroke="#94A3B8" fontSize={11} />
                <YAxis stroke="#94A3B8" fontSize={11} tickFormatter={formatCompactCurrency} />
                <Tooltip content={<ChartTooltip />} />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Line type="monotone" dataKey="2014" name="2014" stroke="#64748B" strokeWidth={1.8} />
                <Line type="monotone" dataKey="2015" name="2015" stroke="#8B5CF6" strokeWidth={2} />
                <Line type="monotone" dataKey="2016" name="2016" stroke="#22D3EE" strokeWidth={2.2} />
                <Line type="monotone" dataKey="2017" name="2017" stroke="#10B981" strokeWidth={2.6} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </GlassCard>

        <GlassCard className="p-5">
          <SectionHeader title="Annual Performance Summary" subtitle="Revenue vs retained profit by year" />
          <div className="space-y-3">
            {(data?.yearly_summary || []).map((yr) => (
              <div
                key={yr.year}
                className="p-3.5 rounded-xl bg-[#0B1020]/75 border border-slate-800 flex items-center justify-between gap-3"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <Calendar className="h-3.5 w-3.5 text-cyan-400" />
                    <span className="font-semibold text-white text-sm">{yr.year}</span>
                    <span className="text-[11px] text-slate-400">({yr.orders} orders)</span>
                  </div>
                  <div className="text-xs text-slate-400 mt-1">
                    Avg Disc: <span className="text-amber-300">{yr.avg_discount_pct}%</span> · Qty:{' '}
                    <span className="text-slate-200">{yr.quantity.toLocaleString()}</span>
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-sm font-bold text-white tabular-nums">
                    {formatCurrency(yr.sales)}
                  </div>
                  <div
                    className={`text-xs font-medium tabular-nums ${
                      yr.profit >= 0 ? 'text-emerald-400' : 'text-rose-400'
                    }`}
                  >
                    {formatCurrency(yr.profit)} ({formatPercent(yr.profit_margin_pct)})
                  </div>
                </div>
              </div>
            ))}
          </div>
        </GlassCard>
      </div>

      {/* Statistical Diagnostics Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <GlassCard className="p-4">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Linear Trend Slope</span>
            <TrendingUp className="h-4 w-4 text-purple-400" />
          </div>
          <div className="text-xl font-bold text-white mt-2 tabular-nums">
            {trend.slope_per_month !== undefined ? `${formatCurrency(trend.slope_per_month)}/mo` : '—'}
          </div>
          <p className="text-[11px] text-slate-400 mt-1">
            R² = {trend.r_squared ?? '—'} · p = {trend.p_value ?? '—'}
          </p>
        </GlassCard>

        <GlassCard className="p-4">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>ADF Stationarity (Raw / Δ1)</span>
            <Activity className="h-4 w-4 text-cyan-400" />
          </div>
          <div className="text-xl font-bold text-white mt-2">
            {adfRaw.available ? (adfRaw.is_stationary_5pct ? 'Stationary' : 'Non-Stationary') : '—'}
          </div>
          <p className="text-[11px] text-slate-400 mt-1">
            Raw p={adfRaw.p_value ?? '—'} · Δ1 p={adfDiff.p_value ?? '—'}
          </p>
        </GlassCard>

        <GlassCard className="p-4">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Kruskal-Wallis Seasonality</span>
            <CheckCircle2 className="h-4 w-4 text-emerald-400" />
          </div>
          <div className="text-xl font-bold text-white mt-2">
            {kw.available ? (kw.significant_5pct ? 'Significant' : 'Inconclusive') : 'Need ≥24M'}
          </div>
          <p className="text-[11px] text-slate-400 mt-1">
            H = {kw.h_statistic ?? '—'} · p = {kw.p_value ?? '—'}
          </p>
        </GlassCard>

        <GlassCard className="p-4">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Hyndman Seasonal Strength</span>
            <Info className="h-4 w-4 text-amber-400" />
          </div>
          <div className="text-xl font-bold text-white mt-2 tabular-nums">
            {decomp.available ? `${(decomp.seasonal_strength * 100).toFixed(1)}%` : '—'}
          </div>
          <p className="text-[11px] text-slate-400 mt-1">
            Trend Strength: {decomp.available ? `${(decomp.trend_strength * 100).toFixed(1)}%` : '—'}
          </p>
        </GlassCard>
      </div>

      {/* Seasonal Decomposition & ACF Correlogram */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <GlassCard className="p-5">
          <SectionHeader
            title="Additive Seasonal Decomposition (Trend & Seasonal)"
            subtitle="Separates structural growth from recurring 12-month seasonal swing"
          />
          <div className="h-72">
            {decomp.available ? (
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={decomp.series}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.12)" />
                  <XAxis dataKey="year_month" stroke="#94A3B8" fontSize={11} minTickGap={20} />
                  <YAxis stroke="#94A3B8" fontSize={11} tickFormatter={formatCompactCurrency} />
                  <Tooltip content={<ChartTooltip />} />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                  <Line type="monotone" dataKey="trend" name="Trend Component" stroke="#8B5CF6" strokeWidth={2.3} dot={false} />
                  <Line type="monotone" dataKey="seasonal" name="Seasonal Component" stroke="#22D3EE" strokeWidth={1.8} dot={false} />
                  <Bar dataKey="residual" name="Residual Noise" fill="rgba(16,185,129,0.5)" />
                </ComposedChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full flex items-center justify-center text-sm text-slate-400">
                Requires at least 24 monthly points for 12-month seasonal decomposition.
              </div>
            )}
          </div>
        </GlassCard>

        <GlassCard className="p-5">
          <SectionHeader
            title="Autocorrelation (ACF) & Partial Autocorrelation (PACF)"
            subtitle={`Ljung-Box Q(12) p = ${diag.ljung_box_lag12_p_value ?? '—'} · Bars exceeding ±95% CI indicate serial dependence`}
          />
          <div className="h-72">
            {diag.autocorrelation?.length ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={diag.autocorrelation}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.12)" />
                  <XAxis dataKey="lag" stroke="#94A3B8" fontSize={11} />
                  <YAxis stroke="#94A3B8" fontSize={11} domain={[-1, 1]} />
                  <ReferenceLine y={0} stroke="#64748B" />
                  <ReferenceLine
                    y={diag.autocorrelation[0]?.ci_upper || 0.28}
                    stroke="#F59E0B"
                    strokeDasharray="4 4"
                  />
                  <ReferenceLine
                    y={diag.autocorrelation[0]?.ci_lower || -0.28}
                    stroke="#F59E0B"
                    strokeDasharray="4 4"
                  />
                  <Tooltip content={<ChartTooltip />} />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                  <Bar dataKey="acf" name="ACF" fill="#8B5CF6" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="pacf" name="PACF" fill="#22D3EE" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full flex items-center justify-center text-sm text-slate-400">
                Insufficient sample points for ACF/PACF.
              </div>
            )}
          </div>
        </GlassCard>
      </div>

      {/* Honest limitation callout */}
      {diag.limitation_note && (
        <div className="rounded-2xl border border-amber-500/25 bg-amber-500/10 px-5 py-3.5 text-xs text-amber-200 flex items-start gap-3">
          <Info className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" />
          <p>{diag.limitation_note}</p>
        </div>
      )}
    </div>
  );
}
