import React, { useCallback, useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AlertTriangle, Play, RotateCcw, Sliders, Sparkles } from 'lucide-react';
import { api } from '../api/client';
import AnimatedCounter from '../components/ui/AnimatedCounter';
import ChartTooltip from '../components/ui/ChartTooltip';
import { GlassCard, PageLoader, SectionHeader } from '../components/ui/GlassCard';
import { useToast } from '../components/ui/ToastProvider';
import { formatCompactCurrency, formatCurrency, formatPercent } from '../utils/formatters';

export default function WhatIfSimulator() {
  const [params, setParams] = useState({
    expected_sales_growth_pct: 8.0,
    discount_pct: 12.0,
    quantity_adjustment_pct: 5.0,
    horizon: 6,
    model_id: 'auto',
  });
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const { addToast } = useToast();

  const runSimulation = useCallback(
    async (nextParams) => {
      try {
        const res = await api.runSimulator(nextParams);
        setData(res);
      } catch (err) {
        addToast(err.message || 'Simulation failed.', 'error');
      } finally {
        setLoading(false);
      }
    },
    [addToast]
  );

  useEffect(() => {
    const timer = setTimeout(() => {
      runSimulation(params);
    }, 180);
    return () => clearTimeout(timer);
  }, [params, runSimulation]);

  const applyPreset = (preset) => {
    if (preset === 'margin_recovery') {
      setParams((p) => ({
        ...p,
        expected_sales_growth_pct: 4.0,
        discount_pct: 8.0,
        quantity_adjustment_pct: 0.0,
      }));
      addToast('Applied Margin Recovery preset (8% target discount cap).', 'info');
    } else if (preset === 'growth_push') {
      setParams((p) => ({
        ...p,
        expected_sales_growth_pct: 18.0,
        discount_pct: 15.0,
        quantity_adjustment_pct: 12.0,
      }));
      addToast('Applied Growth Push preset.', 'info');
    } else {
      setParams((p) => ({
        ...p,
        expected_sales_growth_pct: 0.0,
        discount_pct: 17.4,
        quantity_adjustment_pct: 0.0,
      }));
      addToast('Reset to historical baseline assumptions.', 'info');
    }
  };

  if (loading && !data) {
    return <PageLoader label="Calibrating empirical discount-margin simulator..." />;
  }

  const impact = data?.impact_summary || {};
  const calib = data?.historical_calibration || {};

  return (
    <div className="space-y-6">
      {/* Prominent Non-Causality Disclaimer */}
      <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 px-5 py-4 text-xs text-amber-100 flex items-start gap-3">
        <AlertTriangle className="h-5 w-5 text-amber-400 shrink-0 mt-0.5" />
        <div>
          <span className="font-semibold text-amber-300">Hypothetical Scenario Disclaimer: </span>
          {data?.disclaimer ||
            'Scenario outputs are model-based estimates driven by your input assumptions and historical linear discount-to-margin correlation—not causal guarantees.'}
        </div>
      </div>

      {/* Controls + Calibration Summary */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <GlassCard className="p-5 lg:col-span-2 space-y-5">
          <SectionHeader
            title="Interactive Scenario Levers"
            subtitle="Adjust commercial growth, discounting, volume, and forecast horizon"
            action={
              <div className="flex flex-wrap gap-2">
                <button
                  onClick={() => applyPreset('margin_recovery')}
                  className="px-3 py-1.5 rounded-xl text-xs font-medium bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 hover:bg-emerald-500/25 transition-colors"
                >
                  Margin Recovery (8% Disc)
                </button>
                <button
                  onClick={() => applyPreset('growth_push')}
                  className="px-3 py-1.5 rounded-xl text-xs font-medium bg-purple-500/15 text-purple-300 border border-purple-500/30 hover:bg-purple-500/25 transition-colors"
                >
                  Volume Growth (+18%)
                </button>
                <button
                  onClick={() => applyPreset('baseline')}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-medium bg-slate-800 text-slate-300 border border-slate-700 hover:text-white"
                >
                  <RotateCcw className="h-3 w-3" />
                  Baseline
                </button>
              </div>
            }
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
            <div>
              <div className="flex justify-between text-xs mb-2">
                <span className="text-slate-300 font-medium">Expected Sales Growth</span>
                <span className="font-bold text-cyan-300 tabular-nums">
                  {params.expected_sales_growth_pct >= 0 ? '+' : ''}
                  {params.expected_sales_growth_pct}%
                </span>
              </div>
              <input
                type="range"
                min={-30}
                max={60}
                step={1}
                value={params.expected_sales_growth_pct}
                onChange={(e) =>
                  setParams((p) => ({ ...p, expected_sales_growth_pct: Number(e.target.value) }))
                }
                className="w-full salesiq-slider"
              />
              <div className="flex justify-between text-[10px] text-slate-500 mt-1">
                <span>-30%</span>
                <span>0%</span>
                <span>+60%</span>
              </div>
            </div>

            <div>
              <div className="flex justify-between text-xs mb-2">
                <span className="text-slate-300 font-medium">Average Discount Percentage</span>
                <span className="font-bold text-amber-300 tabular-nums">
                  {params.discount_pct.toFixed(1)}%
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={50}
                step={0.5}
                value={params.discount_pct}
                onChange={(e) => setParams((p) => ({ ...p, discount_pct: Number(e.target.value) }))}
                className="w-full salesiq-slider"
              />
              <div className="flex justify-between text-[10px] text-slate-500 mt-1">
                <span>0% (No Disc)</span>
                <span>Hist: {calib.historical_avg_discount_pct || 17.4}%</span>
                <span>50%</span>
              </div>
            </div>

            <div>
              <div className="flex justify-between text-xs mb-2">
                <span className="text-slate-300 font-medium">Quantity Adjustment</span>
                <span className="font-bold text-purple-300 tabular-nums">
                  {params.quantity_adjustment_pct >= 0 ? '+' : ''}
                  {params.quantity_adjustment_pct}%
                </span>
              </div>
              <input
                type="range"
                min={-30}
                max={60}
                step={1}
                value={params.quantity_adjustment_pct}
                onChange={(e) =>
                  setParams((p) => ({ ...p, quantity_adjustment_pct: Number(e.target.value) }))
                }
                className="w-full salesiq-slider"
              />
              <div className="flex justify-between text-[10px] text-slate-500 mt-1">
                <span>-30%</span>
                <span>0%</span>
                <span>+60%</span>
              </div>
            </div>

            <div className="flex flex-col justify-between">
              <div className="flex justify-between text-xs mb-2">
                <span className="text-slate-300 font-medium">Forecast Duration & Baseline</span>
              </div>
              <div className="flex items-center gap-2.5">
                <div className="inline-flex rounded-xl bg-[#0B1020] p-1 border border-slate-700/80">
                  {[3, 6, 12].map((h) => (
                    <button
                      key={h}
                      onClick={() => setParams((p) => ({ ...p, horizon: h }))}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
                        params.horizon === h
                          ? 'bg-gradient-to-r from-purple-600 to-cyan-500 text-white'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      {h}M
                    </button>
                  ))}
                </div>
                <select
                  value={params.model_id}
                  onChange={(e) => setParams((p) => ({ ...p, model_id: e.target.value }))}
                  className="bg-[#0B1020] border border-slate-700/80 rounded-xl px-3 py-2 text-xs text-white flex-1"
                >
                  <option value="auto">Auto Best Model</option>
                  <option value="random_forest">Random Forest</option>
                  <option value="xgboost">XGBoost</option>
                  <option value="holt_winters">Holt-Winters</option>
                  <option value="sarima">SARIMA</option>
                </select>
              </div>
            </div>
          </div>
        </GlassCard>

        {/* Empirical Calibration Card */}
        <GlassCard className="p-5 space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-white">
            <Sliders className="h-4 w-4 text-cyan-400" />
            <span>Empirical Elasticity Calibration</span>
          </div>
          <p className="text-xs text-slate-400">
            Estimated via OLS regression across all 2,121 Furniture transactions:
          </p>
          <div className="space-y-2 text-xs pt-1">
            <div className="flex justify-between py-1.5 border-b border-slate-800">
              <span className="text-slate-400">Historical Avg Discount</span>
              <span className="font-semibold text-white">{calib.historical_avg_discount_pct}%</span>
            </div>
            <div className="flex justify-between py-1.5 border-b border-slate-800">
              <span className="text-slate-400">Baseline Margin</span>
              <span className="font-semibold text-white">
                {calib.historical_aggregate_margin_pct}%
              </span>
            </div>
            <div className="flex justify-between py-1.5 border-b border-slate-800">
              <span className="text-slate-400">Margin Slope / +1pp Disc</span>
              <span className="font-semibold text-rose-300">
                {calib.empirical_margin_slope_per_1pp_discount} pp
              </span>
            </div>
            <div className="flex justify-between py-1.5 border-b border-slate-800">
              <span className="text-slate-400">Simulated Margin</span>
              <span
                className={`font-bold ${
                  (calib.simulated_margin_pct || 0) >= 0 ? 'text-emerald-400' : 'text-rose-400'
                }`}
              >
                {calib.simulated_margin_pct}%
              </span>
            </div>
            <div className="flex justify-between py-1.5">
              <span className="text-slate-400">Revenue Multiplier</span>
              <span className="font-semibold text-cyan-300">
                {calib.combined_revenue_multiplier}x
              </span>
            </div>
          </div>
        </GlassCard>
      </div>

      {/* Impact KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <GlassCard hover className="p-5">
          <p className="text-[11px] uppercase tracking-wider text-slate-400">Baseline Revenue</p>
          <div className="mt-2 text-2xl font-bold text-slate-200">
            <AnimatedCounter value={impact.baseline_total_revenue || 0} prefix="$" />
          </div>
          <p className="text-xs text-slate-400 mt-1">{data?.inputs?.model_name}</p>
        </GlassCard>

        <GlassCard hover className="p-5">
          <p className="text-[11px] uppercase tracking-wider text-slate-400">Simulated Revenue</p>
          <div className="mt-2 text-2xl font-bold text-cyan-300">
            <AnimatedCounter value={impact.simulated_total_revenue || 0} prefix="$" />
          </div>
          <p
            className={`text-xs font-medium mt-1 ${
              (impact.revenue_impact_amount || 0) >= 0 ? 'text-emerald-400' : 'text-rose-400'
            }`}
          >
            {(impact.revenue_impact_amount || 0) >= 0 ? '+' : ''}
            {formatCurrency(impact.revenue_impact_amount)} ({impact.revenue_impact_pct >= 0 ? '+' : ''}
            {formatPercent(impact.revenue_impact_pct)})
          </p>
        </GlassCard>

        <GlassCard hover className="p-5">
          <p className="text-[11px] uppercase tracking-wider text-slate-400">Baseline Profit</p>
          <div className="mt-2 text-2xl font-bold text-slate-200">
            <AnimatedCounter value={impact.baseline_total_profit || 0} prefix="$" />
          </div>
          <p className="text-xs text-slate-400 mt-1">At {calib.historical_aggregate_margin_pct}% margin</p>
        </GlassCard>

        <GlassCard hover className="p-5">
          <p className="text-[11px] uppercase tracking-wider text-slate-400">Simulated Profit Impact</p>
          <div
            className={`mt-2 text-2xl font-bold ${
              (impact.simulated_total_profit || 0) >= 0 ? 'text-emerald-400' : 'text-rose-400'
            }`}
          >
            <AnimatedCounter value={impact.simulated_total_profit || 0} prefix="$" />
          </div>
          <p
            className={`text-xs font-medium mt-1 ${
              (impact.profit_impact_amount || 0) >= 0 ? 'text-emerald-400' : 'text-rose-400'
            }`}
          >
            Delta: {(impact.profit_impact_amount || 0) >= 0 ? '+' : ''}
            {formatCurrency(impact.profit_impact_amount)} ({impact.profit_impact_pct >= 0 ? '+' : ''}
            {formatPercent(impact.profit_impact_pct)})
          </p>
        </GlassCard>
      </div>

      {/* Comparison Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <GlassCard className="p-5">
          <SectionHeader
            title="Baseline vs Simulated Monthly Revenue"
            subtitle={`Comparison over ${params.horizon}-month horizon`}
          />
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data?.monthly_comparison || []}>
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
            title="Baseline vs Simulated Monthly Profit"
            subtitle="Shows sensitivity of bottom-line profit to discounting policy"
          />
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={data?.monthly_comparison || []}>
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
                />
                <Line
                  type="monotone"
                  dataKey="simulated_profit"
                  name="Simulated Profit"
                  stroke="#10B981"
                  strokeWidth={2.8}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </GlassCard>
      </div>
    </div>
  );
}
