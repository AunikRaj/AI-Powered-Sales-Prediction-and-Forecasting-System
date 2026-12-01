import React, { useCallback, useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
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
  AlertCircle,
  Award,
  BrainCircuit,
  Download,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import { api, downloadFileFromUrl } from '../api/client';
import ChartTooltip from '../components/ui/ChartTooltip';
import { GlassCard, Modal, PageLoader, SectionHeader } from '../components/ui/GlassCard';
import { useToast } from '../components/ui/ToastProvider';
import { formatCompactCurrency, formatCurrency, formatPercent } from '../utils/formatters';

const LINE_COLORS = {
  sarima: '#EC4899',
  holt_winters: '#38BDF8',
  random_forest: '#10B981',
  xgboost: '#F59E0B',
  seasonal_naive: '#94A3B8',
};

export default function ModelIntelligence({ onModelsRetrained }) {
  const [data, setData] = useState(null);
  const [testMonths, setTestMonths] = useState(12);
  const [selectedResidualModel, setSelectedResidualModel] = useState(null);
  const [featureSource, setFeatureSource] = useState('xgboost_shap');
  const [inspectedModel, setInspectedModel] = useState(null);
  const [loading, setLoading] = useState(true);
  const [retraining, setRetraining] = useState(false);
  const { addToast } = useToast();

  const loadPerformance = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.getModelPerformance();
      setData(res);
      setTestMonths(res.split?.test_months || 12);
      setSelectedResidualModel(res.best_model?.model_id || 'random_forest');
    } catch (err) {
      addToast(err.message || 'Failed to load model intelligence.', 'error');
    } finally {
      setLoading(false);
    }
  }, [addToast]);

  useEffect(() => {
    loadPerformance();
  }, [loadPerformance]);

  const handleRetrain = async (tm = testMonths) => {
    setRetraining(true);
    try {
      const res = await api.trainModels({ test_months: tm });
      setData(res);
      setSelectedResidualModel(res.best_model?.model_id);
      if (onModelsRetrained) onModelsRetrained(res);
      addToast(
        `Retrained 6 models on ${res.split.train_months}/${res.split.test_months} split. Best: ${res.best_model.model_name}`,
        'success'
      );
    } catch (err) {
      addToast(err.message || 'Model retraining failed.', 'error');
    } finally {
      setRetraining(false);
    }
  };

  const handleExportCsv = async () => {
    try {
      await downloadFileFromUrl(api.getExportModelsUrl(), 'salesiq_model_comparison.csv');
      addToast('Exported model comparison leaderboard CSV.', 'success');
    } catch (err) {
      addToast(err.message || 'Failed to export model comparison.', 'error');
    }
  };

  if (loading && !data) {
    return <PageLoader label="Loading model leaderboard, residuals, and TreeSHAP attributions..." />;
  }

  const best = data?.best_model || {};
  const split = data?.split || {};
  const leaderboard = data?.leaderboard || [];
  const residualsObj = data?.residuals_by_model?.[selectedResidualModel] || {};
  const resSummary = residualsObj.summary || {};

  const featureData =
    featureSource === 'xgboost_shap'
      ? (data?.xgboost_shap_summary || []).slice(0, 12).map((s) => ({
          feature: s.feature,
          value: s.mean_abs_shap,
          label: 'Mean |TreeSHAP| ($)',
        }))
      : (data?.feature_importance?.[featureSource] || []).slice(0, 12).map((f) => ({
          feature: f.feature,
          value: f.importance_pct,
          label: 'Importance (%)',
        }));

  return (
    <div className="space-y-6">
      {/* Best Model Hero & Chronological Split Controls */}
      <GlassCard className="p-5 border border-purple-500/30">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start gap-4">
            <div className="h-12 w-12 rounded-2xl bg-gradient-to-br from-purple-600 to-cyan-500 flex items-center justify-center shadow-glowPurple shrink-0">
              <Award className="h-6 w-6 text-white" />
            </div>
            <div>
              <div className="flex items-center gap-2.5 flex-wrap">
                <span className="text-xs font-semibold uppercase tracking-wider text-cyan-300">
                  Automatically Selected Best Model
                </span>
                <span className="text-[11px] px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/25">
                  {best.rmse_improvement_vs_seasonal_naive_pct !== null &&
                  best.rmse_improvement_vs_seasonal_naive_pct !== undefined
                    ? `${best.rmse_improvement_vs_seasonal_naive_pct >= 0 ? '+' : ''}${best.rmse_improvement_vs_seasonal_naive_pct}% vs Seasonal Naive`
                    : 'Zero-Leakage Chronological Split'}
                </span>
              </div>
              <h2 className="text-xl font-bold text-white mt-1">{best.model_name}</h2>
              <p className="text-xs text-slate-300 mt-1">
                Train: <strong>{split.train_period}</strong> ({split.train_months}M) · Validation Holdout:{' '}
                <strong>{split.test_period}</strong> ({split.test_months}M) · RMSE{' '}
                <strong className="text-cyan-300">{formatCurrency(best.rmse)}</strong> · MAE{' '}
                <strong>{formatCurrency(best.mae)}</strong> · R² <strong>{best.r2}</strong>
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="inline-flex items-center gap-2 bg-[#0B1020] px-3 py-1.5 rounded-xl border border-slate-700/80">
              <span className="text-[11px] text-slate-400">Holdout:</span>
              {[6, 9, 12].map((m) => (
                <button
                  key={m}
                  onClick={() => {
                    setTestMonths(m);
                    handleRetrain(m);
                  }}
                  disabled={retraining}
                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors ${
                    testMonths === m
                      ? 'bg-purple-600 text-white'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {m}M
                </button>
              ))}
            </div>

            <button
              onClick={() => handleRetrain(testMonths)}
              disabled={retraining}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-gradient-to-r from-purple-600 to-cyan-500 text-white shadow-glowPurple disabled:opacity-60"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${retraining ? 'animate-spin' : ''}`} />
              {retraining ? 'Training…' : 'Retrain All'}
            </button>

            <button
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-100 border border-slate-700"
            >
              <Download className="h-3.5 w-3.5 text-cyan-400" />
              Export CSV
            </button>
          </div>
        </div>
      </GlassCard>

      {/* Model Comparison Table */}
      <GlassCard className="p-5">
        <SectionHeader
          title="Model Validation Leaderboard"
          subtitle="Click any model row to inspect hyperparameters and interval methodology"
          badge={`${leaderboard.length} Approaches`}
        />
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead>
              <tr className="border-b border-slate-800 text-slate-400 uppercase tracking-wider">
                <th className="py-2.5 pr-3">Rank</th>
                <th className="py-2.5 pr-4">Model</th>
                <th className="py-2.5 pr-4">Family</th>
                <th className="py-2.5 pr-4 text-right">MAE</th>
                <th className="py-2.5 pr-4 text-right">RMSE</th>
                <th className="py-2.5 pr-4 text-right">MAPE</th>
                <th className="py-2.5 pr-4 text-right">sMAPE</th>
                <th className="py-2.5 text-right">R²</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {leaderboard.map((row) => (
                <tr
                  key={row.model_id}
                  onClick={() => setInspectedModel(row)}
                  className={`cursor-pointer transition-colors ${
                    row.is_best
                      ? 'bg-purple-500/10 hover:bg-purple-500/20'
                      : 'hover:bg-slate-800/40'
                  }`}
                >
                  <td className="py-3 pr-3 font-bold text-slate-300">#{row.rank || '-'}</td>
                  <td className="py-3 pr-4">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-white">{row.model_name}</span>
                      {row.is_best && (
                        <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                          BEST
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="py-3 pr-4 text-slate-400">{row.family}</td>
                  <td className="py-3 pr-4 text-right text-slate-200 tabular-nums">
                    {formatCurrency(row.mae, 2)}
                  </td>
                  <td className="py-3 pr-4 text-right font-semibold text-cyan-300 tabular-nums">
                    {formatCurrency(row.rmse, 2)}
                  </td>
                  <td className="py-3 pr-4 text-right text-slate-200 tabular-nums">
                    {row.mape !== null ? formatPercent(row.mape, 2) : '—'}
                  </td>
                  <td className="py-3 pr-4 text-right text-slate-300 tabular-nums">
                    {row.smape !== null ? formatPercent(row.smape, 2) : '—'}
                  </td>
                  <td
                    className={`py-3 text-right font-semibold tabular-nums ${
                      (row.r2 ?? -1) >= 0.7 ? 'text-emerald-400' : (row.r2 ?? 0) < 0 ? 'text-rose-400' : 'text-amber-300'
                    }`}
                  >
                    {row.r2 ?? '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </GlassCard>

      {/* Actual vs Predicted Comparison + Residual Analysis */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <GlassCard className="p-5">
          <SectionHeader
            title="Validation Holdout: Actual vs Model Predictions"
            subtitle={`Out-of-sample multi-step predictions across ${split.test_period}`}
          />
          <div className="h-80">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={data?.validation_comparison || []}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.12)" />
                <XAxis dataKey="year_month" stroke="#94A3B8" fontSize={11} />
                <YAxis stroke="#94A3B8" fontSize={11} tickFormatter={formatCompactCurrency} />
                <Tooltip content={<ChartTooltip />} />
                <Legend wrapperStyle={{ fontSize: '11px' }} />
                <Line
                  type="monotone"
                  dataKey="actual"
                  name="Actual Sales"
                  stroke="#F8FAFC"
                  strokeWidth={3}
                  dot={{ r: 3.5 }}
                />
                {Object.entries(LINE_COLORS).map(([mid, color]) => (
                  <Line
                    key={mid}
                    type="monotone"
                    dataKey={mid}
                    name={leaderboard.find((m) => m.model_id === mid)?.model_name || mid}
                    stroke={color}
                    strokeWidth={mid === best.model_id ? 2.5 : 1.7}
                    strokeDasharray={mid === best.model_id ? undefined : '4 3'}
                    dot={false}
                  />
                ))}
              </LineChart>
            </ResponsiveContainer>
          </div>
        </GlassCard>

        <GlassCard className="p-5">
          <SectionHeader
            title="Residual Diagnostics (Actual − Predicted)"
            subtitle={`Mean Bias: ${formatCurrency(resSummary.mean_bias)} · Std: ${formatCurrency(resSummary.std_residual)} · Durbin-Watson: ${resSummary.durbin_watson ?? '—'}`}
            action={
              <select
                value={selectedResidualModel || ''}
                onChange={(e) => setSelectedResidualModel(e.target.value)}
                className="bg-[#0B1020] border border-slate-700/80 rounded-xl px-3 py-1.5 text-xs text-white"
              >
                {leaderboard
                  .filter((m) => m.status === 'evaluated')
                  .map((m) => (
                    <option key={m.model_id} value={m.model_id}>
                      {m.model_name}
                    </option>
                  ))}
              </select>
            }
          />
          <div className="h-80">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={residualsObj.points || []}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.12)" />
                <XAxis dataKey="year_month" stroke="#94A3B8" fontSize={11} />
                <YAxis stroke="#94A3B8" fontSize={11} tickFormatter={formatCompactCurrency} />
                <ReferenceLine y={0} stroke="#64748B" />
                <Tooltip content={<ChartTooltip />} />
                <Bar dataKey="residual" name="Residual Error" radius={[4, 4, 0, 0]}>
                  {(residualsObj.points || []).map((pt, i) => (
                    <Cell key={i} fill={pt.residual >= 0 ? '#22D3EE' : '#F43F5E'} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </GlassCard>
      </div>

      {/* Feature Importance + TreeSHAP & Scientific Limitations */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <GlassCard className="p-5">
          <SectionHeader
            title="Feature Importance & Native TreeSHAP Attribution"
            subtitle="Identifies which lag, rolling, and calendar signals drive tree predictions"
            action={
              <select
                value={featureSource}
                onChange={(e) => setFeatureSource(e.target.value)}
                className="bg-[#0B1020] border border-slate-700/80 rounded-xl px-3 py-1.5 text-xs text-white"
              >
                <option value="xgboost_shap">XGBoost Native TreeSHAP ($)</option>
                <option value="random_forest">Random Forest Importance (%)</option>
                <option value="xgboost">XGBoost Gain Importance (%)</option>
              </select>
            }
          />
          <div className="h-80">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={featureData} layout="vertical" margin={{ left: 10, right: 20 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.12)" />
                <XAxis type="number" stroke="#94A3B8" fontSize={11} />
                <YAxis type="category" dataKey="feature" width={120} stroke="#CBD5E1" fontSize={11} />
                <Tooltip content={<ChartTooltip />} />
                <Bar
                  dataKey="value"
                  name={featureData[0]?.label || 'Importance'}
                  fill={featureSource === 'xgboost_shap' ? '#8B5CF6' : '#22D3EE'}
                  radius={[0, 6, 6, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </GlassCard>

        <GlassCard className="p-5 space-y-4">
          <SectionHeader
            title="Model Limitations & Scientific Guardrails"
            subtitle="Transparent assessment of statistical constraints and validation rigor"
            badge="Zero Data Leakage"
          />
          <div className="space-y-2.5">
            {(data?.limitations || []).map((lim, idx) => (
              <div
                key={idx}
                className="p-3.5 rounded-xl bg-[#0B1020]/75 border border-slate-800 flex items-start gap-3 text-xs text-slate-300"
              >
                <AlertCircle className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" />
                <p className="leading-relaxed">{lim}</p>
              </div>
            ))}
          </div>
          <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/25 flex items-start gap-3 text-xs text-emerald-200">
            <ShieldCheck className="h-4 w-4 text-emerald-400 shrink-0 mt-0.5" />
            <p>
              Chronological enforcement verified: all lag/rolling features strictly use t−1 or older history,
              and holdout testing runs purely recursively without accessing actual test-period sales.
            </p>
          </div>
        </GlassCard>
      </div>

      {/* Model Inspection Modal */}
      <Modal
        open={Boolean(inspectedModel)}
        onClose={() => setInspectedModel(null)}
        title={inspectedModel?.model_name}
        subtitle={inspectedModel?.family}
      >
        {inspectedModel && (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="p-3 rounded-xl bg-[#0B1020] border border-slate-800">
                <div className="text-slate-400">MAE</div>
                <div className="text-sm font-bold text-white mt-1">{formatCurrency(inspectedModel.mae, 2)}</div>
              </div>
              <div className="p-3 rounded-xl bg-[#0B1020] border border-slate-800">
                <div className="text-slate-400">RMSE</div>
                <div className="text-sm font-bold text-cyan-300 mt-1">{formatCurrency(inspectedModel.rmse, 2)}</div>
              </div>
              <div className="p-3 rounded-xl bg-[#0B1020] border border-slate-800">
                <div className="text-slate-400">MAPE</div>
                <div className="text-sm font-bold text-white mt-1">
                  {inspectedModel.mape !== null ? formatPercent(inspectedModel.mape, 2) : '—'}
                </div>
              </div>
              <div className="p-3 rounded-xl bg-[#0B1020] border border-slate-800">
                <div className="text-slate-400">R²</div>
                <div className="text-sm font-bold text-emerald-400 mt-1">{inspectedModel.r2 ?? '—'}</div>
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-[#0B1020] border border-slate-800">
              <div className="text-slate-400 font-medium mb-1">Prediction Interval Support</div>
              <p className="text-slate-200">{inspectedModel.interval_support}</p>
            </div>

            <div className="p-3.5 rounded-xl bg-[#0B1020] border border-slate-800">
              <div className="text-slate-400 font-medium mb-2">Model Parameters & Specification</div>
              <pre className="text-[11px] text-cyan-200 overflow-x-auto">
                {JSON.stringify(inspectedModel.model_params || {}, null, 2)}
              </pre>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
