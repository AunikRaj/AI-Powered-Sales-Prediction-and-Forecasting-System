import React, { useCallback, useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Database,
  Download,
  FileDown,
  FileSpreadsheet,
  RefreshCw,
  Search,
} from 'lucide-react';
import { api, downloadFileFromUrl } from '../api/client';
import { GlassCard, Modal, PageLoader, SectionHeader } from '../components/ui/GlassCard';
import { useToast } from '../components/ui/ToastProvider';
import { formatCurrency } from '../utils/formatters';

export default function SimpleDataExport({ onDataUpdated }) {
  const [info, setInfo] = useState(null);
  const [recordsData, setRecordsData] = useState(null);
  const [dedup, setDedup] = useState(false);
  const [retraining, setRetraining] = useState(false);
  const [searchInput, setSearchInput] = useState('');
  const [selectedRow, setSelectedRow] = useState(null);
  const [loading, setLoading] = useState(true);

  const [query, setQuery] = useState({
    search: '',
    region: 'All',
    sub_category: 'All',
    segment: 'All',
    ship_mode: 'All',
    profitability: 'all',
    sort_by: 'Order Date',
    sort_dir: 'desc',
    page: 1,
    page_size: 15,
  });

  const { addToast } = useToast();

  useEffect(() => {
    Promise.all([api.getDatasetInfo(), api.getSettings()])
      .then(([infoRes, setRes]) => {
        setInfo(infoRes);
        setDedup(Boolean(setRes.deduplicate_near_duplicates));
      })
      .catch((err) => addToast(err.message || 'Failed to load dataset profile.', 'error'));
  }, [addToast]);

  const fetchRecords = useCallback(
    async (q) => {
      setLoading(true);
      try {
        const res = await api.getDatasetRecords(q);
        setRecordsData(res);
      } catch (err) {
        addToast(err.message || 'Failed to load order records.', 'error');
      } finally {
        setLoading(false);
      }
    },
    [addToast]
  );

  useEffect(() => {
    fetchRecords(query);
  }, [query, fetchRecords]);

  useEffect(() => {
    const t = setTimeout(() => {
      setQuery((q) => ({ ...q, search: searchInput, page: 1 }));
    }, 250);
    return () => clearTimeout(t);
  }, [searchInput]);

  const handleSort = (col) => {
    setQuery((q) => ({
      ...q,
      sort_by: col,
      sort_dir: q.sort_by === col && q.sort_dir === 'desc' ? 'asc' : 'desc',
      page: 1,
    }));
  };

  const SortIcon = ({ col }) => {
    if (query.sort_by !== col) return <ArrowUpDown className="h-3 w-3 inline ml-1 opacity-45" />;
    return query.sort_dir === 'asc' ? (
      <ArrowUp className="h-3 w-3 inline ml-1 text-cyan-400" />
    ) : (
      <ArrowDown className="h-3 w-3 inline ml-1 text-cyan-400" />
    );
  };

  const handleExport = async (url, filename, label) => {
    try {
      await downloadFileFromUrl(url, filename);
      addToast(`${label} downloaded.`, 'success');
    } catch (err) {
      addToast(err.message || `Could not download ${label}.`, 'error');
    }
  };

  const handleApplyPreprocessing = async () => {
    setRetraining(true);
    try {
      const res = await api.updateSettings({
        deduplicate_near_duplicates: dedup,
        test_months: 12,
      });
      const updatedInfo = await api.getDatasetInfo();
      setInfo(updatedInfo);
      fetchRecords(query);
      if (onDataUpdated) onDataUpdated(res);
      addToast(
        `Updated dataset (${res.active_records} rows) and refreshed AI models (Best: ${res.best_model?.model_name}).`,
        'success'
      );
    } catch (err) {
      addToast(err.message || 'Failed to update dataset setting.', 'error');
    } finally {
      setRetraining(false);
    }
  };

  if (!info && loading) {
    return <PageLoader label="Loading store records and export center..." />;
  }

  return (
    <div className="space-y-6">
      {/* 1-Click Export Center */}
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35 }}
      >
        <GlassCard className="p-5 sm:p-6">
          <SectionHeader
            title="1-Click Export Center"
            subtitle="Download executive reports, AI forecast tables, model benchmarks, or filtered CSV records"
            badge="Ready to Share"
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            <button
              onClick={() =>
                handleExport(
                  api.getExportPdfReportUrl({ model_id: 'auto', horizon: 6 }),
                  'SalesIQ_Executive_Report_6M.pdf',
                  'Executive PDF Report'
                )
              }
              className="p-4 rounded-2xl bg-gradient-to-br from-purple-600/20 to-indigo-600/15 hover:from-purple-600/30 hover:to-indigo-600/25 border border-purple-500/35 text-left transition-all group"
            >
              <div className="flex items-center justify-between text-purple-300">
                <FileDown className="h-5 w-5" />
                <span className="text-[10px] font-semibold uppercase px-2 py-0.5 rounded bg-purple-500/20">
                  PDF
                </span>
              </div>
              <div className="text-sm font-bold text-white mt-2.5 group-hover:text-cyan-200 transition-colors">
                Executive Report
              </div>
              <p className="text-xs text-slate-400 mt-0.5">Summary KPIs, forecast & insights</p>
            </button>

            <button
              onClick={() =>
                handleExport(
                  api.getExportPredictionsUrl({ model_id: 'auto', horizon: 6 }),
                  'salesiq_6m_forecast.csv',
                  'Forecast CSV'
                )
              }
              className="p-4 rounded-2xl bg-[#0B1020]/80 hover:bg-slate-900 border border-slate-800 hover:border-cyan-500/40 text-left transition-all"
            >
              <div className="flex items-center justify-between text-cyan-400">
                <Download className="h-5 w-5" />
                <span className="text-[10px] font-semibold uppercase px-2 py-0.5 rounded bg-cyan-500/15">
                  CSV
                </span>
              </div>
              <div className="text-sm font-bold text-white mt-2.5">AI Forecast Table</div>
              <p className="text-xs text-slate-400 mt-0.5">Next 6 months predicted sales</p>
            </button>

            <button
              onClick={() =>
                handleExport(
                  api.getExportModelsUrl(),
                  'salesiq_model_comparison.csv',
                  'Models Accuracy CSV'
                )
              }
              className="p-4 rounded-2xl bg-[#0B1020]/80 hover:bg-slate-900 border border-slate-800 hover:border-emerald-500/40 text-left transition-all"
            >
              <div className="flex items-center justify-between text-emerald-400">
                <FileSpreadsheet className="h-5 w-5" />
                <span className="text-[10px] font-semibold uppercase px-2 py-0.5 rounded bg-emerald-500/15">
                  CSV
                </span>
              </div>
              <div className="text-sm font-bold text-white mt-2.5">Model Accuracy</div>
              <p className="text-xs text-slate-400 mt-0.5">All 6 validated model metrics</p>
            </button>

            <button
              onClick={() =>
                handleExport(
                  api.getExportDatasetUrl(query),
                  'salesiq_filtered_dataset.csv',
                  'Filtered Orders CSV'
                )
              }
              className="p-4 rounded-2xl bg-[#0B1020]/80 hover:bg-slate-900 border border-slate-800 hover:border-purple-500/40 text-left transition-all"
            >
              <div className="flex items-center justify-between text-amber-300">
                <Database className="h-5 w-5" />
                <span className="text-[10px] font-semibold uppercase px-2 py-0.5 rounded bg-amber-500/15">
                  CSV
                </span>
              </div>
              <div className="text-sm font-bold text-white mt-2.5">Filtered Orders</div>
              <p className="text-xs text-slate-400 mt-0.5">Matching rows from table below</p>
            </button>
          </div>
        </GlassCard>
      </motion.div>

      {/* Clean Data Quality & Simple Duplicate Toggle */}
      <GlassCard className="p-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 font-semibold">
              <CheckCircle2 className="h-3.5 w-3.5" />
              Clean Data Verified · {info?.remaining_missing_values ?? 0} Missing Values
            </span>
            <span className="text-slate-300">
              Active Records: <strong className="text-white">{info?.cleaned_records?.toLocaleString()}</strong> ·{' '}
              Encoding: <strong className="text-cyan-300">{info?.encoding_used}</strong> ·{' '}
              Span: <strong>{info?.date_range?.start}</strong> to <strong>{info?.date_range?.end}</strong>
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <label className="inline-flex items-center gap-2.5 px-3.5 py-2 rounded-xl bg-[#0B1020]/80 border border-slate-800 text-xs text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={dedup}
                onChange={(e) => setDedup(e.target.checked)}
                className="accent-purple-500 h-4 w-4 rounded"
              />
              <span>Remove Near-Duplicate Order ({info?.near_duplicates_detected ?? 1})</span>
            </label>

            <button
              onClick={handleApplyPreprocessing}
              disabled={retraining}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-gradient-to-r from-purple-600 to-cyan-500 hover:from-purple-500 hover:to-cyan-400 text-white shadow-glowPurple transition-all disabled:opacity-60"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${retraining ? 'animate-spin' : ''}`} />
              {retraining ? 'Retraining...' : 'Apply & Retrain'}
            </button>
          </div>
        </div>
      </GlassCard>

      {/* Clean Searchable Orders Table */}
      <GlassCard className="p-5 space-y-4">
        <SectionHeader
          title="Store Order Records"
          subtitle="Search orders or click any row to inspect transaction details"
          badge={`${recordsData?.total_records?.toLocaleString() || 0} Matching Orders`}
        />

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <div className="lg:col-span-2 relative">
            <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search Order ID, Customer, City, Product..."
              className="w-full bg-[#0B1020] border border-slate-700/80 rounded-xl pl-9 pr-3 py-2 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-purple-500"
            />
          </div>

          <select
            value={query.region}
            onChange={(e) => setQuery((q) => ({ ...q, region: e.target.value, page: 1 }))}
            className="bg-[#0B1020] border border-slate-700/80 rounded-xl px-3 py-2 text-xs text-white"
          >
            <option value="All">All Regions</option>
            {(info?.regions || ['West', 'East', 'Central', 'South']).map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>

          <select
            value={query.sub_category}
            onChange={(e) => setQuery((q) => ({ ...q, sub_category: e.target.value, page: 1 }))}
            className="bg-[#0B1020] border border-slate-700/80 rounded-xl px-3 py-2 text-xs text-white"
          >
            <option value="All">All Categories</option>
            {(info?.sub_categories || ['Chairs', 'Tables', 'Bookcases', 'Furnishings']).map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>

          <select
            value={query.profitability}
            onChange={(e) => setQuery((q) => ({ ...q, profitability: e.target.value, page: 1 }))}
            className="bg-[#0B1020] border border-slate-700/80 rounded-xl px-3 py-2 text-xs text-white"
          >
            <option value="all">All Orders</option>
            <option value="profitable">Profitable Only</option>
            <option value="loss_making">Loss-Making Only</option>
          </select>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead>
              <tr className="border-b border-slate-800 text-slate-400 uppercase tracking-wider">
                <th className="py-2.5 pr-3 cursor-pointer hover:text-white" onClick={() => handleSort('Order Date')}>
                  Order Date <SortIcon col="Order Date" />
                </th>
                <th className="py-2.5 pr-3">Order ID</th>
                <th className="py-2.5 pr-3">Customer</th>
                <th className="py-2.5 pr-3">Region</th>
                <th className="py-2.5 pr-3">Product</th>
                <th className="py-2.5 pr-3 text-right cursor-pointer hover:text-white" onClick={() => handleSort('Sales')}>
                  Sales <SortIcon col="Sales" />
                </th>
                <th className="py-2.5 pr-3 text-right cursor-pointer hover:text-white" onClick={() => handleSort('Discount')}>
                  Disc <SortIcon col="Discount" />
                </th>
                <th className="py-2.5 text-right cursor-pointer hover:text-white" onClick={() => handleSort('Profit')}>
                  Profit <SortIcon col="Profit" />
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {(recordsData?.records || []).map((r) => (
                <tr
                  key={r.row_id}
                  onClick={() => setSelectedRow(r)}
                  className="hover:bg-slate-800/40 cursor-pointer transition-colors"
                >
                  <td className="py-2.5 pr-3 text-slate-300 tabular-nums whitespace-nowrap">
                    {r.order_date}
                  </td>
                  <td className="py-2.5 pr-3 font-medium text-cyan-300 whitespace-nowrap">
                    {r.order_id}
                  </td>
                  <td className="py-2.5 pr-3 text-slate-200 whitespace-nowrap">{r.customer_name}</td>
                  <td className="py-2.5 pr-3 text-slate-300 whitespace-nowrap">
                    {r.region} · {r.state}
                  </td>
                  <td className="py-2.5 pr-3 text-white max-w-[240px] truncate" title={r.product_name}>
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-800 text-purple-300 mr-1.5">
                      {r.sub_category}
                    </span>
                    {r.product_name}
                  </td>
                  <td className="py-2.5 pr-3 text-right font-semibold text-white tabular-nums">
                    {formatCurrency(r.sales, 2)}
                  </td>
                  <td className="py-2.5 pr-3 text-right text-amber-300 tabular-nums">
                    {r.discount}%
                  </td>
                  <td
                    className={`py-2.5 text-right font-semibold tabular-nums ${
                      r.profit >= 0 ? 'text-emerald-400' : 'text-rose-400'
                    }`}
                  >
                    {formatCurrency(r.profit, 2)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {recordsData && (
          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-800 text-xs text-slate-400">
            <span>
              Page <strong className="text-white">{recordsData.page}</strong> of{' '}
              <strong className="text-white">{recordsData.total_pages}</strong>
            </span>
            <div className="flex items-center gap-2">
              <button
                onClick={() => setQuery((q) => ({ ...q, page: Math.max(1, q.page - 1) }))}
                disabled={query.page <= 1}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#0B1020] border border-slate-700 text-slate-200 disabled:opacity-40"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
                Prev
              </button>
              <button
                onClick={() =>
                  setQuery((q) => ({ ...q, page: Math.min(recordsData.total_pages || 1, q.page + 1) }))
                }
                disabled={query.page >= (recordsData.total_pages || 1)}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#0B1020] border border-slate-700 text-slate-200 disabled:opacity-40"
              >
                Next
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}
      </GlassCard>

      {/* Row Inspection Modal */}
      <Modal
        open={Boolean(selectedRow)}
        onClose={() => setSelectedRow(null)}
        title={`Order ${selectedRow?.order_id || ''}`}
        subtitle={`${selectedRow?.customer_name || ''} · ${selectedRow?.city || ''}, ${selectedRow?.state || ''}`}
      >
        {selectedRow && (
          <div className="grid grid-cols-2 gap-3 text-xs">
            <div className="p-3 rounded-xl bg-[#0B1020] border border-slate-800">
              <div className="text-slate-400">Product</div>
              <div className="font-semibold text-white mt-1">{selectedRow.product_name}</div>
            </div>
            <div className="p-3 rounded-xl bg-[#0B1020] border border-slate-800">
              <div className="text-slate-400">Category · Quantity</div>
              <div className="font-semibold text-white mt-1">
                {selectedRow.sub_category} · {selectedRow.quantity} units
              </div>
            </div>
            <div className="p-3 rounded-xl bg-[#0B1020] border border-slate-800">
              <div className="text-slate-400">Order & Ship Date</div>
              <div className="font-semibold text-slate-200 mt-1">
                {selectedRow.order_date} → {selectedRow.ship_date}
              </div>
            </div>
            <div className="p-3 rounded-xl bg-[#0B1020] border border-slate-800">
              <div className="text-slate-400">Sales / Discount / Profit</div>
              <div className="font-semibold mt-1">
                <span className="text-white">{formatCurrency(selectedRow.sales, 2)}</span> ·{' '}
                <span className="text-amber-300">{selectedRow.discount}%</span> ·{' '}
                <span className={selectedRow.profit >= 0 ? 'text-emerald-400' : 'text-rose-400'}>
                  {formatCurrency(selectedRow.profit, 2)}
                </span>
              </div>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
