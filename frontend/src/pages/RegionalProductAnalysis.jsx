import React, { useCallback, useEffect, useState } from 'react';
import {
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
import { Globe2, Package, Truck, Users } from 'lucide-react';
import { api } from '../api/client';
import ChartTooltip from '../components/ui/ChartTooltip';
import { GlassCard, PageLoader, SectionHeader } from '../components/ui/GlassCard';
import { useToast } from '../components/ui/ToastProvider';
import { formatCompactCurrency, formatCurrency, formatPercent } from '../utils/formatters';

export default function RegionalProductAnalysis() {
  const [subCategory, setSubCategory] = useState('All');
  const [regionFilter, setRegionFilter] = useState('All');
  const [productTab, setProductTab] = useState('profitable');
  const [regional, setRegional] = useState(null);
  const [products, setProducts] = useState(null);
  const [loading, setLoading] = useState(true);
  const { addToast } = useToast();

  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      const [regRes, prodRes] = await Promise.all([
        api.getRegionalSales({ sub_category: subCategory }),
        api.getProductSales({ region: regionFilter, sub_category: subCategory }),
      ]);
      setRegional(regRes);
      setProducts(prodRes);
    } catch (err) {
      addToast(err.message || 'Failed to load regional & product analytics.', 'error');
    } finally {
      setLoading(false);
    }
  }, [subCategory, regionFilter, addToast]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  if (loading && !regional) {
    return <PageLoader label="Aggregating state, city, product, segment & shipping metrics..." />;
  }

  const productRows =
    productTab === 'profitable'
      ? products?.most_profitable_products || []
      : productTab === 'loss'
      ? products?.loss_making_products || []
      : products?.top_revenue_products || [];

  const matrix = regional?.region_sub_category_matrix || [];
  const regionNames = ['West', 'East', 'Central', 'South'];
  const subCatNames = ['Chairs', 'Tables', 'Bookcases', 'Furnishings'];

  return (
    <div className="space-y-6">
      {/* Filter Toolbar */}
      <GlassCard className="p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <div>
            <label className="block text-[11px] text-slate-400 mb-1">Region (Product Scope)</label>
            <select
              value={regionFilter}
              onChange={(e) => setRegionFilter(e.target.value)}
              className="bg-[#0B1020] border border-slate-700/80 rounded-xl px-3 py-1.5 text-xs text-white"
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
              className="bg-[#0B1020] border border-slate-700/80 rounded-xl px-3 py-1.5 text-xs text-white"
            >
              {['All', 'Chairs', 'Tables', 'Bookcases', 'Furnishings'].map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>
        </div>
        <div className="text-xs text-slate-400">
          States covered: <strong className="text-white">{regional?.states?.length || 0}</strong> ·
          Discount–Profit Corr:{' '}
          <strong className="text-rose-300">{products?.discount_profit_correlation ?? '—'}</strong>
        </div>
      </GlassCard>

      {/* Regional & Discount Bucket Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <GlassCard className="p-5">
          <SectionHeader
            title="Regional Sales & Profit Performance"
            subtitle="West & South drive profits; Central suffers margin erosion from discounting"
          />
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={regional?.regions || []}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.12)" />
                <XAxis dataKey="name" stroke="#94A3B8" fontSize={12} />
                <YAxis stroke="#94A3B8" fontSize={11} tickFormatter={formatCompactCurrency} />
                <ReferenceLine y={0} stroke="#64748B" />
                <Tooltip content={<ChartTooltip />} />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Bar dataKey="sales" name="Sales" fill="#8B5CF6" radius={[6, 6, 0, 0]} />
                <Bar dataKey="profit" name="Profit" radius={[6, 6, 0, 0]}>
                  {(regional?.regions || []).map((r, i) => (
                    <Cell key={i} fill={r.profit >= 0 ? '#10B981' : '#F43F5E'} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </GlassCard>

        <GlassCard className="p-5">
          <SectionHeader
            title="Discount Tier vs Total Profit Impact"
            subtitle="Profitability cliff occurs sharply above 20% discount"
          />
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={products?.discount_buckets || []}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.12)" />
                <XAxis dataKey="bucket" stroke="#94A3B8" fontSize={11} />
                <YAxis stroke="#94A3B8" fontSize={11} tickFormatter={formatCompactCurrency} />
                <ReferenceLine y={0} stroke="#64748B" />
                <Tooltip content={<ChartTooltip />} />
                <Bar dataKey="profit" name="Net Profit" radius={[6, 6, 0, 0]}>
                  {(products?.discount_buckets || []).map((b, i) => (
                    <Cell key={i} fill={b.profit >= 0 ? '#10B981' : '#F43F5E'} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </GlassCard>
      </div>

      {/* Region x Sub-Category Matrix */}
      <GlassCard className="p-5">
        <SectionHeader
          title="Region × Sub-Category Profitability Matrix"
          subtitle="Cross-dimensional view exposing exact pockets of profit and loss"
        />
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-slate-800 text-slate-400">
                <th className="py-2.5 pr-4 text-left">Region \ Sub-Category</th>
                {subCatNames.map((sc) => (
                  <th key={sc} className="py-2.5 px-3 text-right">
                    {sc}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {regionNames.map((reg) => (
                <tr key={reg}>
                  <td className="py-3 pr-4 font-semibold text-white">{reg}</td>
                  {subCatNames.map((sc) => {
                    const cell = matrix.find((m) => m.region === reg && m.sub_category === sc);
                    if (!cell) {
                      return (
                        <td key={sc} className="py-3 px-3 text-right text-slate-500">
                          —
                        </td>
                      );
                    }
                    return (
                      <td key={sc} className="py-3 px-3 text-right">
                        <div className="font-semibold text-slate-100 tabular-nums">
                          {formatCurrency(cell.sales)}
                        </div>
                        <div
                          className={`text-[11px] font-medium tabular-nums ${
                            cell.profit >= 0 ? 'text-emerald-400' : 'text-rose-400'
                          }`}
                        >
                          {cell.profit >= 0 ? '+' : ''}
                          {formatCurrency(cell.profit)} ({cell.avg_discount_pct}% disc)
                        </div>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </GlassCard>

      {/* State-Wise Sales & Top/Bottom Cities */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <GlassCard className="p-5">
          <SectionHeader
            title="Top 15 States by Revenue"
            subtitle="State-level revenue & net profit performance across 48 states"
            badge={`${regional?.states?.length || 0} States`}
          />
          <div className="h-80">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={(regional?.states || []).slice(0, 15)}
                layout="vertical"
                margin={{ left: 10, right: 16 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.12)" />
                <XAxis type="number" stroke="#94A3B8" fontSize={11} tickFormatter={formatCompactCurrency} />
                <YAxis type="category" dataKey="state" width={110} stroke="#CBD5E1" fontSize={11} />
                <Tooltip content={<ChartTooltip />} />
                <Bar dataKey="sales" name="Sales" fill="#22D3EE" radius={[0, 6, 6, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </GlassCard>

        <GlassCard className="p-5">
          <SectionHeader
            title="Top 15 Cities by Sales"
            subtitle="Metropolitan concentration of Furniture demand"
          />
          <div className="h-80">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={regional?.top_cities || []}
                layout="vertical"
                margin={{ left: 10, right: 16 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.12)" />
                <XAxis type="number" stroke="#94A3B8" fontSize={11} tickFormatter={formatCompactCurrency} />
                <YAxis type="category" dataKey="label" width={150} stroke="#CBD5E1" fontSize={10.5} />
                <Tooltip content={<ChartTooltip />} />
                <Bar dataKey="sales" name="City Sales" fill="#8B5CF6" radius={[0, 6, 6, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </GlassCard>
      </div>

      {/* Customer Segment & Shipping Mode Analysis */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <GlassCard className="p-5">
          <div className="flex items-center gap-2 mb-4">
            <Users className="h-4 w-4 text-purple-400" />
            <h3 className="text-base font-semibold text-white">Customer Segment Analysis</h3>
          </div>
          <div className="space-y-3">
            {(regional?.segments || []).map((seg) => (
              <div
                key={seg.name}
                className="p-3.5 rounded-xl bg-[#0B1020]/75 border border-slate-800 flex items-center justify-between"
              >
                <div>
                  <div className="text-sm font-semibold text-white">{seg.name}</div>
                  <div className="text-xs text-slate-400">
                    {seg.orders.toLocaleString()} orders · {seg.quantity.toLocaleString()} units ·{' '}
                    {seg.avg_discount_pct}% avg disc
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-sm font-bold text-cyan-300 tabular-nums">
                    {formatCurrency(seg.sales)}
                  </div>
                  <div className="text-xs text-emerald-400 tabular-nums">
                    {formatCurrency(seg.profit)} ({formatPercent(seg.profit_margin_pct)})
                  </div>
                </div>
              </div>
            ))}
          </div>
        </GlassCard>

        <GlassCard className="p-5">
          <div className="flex items-center gap-2 mb-4">
            <Truck className="h-4 w-4 text-cyan-400" />
            <h3 className="text-base font-semibold text-white">Shipping Mode & Fulfillment Speed</h3>
          </div>
          <div className="space-y-3">
            {(regional?.ship_modes || []).map((sm) => (
              <div
                key={sm.name}
                className="p-3.5 rounded-xl bg-[#0B1020]/75 border border-slate-800 flex items-center justify-between"
              >
                <div>
                  <div className="text-sm font-semibold text-white">{sm.name}</div>
                  <div className="text-xs text-slate-400">
                    Avg Lead Time: <strong className="text-slate-200">{sm.avg_delivery_days} days</strong> ·{' '}
                    {sm.orders.toLocaleString()} orders
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-sm font-bold text-white tabular-nums">
                    {formatCurrency(sm.sales)}
                  </div>
                  <div className="text-xs text-emerald-400 tabular-nums">
                    {formatCurrency(sm.profit)} ({formatPercent(sm.profit_margin_pct)})
                  </div>
                </div>
              </div>
            ))}
          </div>
        </GlassCard>
      </div>

      {/* Product Profitability Ranking Table */}
      <GlassCard className="p-5">
        <SectionHeader
          title="Product Profitability & SKU Rankings"
          subtitle="Switch views between top profit generators, revenue leaders, and loss-making products"
          action={
            <div className="inline-flex rounded-xl bg-[#0B1020] p-1 border border-slate-700/80">
              {[
                { id: 'profitable', label: 'Most Profitable' },
                { id: 'revenue', label: 'Top Revenue' },
                { id: 'loss', label: 'Loss-Making' },
              ].map((t) => (
                <button
                  key={t.id}
                  onClick={() => setProductTab(t.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                    productTab === t.id
                      ? 'bg-gradient-to-r from-purple-600 to-cyan-500 text-white'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          }
        />
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead>
              <tr className="border-b border-slate-800 text-slate-400 uppercase tracking-wider">
                <th className="py-2.5 pr-4">Product Name</th>
                <th className="py-2.5 pr-4">Sub-Category</th>
                <th className="py-2.5 pr-4 text-right">Sales</th>
                <th className="py-2.5 pr-4 text-right">Profit</th>
                <th className="py-2.5 pr-4 text-right">Margin</th>
                <th className="py-2.5 pr-4 text-right">Qty</th>
                <th className="py-2.5 text-right">Avg Disc</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {productRows.map((p) => (
                <tr key={p.product_name} className="hover:bg-slate-800/35">
                  <td className="py-2.5 pr-4 font-medium text-white max-w-md truncate" title={p.product_name}>
                    {p.product_name}
                  </td>
                  <td className="py-2.5 pr-4 text-slate-300">{p.sub_category}</td>
                  <td className="py-2.5 pr-4 text-right text-slate-200 tabular-nums">
                    {formatCurrency(p.sales, 2)}
                  </td>
                  <td
                    className={`py-2.5 pr-4 text-right font-semibold tabular-nums ${
                      p.profit >= 0 ? 'text-emerald-400' : 'text-rose-400'
                    }`}
                  >
                    {formatCurrency(p.profit, 2)}
                  </td>
                  <td className="py-2.5 pr-4 text-right text-slate-300 tabular-nums">
                    {formatPercent(p.profit_margin_pct)}
                  </td>
                  <td className="py-2.5 pr-4 text-right text-slate-300 tabular-nums">{p.quantity}</td>
                  <td className="py-2.5 text-right text-amber-300 tabular-nums">
                    {formatPercent(p.avg_discount_pct)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </GlassCard>
    </div>
  );
}
