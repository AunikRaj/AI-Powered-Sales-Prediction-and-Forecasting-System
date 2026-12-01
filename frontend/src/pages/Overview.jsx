import React, { useCallback, useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  DollarSign,
  Percent,
  RotateCcw,
  ShoppingCart,
  Sparkles,
  TrendingUp,
  UploadCloud,
} from 'lucide-react';
import { api } from '../api/client';
import AnimatedCounter from '../components/ui/AnimatedCounter';
import ChartTooltip from '../components/ui/ChartTooltip';
import { GlassCard, PageLoader, SectionHeader } from '../components/ui/GlassCard';
import { useToast } from '../components/ui/ToastProvider';
import { formatCompactCurrency, formatPercent } from '../utils/formatters';

const YEAR_OPTIONS = [
  { id: 'all', label: 'All Years (2014–2017)', start: '2014-01-01', end: '2017-12-31' },
  { id: '2014', label: '2014', start: '2014-01-01', end: '2014-12-31' },
  { id: '2015', label: '2015', start: '2015-01-01', end: '2015-12-31' },
  { id: '2016', label: '2016', start: '2016-01-01', end: '2016-12-31' },
  { id: '2017', label: '2017', start: '2017-01-01', end: '2017-12-31' },
];

function KpiCard({
  title,
  value,
  prefix = '',
  suffix = '',
  decimals = 0,
  icon: Icon,
  accent,
  delta,
  deltaUnit = '%',
  deltaLabel,
  subtitle,
  delay = 0,
}) {
  const isPositive = delta !== null && delta !== undefined && delta >= 0;

  return (
    <motion.div
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35, delay }}
      whileHover={{ y: -3 }}
    >
      <GlassCard hover className="p-5 relative overflow-hidden h-full">
        <div
          className="absolute -right-8 -top-8 h-28 w-28 rounded-full blur-2xl opacity-25 pointer-events-none"
          style={{ background: accent }}
        />
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-xs font-medium uppercase tracking-wider text-slate-400">{title}</p>
            <div className="mt-2.5 text-2xl sm:text-3xl font-bold text-white tracking-tight">
              <AnimatedCounter value={value} prefix={prefix} suffix={suffix} decimals={decimals} />
            </div>
          </div>
          <div
            className="h-11 w-11 rounded-2xl flex items-center justify-center border border-white/10 shrink-0 shadow-lg"
            style={{ backgroundColor: `${accent}22`, color: accent }}
          >
            <Icon className="h-5 w-5" />
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-xs">
          {delta !== null && delta !== undefined ? (
            <span
              className={`inline-flex items-center gap-1 font-medium px-2.5 py-0.5 rounded-full ${
                isPositive
                  ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/25'
                  : 'bg-rose-500/15 text-rose-300 border border-rose-500/25'
              }`}
            >
              {isPositive ? (
                <ArrowUpRight className="h-3.5 w-3.5" />
              ) : (
                <ArrowDownRight className="h-3.5 w-3.5" />
              )}
              {isPositive ? '+' : ''}
              {delta}
              {deltaUnit} {deltaLabel ? `(${deltaLabel})` : ''}
            </span>
          ) : (
            <span className="text-slate-400">{subtitle || 'Live filtered metrics'}</span>
          )}
          {subtitle && delta !== null && delta !== undefined && (
            <span className="text-slate-400">{subtitle}</span>
          )}
        </div>
      </GlassCard>
    </motion.div>
  );
}

