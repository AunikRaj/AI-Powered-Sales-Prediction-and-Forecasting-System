import React, { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertCircle,
  AlertTriangle,
  Award,
  CheckCircle2,
  ChevronDown,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import { api } from '../api/client';
import ChartTooltip from '../components/ui/ChartTooltip';
import { GlassCard, PageLoader, SectionHeader } from '../components/ui/GlassCard';
import { useToast } from '../components/ui/ToastProvider';
import { formatCompactCurrency, formatCurrency, formatPercent } from '../utils/formatters';

const SEVERITY_CONFIG = {
  positive_opportunity: {
    label: 'Positive Trend',
    badgeClass: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
    borderClass: 'border-emerald-500/25',
    icon: CheckCircle2,
    iconColor: 'text-emerald-400',
  },
  growth_opportunity: {
    label: 'Growth Idea',
    badgeClass: 'bg-cyan-500/15 text-cyan-300 border-cyan-500/30',
    borderClass: 'border-cyan-500/25',
    icon: TrendingUp,
    iconColor: 'text-cyan-400',
  },
  warning: {
    label: 'Watch Out',
    badgeClass: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
    borderClass: 'border-amber-500/25',
    icon: AlertTriangle,
    iconColor: 'text-amber-400',
  },
  business_risk: {
    label: 'Profit Risk',
    badgeClass: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
    borderClass: 'border-rose-500/25',
    icon: ShieldAlert,
    iconColor: 'text-rose-400',
  },
};

export default function SimpleInsightsModels() {
  const [insightsData, setInsightsData] = useState(null);
  const [modelsData, setModelsData] = useState(null);
  const [filter, setFilter] = useState('all');
  const [showTechnical, setShowTechnical] = useState(false);
  const [featureSource, setFeatureSource] = useState('xgboost_shap');
  const [loading, setLoading] = useState(true);
  const { addToast } = useToast();

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [insRes, modRes] = await Promise.all([api.getInsights(), api.getModelPerformance()]);
      setInsightsData(insRes);
      setModelsData(modRes);
    } catch (err) {
      addToast(err.message || 'Failed to load insights and models.', 'error');
    } finally {
      setLoading(false);
    }
  }, [addToast]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  if (loading && !insightsData) {
    return <PageLoader label="Analyzing store insights and model accuracy..." />;
  }

  const insights = insightsData?.insights || [];
  const counts = insightsData?.severity_counts || {};
  const filteredInsights =
    filter === 'all' ? insights : insights.filter((i) => i.severity === filter);

  const best = modelsData?.best_model || {};
  const split = modelsData?.split || {};
  const leaderboard = modelsData?.leaderboard || [];
  const bestResidualObj = modelsData?.residuals?.[best.model_id] || {};
  const featureData =
    featureSource === 'xgboost_shap'
      ? (modelsData?.xgboost_shap_summary || []).slice(0, 8).map((s) => ({
          feature: s.feature,
          value: s.mean_abs_shap,
          label: 'Impact ($)',
        }))
      : (modelsData?.feature_importance?.random_forest || []).slice(0, 8).map((f) => ({
          feature: f.feature,
          value: f.importance_pct,
          label: 'Importance (%)',
        }));

  return (
    <div className="space-y-6">
      {/* AI Insights Header & Filter Pills */}
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35 }}
      >
        <GlassCard className="p-5 border border-purple-500/25">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="flex items-start gap-3.5">
              <div className="h-11 w-11 rounded-2xl bg-gradient-to-br from-purple-600/35 to-cyan-500/25 border border-purple-500/30 flex items-center justify-center shrink-0">
                <Sparkles className="h-5 w-5 text-cyan-300" />
              </div>
              <div>
                <h2 className="text-lg font-bold text-white">Key Business Insights</h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Plain-English findings discovered automatically from historical Furniture sales and discounts.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              {[
                { id: 'all', label: `All (${insights.length})` },
                { id: 'positive_opportunity', label: `Positive (${counts.positive_opportunity || 0})` },
                { id: 'growth_opportunity', label: `Growth (${counts.growth_opportunity || 0})` },
                { id: 'warning', label: `Watch Out (${counts.warning || 0})` },
                { id: 'business_risk', label: `Risks (${counts.business_risk || 0})` },
              ].map((pill) => (
                <button
                  key={pill.id}
                  onClick={() => setFilter(pill.id)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-medium border transition-all ${
                    filter === pill.id
                      ? 'bg-gradient-to-r from-purple-600/70 to-indigo-600/70 text-white border-purple-400/50 shadow-glowPurple'
                      : 'bg-[#0B1020] text-slate-400 border-slate-800 hover:text-white'
                  }`}
                >
                  {pill.label}
                </button>
              ))}
            </div>
          </div>
        </GlassCard>
      </motion.div>

      {/* Plain-English Insights Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {filteredInsights.map((item, idx) => {
          const cfg = SEVERITY_CONFIG[item.severity] || SEVERITY_CONFIG.warning;
          const Icon = cfg.icon;
          return (
            <motion.div
              key={item.id}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.3, delay: Math.min(idx * 0.05, 0.25) }}
            >
              <GlassCard
                hover
                className={`p-5 border ${cfg.borderClass} flex flex-col justify-between gap-4 h-full`}
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span
                      className={`inline-flex items-center gap-1.5 text-[11px] font-semibold px-2.5 py-1 rounded-full border ${cfg.badgeClass}`}
                    >
                      <Icon className={`h-3.5 w-3.5 ${cfg.iconColor}`} />
                      {cfg.label}
                    </span>
                    <span className="text-[11px] font-medium px-2.5 py-1 rounded-full bg-slate-800/90 text-slate-200 border border-slate-700">
                      {item.metric_highlight}
                    </span>
                  </div>

                  <div>
                    <h3 className="text-base font-semibold text-white leading-snug">{item.title}</h3>
                    <p className="text-xs text-slate-300 mt-1.5 leading-relaxed">{item.summary}</p>
                  </div>
                </div>

                <div className="p-3.5 rounded-xl bg-[#0B1020]/75 border border-slate-800/90">
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold text-cyan-300 mb-1">
                    <Sparkles className="h-3.5 w-3.5" />
                    <span>What to Do Next</span>
                  </div>
                  <p className="text-xs text-slate-200 leading-relaxed">{item.recommendation}</p>
                </div>
              </GlassCard>
            </motion.div>
          );
        })}
      </div>

      {/* Simplified Model Accuracy Ranking Table */}
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35, delay: 0.12 }}
      >
        <GlassCard className="p-5 sm:p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3.5">
              <div className="h-11 w-11 rounded-2xl bg-gradient-to-br from-purple-600 to-cyan-500 flex items-center justify-center shadow-glowPurple shrink-0">
                <Award className="h-5 w-5 text-white" />
              </div>
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-xs font-semibold uppercase tracking-wider text-cyan-300">
                    Top Performing Model
                  </span>
                  <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                    Best Accuracy
                  </span>
                </div>
                <h3 className="text-lg font-bold text-white mt-0.5">{best.model_name}</h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Tested fairly on the final {split.test_months || 12} months without seeing future numbers.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs shrink-0">
              <div className="px-3.5 py-2 rounded-xl bg-[#0B1020]/75 border border-slate-800">
                <div className="text-slate-400">Avg Error (MAE)</div>
                <div className="text-base font-bold text-white tabular-nums mt-0.5">
                  {formatCurrency(best.mae, 0)}
                </div>
              </div>
              <div className="px-3.5 py-2 rounded-xl bg-[#0B1020]/75 border border-slate-800">
                <div className="text-slate-400">Error % (MAPE)</div>
                <div className="text-base font-bold text-cyan-300 tabular-nums mt-0.5">
                  {best.mape !== null && best.mape !== undefined ? formatPercent(best.mape, 1) : '—'}
                </div>
              </div>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead>
                <tr className="border-b border-slate-800 text-slate-400 uppercase tracking-wider">
                  <th className="py-2.5 pr-3">Rank</th>
                  <th className="py-2.5 pr-4">Forecasting Model</th>
                  <th className="py-2.5 pr-4 text-right">Average Error (MAE)</th>
                  <th className="py-2.5 pr-4 text-right">Error % (MAPE)</th>
                  <th className="py-2.5 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {leaderboard.map((row) => (
                  <tr
                    key={row.model_id}
                    className={row.is_best ? 'bg-purple-500/10' : 'hover:bg-slate-800/35'}
                  >
                    <td className="py-3 pr-3 font-bold text-slate-300">#{row.rank || '-'}</td>
                    <td className="py-3 pr-4">
                      <div className="font-semibold text-white">{row.model_name}</div>
                      <div className="text-[11px] text-slate-400">{row.family}</div>
                    </td>
                    <td className="py-3 pr-4 text-right text-slate-200 font-medium tabular-nums">
                      {formatCurrency(row.mae, 2)}
                    </td>
                    <td className="py-3 pr-4 text-right text-cyan-300 font-medium tabular-nums">
                      {row.mape !== null && row.mape !== undefined ? formatPercent(row.mape, 2) : '—'}
                    </td>
                    <td className="py-3 text-right">
                      {row.is_best ? (
                        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                          Best
                        </span>
                      ) : (
                        <span className="text-slate-400">Tested</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Expandable Technical Validation Details */}
          <div className="pt-2 border-t border-slate-800/80">
            <button
              onClick={() => setShowTechnical((s) => !s)}
              className="w-full flex items-center justify-between px-4 py-3 rounded-xl bg-[#0B1020]/75 hover:bg-slate-900 border border-slate-800 text-xs font-semibold text-slate-200 transition-colors"
            >
              <span>Show Technical Validation Details (RMSE, R², Residuals & TreeSHAP)</span>
              <ChevronDown
                className={`h-4 w-4 text-cyan-400 transition-transform duration-200 ${
                  showTechnical ? 'rotate-180' : ''
                }`}
              />
            </button>

            <AnimatePresence>
              {showTechnical && (
                <motion.div
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                  transition={{ duration: 0.25 }}
                  className="overflow-hidden"
                >
                  <div className="pt-5 space-y-5">
                    {/* Extended Metrics */}
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs text-left">
                        <thead>
                          <tr className="border-b border-slate-800 text-slate-400 uppercase tracking-wider">
                            <th className="py-2 pr-4">Model</th>
                            <th className="py-2 pr-4 text-right">RMSE</th>
                            <th className="py-2 pr-4 text-right">MAE</th>
                            <th className="py-2 pr-4 text-right">MAPE</th>
                            <th className="py-2 text-right">R²</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-800/70">
                          {leaderboard.map((row) => (
                            <tr key={`tech-${row.model_id}`}>
                              <td className="py-2.5 pr-4 font-medium text-white">{row.model_name}</td>
                              <td className="py-2.5 pr-4 text-right text-cyan-300 tabular-nums">
                                {formatCurrency(row.rmse, 2)}
                              </td>
                              <td className="py-2.5 pr-4 text-right text-slate-300 tabular-nums">
                                {formatCurrency(row.mae, 2)}
                              </td>
                              <td className="py-2.5 pr-4 text-right text-slate-300 tabular-nums">
                                {row.mape !== null ? formatPercent(row.mape, 2) : '—'}
                              </td>
                              <td className="py-2.5 text-right font-semibold text-emerald-400 tabular-nums">
                                {row.r2 ?? '—'}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                      <div className="p-4 rounded-2xl bg-[#0B1020]/70 border border-slate-800">
                        <SectionHeader
                          title={`Residual Errors (${best.model_name})`}
                          subtitle={`Test split: ${split.train_period} train / ${split.test_period} holdout`}
                        />
                        <div className="h-64">
                          <ResponsiveContainer width="100%" height="100%">
                            <BarChart data={bestResidualObj.points || []}>
                              <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.12)" />
                              <XAxis dataKey="year_month" stroke="#94A3B8" fontSize={10} />
                              <YAxis stroke="#94A3B8" fontSize={10} tickFormatter={formatCompactCurrency} />
                              <ReferenceLine y={0} stroke="#64748B" />
                              <Tooltip content={<ChartTooltip />} />
                              <Bar dataKey="residual" name="Residual Error" radius={[4, 4, 0, 0]}>
                                {(bestResidualObj.points || []).map((pt, idx) => (
                                  <Cell key={idx} fill={pt.residual >= 0 ? '#22D3EE' : '#F43F5E'} />
                                ))}
                              </Bar>
                            </BarChart>
                          </ResponsiveContainer>
                        </div>
                      </div>

                      <div className="p-4 rounded-2xl bg-[#0B1020]/70 border border-slate-800">
                        <SectionHeader
                          title="What Drives Tree Forecasts"
                          subtitle="Top historical sales & seasonal features"
                          action={
                            <select
                              value={featureSource}
                              onChange={(e) => setFeatureSource(e.target.value)}
                              className="bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1 text-xs text-white"
                            >
                              <option value="xgboost_shap">XGBoost TreeSHAP</option>
                              <option value="random_forest">Random Forest</option>
                            </select>
                          }
                        />
                        <div className="h-64">
                          <ResponsiveContainer width="100%" height="100%">
                            <BarChart data={featureData} layout="vertical" margin={{ left: 6, right: 16 }}>
                              <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.12)" />
                              <XAxis type="number" stroke="#94A3B8" fontSize={10} />
                              <YAxis type="category" dataKey="feature" width={110} stroke="#CBD5E1" fontSize={10} />
                              <Tooltip content={<ChartTooltip />} />
                              <Bar
                                dataKey="value"
                                name={featureData[0]?.label || 'Impact'}
                                fill="#8B5CF6"
                                radius={[0, 6, 6, 0]}
                              />
                            </BarChart>
                          </ResponsiveContainer>
                        </div>
                      </div>
                    </div>

                    {/* Scientific Limitations */}
                    <div className="space-y-2">
                      {(modelsData?.limitations || []).map((lim, idx) => (
                        <div
                          key={idx}
                          className="p-3 rounded-xl bg-[#0B1020]/75 border border-slate-800 flex items-start gap-2.5 text-xs text-slate-300"
                        >
                          <AlertCircle className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" />
                          <span>{lim}</span>
                        </div>
                      ))}
                      <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/25 flex items-start gap-2.5 text-xs text-emerald-200">
                        <ShieldCheck className="h-4 w-4 text-emerald-400 shrink-0 mt-0.5" />
                        <span>
                          Zero-leakage chronological split enforced: lag & rolling features strictly use past
                          sales before the validation window.
                        </span>
                      </div>
                    </div>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </GlassCard>
      </motion.div>
    </div>
  );
}
