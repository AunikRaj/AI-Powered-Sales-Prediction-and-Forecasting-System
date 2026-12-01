import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  Cpu,
  ShieldAlert,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import { api } from '../api/client';
import { GlassCard, PageLoader, SectionHeader } from '../components/ui/GlassCard';
import { useToast } from '../components/ui/ToastProvider';
import { formatCurrency, formatPercent } from '../utils/formatters';

const SEVERITY_CONFIG = {
  positive_opportunity: {
    label: 'Positive Opportunity',
    badgeClass: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
    borderClass: 'border-emerald-500/25',
    icon: CheckCircle2,
    iconColor: 'text-emerald-400',
  },
  growth_opportunity: {
    label: 'Growth Opportunity',
    badgeClass: 'bg-cyan-500/15 text-cyan-300 border-cyan-500/30',
    borderClass: 'border-cyan-500/25',
    icon: TrendingUp,
    iconColor: 'text-cyan-400',
  },
  warning: {
    label: 'Warning',
    badgeClass: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
    borderClass: 'border-amber-500/25',
    icon: AlertTriangle,
    iconColor: 'text-amber-400',
  },
  business_risk: {
    label: 'Business Risk',
    badgeClass: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
    borderClass: 'border-rose-500/25',
    icon: ShieldAlert,
    iconColor: 'text-rose-400',
  },
};

export default function AIInsights() {
  const [data, setData] = useState(null);
  const [filter, setFilter] = useState('all');
  const [loading, setLoading] = useState(true);
  const { addToast } = useToast();

  useEffect(() => {
    (async () => {
      try {
        const res = await api.getInsights();
        setData(res);
      } catch (err) {
        addToast(err.message || 'Failed to load AI insights.', 'error');
      } finally {
        setLoading(false);
      }
    })();
  }, [addToast]);

  if (loading && !data) {
    return <PageLoader label="Running automated statistical insight detection..." />;
  }

  const insights = data?.insights || [];
  const filtered = filter === 'all' ? insights : insights.filter((i) => i.severity === filter);
  const counts = data?.severity_counts || {};
  const facts = data?.key_facts || {};

  return (
    <div className="space-y-6">
      {/* Local Engine Header Banner */}
      <GlassCard className="p-5 border border-purple-500/25">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="h-11 w-11 rounded-2xl bg-gradient-to-br from-purple-600/30 to-cyan-500/20 border border-purple-500/30 flex items-center justify-center shrink-0">
              <Cpu className="h-5 w-5 text-cyan-300" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-base font-semibold text-white">{data?.engine}</h2>
                <span className="text-[11px] font-medium px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/25">
                  Offline · Zero External API Key Required
                </span>
              </div>
              <p className="text-xs text-slate-400 mt-1">
                Every insight and recommendation below is dynamically derived from verified hypothesis tests,
                correlations, and revenue/margin aggregations on the Furniture dataset.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            {[
              { id: 'all', label: `All (${insights.length})` },
              { id: 'positive_opportunity', label: `Positive (${counts.positive_opportunity || 0})` },
              { id: 'growth_opportunity', label: `Growth (${counts.growth_opportunity || 0})` },
              { id: 'warning', label: `Warnings (${counts.warning || 0})` },
              { id: 'business_risk', label: `Risks (${counts.business_risk || 0})` },
            ].map((pill) => (
              <button
                key={pill.id}
                onClick={() => setFilter(pill.id)}
                className={`px-3 py-1.5 rounded-xl text-xs font-medium border transition-colors ${
                  filter === pill.id
                    ? 'bg-purple-600/30 text-white border-purple-400/50'
                    : 'bg-[#0B1020] text-slate-400 border-slate-700/80 hover:text-slate-100'
                }`}
              >
                {pill.label}
              </button>
            ))}
          </div>
        </div>
      </GlassCard>

      {/* Insight Cards Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {filtered.map((item) => {
          const cfg = SEVERITY_CONFIG[item.severity] || SEVERITY_CONFIG.warning;
          const Icon = cfg.icon;
          return (
            <GlassCard key={item.id} hover className={`p-5 border ${cfg.borderClass} flex flex-col justify-between gap-4`}>
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span
                    className={`inline-flex items-center gap-1.5 text-[11px] font-semibold px-2.5 py-1 rounded-full border ${cfg.badgeClass}`}
                  >
                    <Icon className={`h-3.5 w-3.5 ${cfg.iconColor}`} />
                    {cfg.label}
                  </span>
                  <span className="text-[11px] font-medium px-2.5 py-1 rounded-full bg-slate-800/90 text-slate-300 border border-slate-700">
                    {item.metric_highlight}
                  </span>
                </div>

                <div>
                  <p className="text-[11px] uppercase tracking-wider text-purple-300 font-medium">
                    {item.category}
                  </p>
                  <h3 className="text-base font-semibold text-white mt-1 leading-snug">
                    {item.title}
                  </h3>
                </div>

                <p className="text-xs text-slate-300 leading-relaxed">{item.summary}</p>
              </div>

              <div className="p-3.5 rounded-xl bg-[#0B1020]/75 border border-slate-800/90">
                <div className="flex items-center gap-1.5 text-[11px] font-semibold text-cyan-300 mb-1">
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>Recommended Action</span>
                </div>
                <p className="text-xs text-slate-200 leading-relaxed">{item.recommendation}</p>
              </div>
            </GlassCard>
          );
        })}
      </div>

      {/* Profitable vs Loss-Making Product Spotlight Tables */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <GlassCard className="p-5">
          <SectionHeader
            title="Top 5 Most Profitable Products"
            subtitle="Highest cumulative profit contributors"
            badge="Margin Leaders"
          />
          <div className="space-y-2.5">
            {(facts.most_profitable_products || []).map((p, idx) => (
              <div
                key={p.product_name}
                className="p-3 rounded-xl bg-[#0B1020]/75 border border-slate-800 flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-white truncate">
                    #{idx + 1} {p.product_name}
                  </div>
                  <div className="text-[11px] text-slate-400 mt-0.5">
                    {p.sub_category} · {p.quantity} units · Avg Disc {p.avg_discount_pct}%
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <div className="text-xs font-bold text-emerald-400 tabular-nums">
                    +{formatCurrency(p.profit, 2)}
                  </div>
                  <div className="text-[11px] text-slate-400 tabular-nums">
                    Sales: {formatCurrency(p.sales)}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </GlassCard>

        <GlassCard className="p-5">
          <SectionHeader
            title="Top 5 Loss-Making Products"
            subtitle="SKUs generating the heaviest negative margin impact"
            badge="Action Required"
          />
          <div className="space-y-2.5">
            {(facts.loss_making_products || []).map((p, idx) => (
              <div
                key={p.product_name}
                className="p-3 rounded-xl bg-[#0B1020]/75 border border-rose-500/20 flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-white truncate">
                    #{idx + 1} {p.product_name}
                  </div>
                  <div className="text-[11px] text-slate-400 mt-0.5">
                    {p.sub_category} · {p.quantity} units · Avg Disc{' '}
                    <span className="text-rose-300">{p.avg_discount_pct}%</span>
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <div className="text-xs font-bold text-rose-400 tabular-nums">
                    {formatCurrency(p.profit, 2)}
                  </div>
                  <div className="text-[11px] text-slate-400 tabular-nums">
                    Sales: {formatCurrency(p.sales)}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </GlassCard>
      </div>
    </div>
  );
}