export default function Overview({ onNavigate }) {
  const [selectedYear, setSelectedYear] = useState('all');
  const [region, setRegion] = useState('All');
  const [subCategory, setSubCategory] = useState('All');
  const [breakdownTab, setBreakdownTab] = useState('region'); // 'region' | 'sub_category'
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const { addToast } = useToast();

  const fetchOverview = useCallback(
    async (yr, reg, sub) => {
      const yearObj = YEAR_OPTIONS.find((y) => y.id === yr) || YEAR_OPTIONS[0];
      setLoading(true);
      try {
        const res = await api.getOverview({
          start_date: yearObj.start,
          end_date: yearObj.end,
          region: reg,
          sub_category: sub,
        });
        setData(res);
      } catch (err) {
        addToast(err.message || 'Failed to load store overview.', 'error');
      } finally {
        setLoading(false);
      }
    },
    [addToast]
  );

  useEffect(() => {
    fetchOverview(selectedYear, region, subCategory);
  }, [selectedYear, region, subCategory, fetchOverview]);

  const handleReset = () => {
    setSelectedYear('all');
    setRegion('All');
    setSubCategory('All');
  };

  if (loading && !data) {
    return <PageLoader label="Loading store sales overview..." />;
  }

  const kpis = data?.kpis || {};
  const cmp = data?.comparisons || {};
  const charts = data?.charts || {};
  const avail = data?.available_filters || {
    regions: ['All', 'West', 'East', 'Central', 'South'],
    sub_categories: ['All', 'Chairs', 'Tables', 'Bookcases', 'Furnishings'],
  };
  const cmpLabel = cmp.available ? cmp.label : null;
  const top5Products = (charts.top_10_products || []).slice(0, 5);
  const breakdownData =
    breakdownTab === 'region'
      ? charts.sales_by_region || []
      : charts.sales_by_sub_category || [];
  const breakdownKey = breakdownTab === 'region' ? 'region' : 'sub_category';

  return (
    <div className="space-y-6">
      {/* Hero Banner with Custom Sales Prediction CTA */}
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35 }}
      >
        <GlassCard className="p-5 sm:p-6 relative overflow-hidden border border-purple-500/30">
          <div className="absolute -right-14 -top-14 h-52 w-52 rounded-full bg-purple-600/20 blur-3xl pointer-events-none" />
          <div className="absolute right-36 -bottom-16 h-44 w-44 rounded-full bg-cyan-500/15 blur-3xl pointer-events-none" />
          <div className="relative flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="space-y-1.5 max-w-2xl">
              <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold px-2.5 py-1 rounded-full bg-cyan-500/15 text-cyan-300 border border-cyan-500/30">
                <Sparkles className="h-3.5 w-3.5" />
                <span>Simple Sales Intelligence</span>
              </div>
              <h2 className="text-lg sm:text-xl font-bold text-white tracking-tight">
                Predict Future Sales Using Our Store Data — or Upload Your Own
              </h2>
              <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                Explore real Furniture store sales ({kpis.total_line_items?.toLocaleString() || '2,121'} orders
                from 2014 to 2017) with simple one-click filters, or forecast your own business revenue
                from a CSV file or quick number entry.
              </p>
            </div>

            {onNavigate && (
              <motion.button
                whileHover={{ scale: 1.03 }}
                whileTap={{ scale: 0.98 }}
                onClick={() => onNavigate('predict-sales')}
                className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-2xl text-sm font-semibold bg-gradient-to-r from-purple-600 to-cyan-500 hover:from-purple-500 hover:to-cyan-400 text-white shadow-glowPurple transition-all shrink-0"
              >
                <UploadCloud className="h-4 w-4" />
                <span>Predict Your Own Sales</span>
                <ArrowRight className="h-4 w-4" />
              </motion.button>
            )}
          </div>
        </GlassCard>
      </motion.div>

      {/* Simple One-Click Pill Filters */}
      <GlassCard className="p-4 sm:p-5 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold text-slate-400 mr-1">Region:</span>
            {(avail.regions || ['All', 'West', 'East', 'Central', 'South']).map((r) => (
              <button
                key={r}
                onClick={() => setRegion(r)}
                className={`px-3 py-1.5 rounded-xl text-xs font-medium transition-all border ${
                  region === r
                    ? 'bg-gradient-to-r from-purple-600/80 to-indigo-600/80 text-white border-purple-400/50 shadow-glowPurple'
                    : 'bg-[#0B1020]/70 text-slate-300 border-slate-800 hover:border-slate-600 hover:text-white'
                }`}
              >
                {r === 'All' ? 'All Regions' : r}
              </button>
            ))}
          </div>

          <button
            onClick={handleReset}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium bg-slate-800/80 hover:bg-slate-700 text-slate-200 border border-slate-700 transition-colors"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset Filters
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1 border-t border-slate-800/70">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold text-slate-400 mr-1">Category:</span>
            {(avail.sub_categories || ['All', 'Chairs', 'Tables', 'Bookcases', 'Furnishings']).map(
              (s) => (
                <button
                  key={s}
                  onClick={() => setSubCategory(s)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-medium transition-all border ${
                    subCategory === s
                      ? 'bg-cyan-500/20 text-cyan-200 border-cyan-400/50'
                      : 'bg-[#0B1020]/70 text-slate-300 border-slate-800 hover:border-slate-600 hover:text-white'
                  }`}
                >
                  {s === 'All' ? 'All Items' : s}
                </button>
              )
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs font-semibold text-slate-400 mr-1">Year:</span>
            {YEAR_OPTIONS.map((yr) => (
              <button
                key={yr.id}
                onClick={() => setSelectedYear(yr.id)}
                className={`px-2.5 py-1 rounded-lg text-xs font-medium transition-colors border ${
                  selectedYear === yr.id
                    ? 'bg-purple-500/25 text-purple-200 border-purple-400/50'
                    : 'bg-[#0B1020]/60 text-slate-400 border-slate-800 hover:text-white'
                }`}
              >
                {yr.id === 'all' ? 'All' : yr.label}
              </button>
            ))}
          </div>
        </div>
      </GlassCard>

      {/* 4 Clean Animated KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <KpiCard
          title="Total Sales"
          value={kpis.total_sales || 0}
          prefix="$"
          decimals={2}
          icon={DollarSign}
          accent="#8B5CF6"
          delta={cmp.available ? cmp.sales_pct : null}
          deltaLabel={cmpLabel}
          subtitle={`${kpis.total_quantity?.toLocaleString() || 0} units sold`}
          delay={0.03}
        />
        <KpiCard
          title="Total Profit"
          value={kpis.total_profit || 0}
          prefix="$"
          decimals={2}
          icon={TrendingUp}
          accent={(kpis.total_profit || 0) >= 0 ? '#10B981' : '#F43F5E'}
          delta={cmp.available ? cmp.profit_pct : null}
          deltaLabel={cmpLabel}
          subtitle={`Profit margin: ${formatPercent(kpis.profit_margin_pct, 2)}`}
          delay={0.08}
        />
        <KpiCard
          title="Total Orders"
          value={kpis.total_orders || 0}
          decimals={0}
          icon={ShoppingCart}
          accent="#22D3EE"
          delta={cmp.available ? cmp.orders_pct : null}
          deltaLabel={cmpLabel}
          subtitle={`Avg order: $${Number(kpis.average_order_value || 0).toFixed(0)}`}
          delay={0.13}
        />
        <KpiCard
          title="Average Discount"
          value={kpis.average_discount_pct || 0}
          suffix="%"
          decimals={2}
          icon={Percent}
          accent="#F59E0B"
          delta={cmp.available ? cmp.discount_diff_pp : null}
          deltaUnit=" pp"
          deltaLabel={cmpLabel}
          subtitle={`Unprofitable orders: ${formatPercent(kpis.loss_making_rate_pct, 1)}`}
          delay={0.18}
        />
      </div>

      {/* Chart 1: Wide Monthly Revenue Trend */}
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4, delay: 0.12 }}
      >
        <GlassCard className="p-5">
          <SectionHeader
            title="Monthly Revenue Trend"
            subtitle="Total monthly sales across the selected region, category, and year filters"
            badge={`${charts.monthly_series?.length || 0} Months`}
          />
          <div className="h-72 sm:h-80">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={charts.monthly_series || []}>
                <defs>
                  <linearGradient id="overviewSalesGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#8B5CF6" stopOpacity={0.45} />
                    <stop offset="95%" stopColor="#22D3EE" stopOpacity={0.03} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.12)" />
                <XAxis dataKey="year_month" stroke="#94A3B8" fontSize={11} minTickGap={22} />
                <YAxis stroke="#94A3B8" fontSize={11} tickFormatter={formatCompactCurrency} />
                <Tooltip content={<ChartTooltip />} />
                <Area
                  type="monotone"
                  dataKey="sales"
                  name="Monthly Sales"
                  stroke="#22D3EE"
                  strokeWidth={2.5}
                  fill="url(#overviewSalesGrad)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </GlassCard>
      </motion.div>

      {/* Chart 2 & Chart 3: Region/Category Breakdown + Top 5 Products */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4, delay: 0.18 }}
        >
          <GlassCard className="p-5 h-full">
            <SectionHeader
              title="Sales & Profit by Region & Category"
              subtitle="Switch between Store Regions and Furniture Sub-Categories"
              action={
                <div className="inline-flex rounded-xl bg-[#0B1020] p-1 border border-slate-800">
                  <button
                    onClick={() => setBreakdownTab('region')}
                    className={`px-3 py-1 rounded-lg text-xs font-semibold transition-all ${
                      breakdownTab === 'region'
                        ? 'bg-gradient-to-r from-purple-600 to-cyan-500 text-white'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    By Region
                  </button>
                  <button
                    onClick={() => setBreakdownTab('sub_category')}
                    className={`px-3 py-1 rounded-lg text-xs font-semibold transition-all ${
                      breakdownTab === 'sub_category'
                        ? 'bg-gradient-to-r from-purple-600 to-cyan-500 text-white'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    By Category
                  </button>
                </div>
              }
            />
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={breakdownData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.12)" />
                  <XAxis dataKey={breakdownKey} stroke="#94A3B8" fontSize={12} />
                  <YAxis stroke="#94A3B8" fontSize={11} tickFormatter={formatCompactCurrency} />
                  <ReferenceLine y={0} stroke="#64748B" />
                  <Tooltip content={<ChartTooltip />} />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                  <Bar dataKey="sales" name="Total Sales" fill="#8B5CF6" radius={[6, 6, 0, 0]} />
                  <Bar dataKey="profit" name="Net Profit" radius={[6, 6, 0, 0]}>
                    {breakdownData.map((entry, idx) => (
                      <Cell
                        key={`bd-cell-${idx}`}
                        fill={entry.profit >= 0 ? '#10B981' : '#F43F5E'}
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </GlassCard>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4, delay: 0.24 }}
        >
          <GlassCard className="p-5 h-full">
            <SectionHeader
              title="Top 5 Best-Selling Products"
              subtitle="Highest revenue products in the selected view"
              badge="Top 5"
            />
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={top5Products}
                  layout="vertical"
                  margin={{ left: 6, right: 18 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.12)" />
                  <XAxis type="number" stroke="#94A3B8" fontSize={11} tickFormatter={formatCompactCurrency} />
                  <YAxis
                    type="category"
                    dataKey="short_name"
                    width={165}
                    stroke="#CBD5E1"
                    fontSize={11}
                  />
                  <Tooltip content={<ChartTooltip />} />
                  <Bar dataKey="sales" name="Sales" fill="#22D3EE" radius={[0, 6, 6, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </GlassCard>
        </motion.div>
      </div>
    </div>
  );
}
