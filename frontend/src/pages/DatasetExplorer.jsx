import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Database,
  Download,
  FileSpreadsheet,
  Search,
  ShieldAlert,
} from 'lucide-react';
import { api, downloadFileFromUrl } from '../api/client';
import { GlassCard, Modal, PageLoader, SectionHeader } from '../components/ui/GlassCard';
import { useToast } from '../components/ui/ToastProvider';
import { formatCurrency, formatPercent } from '../utils/formatters';

export default function DatasetExplorer() {
  const [info, setInfo] = useState(null);
  const [recordsData, setRecordsData] = useState(null);
  const [activeTab, setActiveTab] = useState('records');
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
    page_size: 25,
  });
  const [searchInput, setSearchInput] = useState('');
  const [selectedRow, setSelectedRow] = useState(null);
  const [loading, setLoading] = useState(true);
  const { addToast } = useToast();

  useEffect(() => {
    api
      .getDatasetInfo()
      .then(setInfo)
      .catch((err) => addToast(err.message || 'Failed to load dataset profile.', 'error'));
  }, [addToast]);

  const fetchRecords = useCallback(
    async (q) => {
      setLoading(true);
      try {
        const res = await api.getDatasetRecords(q);
        setRecordsData(res);
      } catch (err) {
        addToast(err.message || 'Failed to load dataset records.', 'error');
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
    }, 260);
    return () => clearTimeout(t);
  }, [searchInput]);

  const handleSort = (colName) => {
    setQuery((q) => ({
      ...q,
      sort_by: colName,
      sort_dir: q.sort_by === colName && q.sort_dir === 'desc' ? 'asc' : 'desc',
      page: 1,
    }));
  };

  const handleDownloadFiltered = async () => {
    try {
      await downloadFileFromUrl(
        api.getExportDatasetUrl(query),
        'salesiq_filtered_dataset.csv'
      );
      addToast('Downloaded filtered CSV dataset.', 'success');
    } catch (err) {
      addToast(err.message || 'Failed to export filtered CSV.', 'error');
    }
  };

  if (!info && loading) {
    return <PageLoader label="Loading dataset quality profile & transactional explorer..." />;
  }

  const SortIcon = ({ col }) => {
    if (query.sort_by !== col) return <ArrowUpDown className="h-3 w-3 text-slate-500 inline ml-1" />;
    return query.sort_dir === 'asc' ? (
      <ArrowUp className="h-3 w-3 text-cyan-400 inline ml-1" />
    ) : (
      <ArrowDown className="h-3 w-3 text-cyan-400 inline ml-1" />
    );
  };

  return (
    <div className="space-y-6">
      {/* Data Quality Summary Banner */}
      {info && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
          <GlassCard className="p-4">
            <div className="text-[11px] uppercase tracking-wider text-slate-400">Source Dataset</div>
            <div className="text-sm font-bold text-white mt-1.5 truncate" title={info.file_name}>
              {info.file_name}
            </div>
            <div className="text-xs text-cyan-300 mt-1">
              Encoding: <strong>{info.encoding_used}</strong>
            </div>
          </GlassCard>

          <GlassCard className="p-4">
            <div className="text-[11px] uppercase tracking-wider text-slate-400">Records & Columns</div>
            <div className="text-xl font-bold text-white mt-1 tabular-nums">
              {info.cleaned_records?.toLocaleString()} × {info.column_count}
            </div>
            <div className="text-xs text-slate-400 mt-1">
              Raw: {info.raw_records?.toLocaleString()} rows
            </div>
          </GlassCard>

          <GlassCard className="p-4">
            <div className="text-[11px] uppercase tracking-wider text-slate-400">Missing Values</div>
            <div className="text-xl font-bold text-emerald-400 mt-1 flex items-center gap-1.5">
              <CheckCircle2 className="h-4 w-4" />
              <span>{info.remaining_missing_values}</span>
            </div>
            <div className="text-xs text-slate-400 mt-1">
              Unparsed dates: {info.unparsed_order_dates}
            </div>
          </GlassCard>

          <GlassCard className="p-4">
            <div className="text-[11px] uppercase tracking-wider text-slate-400">Duplicate Audit</div>
            <div className="text-xl font-bold text-white mt-1 tabular-nums">
              {info.exact_duplicates_removed} exact
            </div>
            <div className="text-xs text-amber-300 mt-1">
              {info.near_duplicates_detected} business-key match (Order US-2014-150119)
            </div>
          </GlassCard>

          <GlassCard className="p-4">
            <div className="text-[11px] uppercase tracking-wider text-slate-400">Date Span & Margin Health</div>
            <div className="text-sm font-bold text-white mt-1.5">
              {info.date_range?.start} → {info.date_range?.end}
            </div>
            <div className="text-xs text-rose-300 mt-1">
              Loss-making lines: {info.loss_making_transactions_count} ({info.loss_making_transactions_pct}%)
            </div>
          </GlassCard>
        </div>
      )}

      {/* Mode Switcher: Records Explorer vs Column Schema & Quality */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-xl bg-[#111827] p-1 border border-slate-800">
          <button
            onClick={() => setActiveTab('records')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold transition-colors ${
              activeTab === 'records'
                ? 'bg-gradient-to-r from-purple-600 to-cyan-500 text-white'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <Database className="h-3.5 w-3.5" />
            Records Explorer ({recordsData?.total_records?.toLocaleString() || 0})
          </button>
          <button
            onClick={() => setActiveTab('schema')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold transition-colors ${
              activeTab === 'schema'
                ? 'bg-gradient-to-r from-purple-600 to-cyan-500 text-white'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <FileSpreadsheet className="h-3.5 w-3.5" />
            Schema, Dtypes & Quality ({info?.column_count || 21} Cols)
          </button>
        </div>

        <button
          onClick={handleDownloadFiltered}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-white border border-slate-700 transition-colors"
        >
          <Download className="h-3.5 w-3.5 text-cyan-400" />
          Download Filtered CSV
        </button>
      </div>

      {activeTab === 'records' ? (
        <GlassCard className="p-5 space-y-4">
          {/* Search & Filters */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
            <div className="lg:col-span-2 relative">
              <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Search Order ID, Customer, City, State, Product..."
                className="w-full bg-[#0B1020] border border-slate-700/80 rounded-xl pl-9 pr-3 py-2 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-purple-500"
              />
            </div>

            <select
              value={query.region}
              onChange={(e) => setQuery((q) => ({ ...q, region: e.target.value, page: 1 }))}
              className="bg-[#0B1020] border border-slate-700/80 rounded-xl px-3 py-2 text-xs text-white"
            >
              <option value="All">All Regions</option>
              {(info?.regions || []).map((r) => (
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
              <option value="All">All Sub-Categories</option>
              {(info?.sub_categories || []).map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>

            <select
              value={query.segment}
              onChange={(e) => setQuery((q) => ({ ...q, segment: e.target.value, page: 1 }))}
              className="bg-[#0B1020] border border-slate-700/80 rounded-xl px-3 py-2 text-xs text-white"
            >
              <option value="All">All Segments</option>
              {(info?.segments || []).map((s) => (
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
              <option value="all">All Transactions</option>
              <option value="profitable">Profitable Only (&gt; $0)</option>
              <option value="loss_making">Loss-Making (&lt; $0)</option>
            </select>
          </div>

          {/* Filtered Summary Strip */}
          {recordsData?.summary && (
            <div className="flex flex-wrap items-center gap-4 px-3.5 py-2.5 rounded-xl bg-[#0B1020]/70 border border-slate-800 text-xs text-slate-300">
              <span>
                Filtered Sales:{' '}
                <strong className="text-white">{formatCurrency(recordsData.summary.total_sales, 2)}</strong>
              </span>
              <span>
                Filtered Profit:{' '}
                <strong
                  className={
                    recordsData.summary.total_profit >= 0 ? 'text-emerald-400' : 'text-rose-400'
                  }
                >
                  {formatCurrency(recordsData.summary.total_profit, 2)}
                </strong>
              </span>
              <span>
                Orders: <strong className="text-cyan-300">{recordsData.summary.total_orders}</strong>
              </span>
              <span>
                Avg Discount:{' '}
                <strong className="text-amber-300">{recordsData.summary.average_discount_pct}%</strong>
              </span>
            </div>
          )}

          {/* Table */}
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead>
                <tr className="border-b border-slate-800 text-slate-400 uppercase tracking-wider">
                  <th
                    className="py-2.5 pr-3 cursor-pointer hover:text-white"
                    onClick={() => handleSort('Order Date')}
                  >
                    Order Date <SortIcon col="Order Date" />
                  </th>
                  <th
                    className="py-2.5 pr-3 cursor-pointer hover:text-white"
                    onClick={() => handleSort('Order ID')}
                  >
                    Order ID <SortIcon col="Order ID" />
                  </th>
                  <th
                    className="py-2.5 pr-3 cursor-pointer hover:text-white"
                    onClick={() => handleSort('Customer Name')}
                  >
                    Customer <SortIcon col="Customer Name" />
                  </th>
                  <th
                    className="py-2.5 pr-3 cursor-pointer hover:text-white"
                    onClick={() => handleSort('Region')}
                  >
                    Region / State <SortIcon col="Region" />
                  </th>
                  <th
                    className="py-2.5 pr-3 cursor-pointer hover:text-white"
                    onClick={() => handleSort('Sub-Category')}
                  >
                    Product <SortIcon col="Sub-Category" />
                  </th>
                  <th
                    className="py-2.5 pr-3 text-right cursor-pointer hover:text-white"
                    onClick={() => handleSort('Sales')}
                  >
                    Sales <SortIcon col="Sales" />
                  </th>
                  <th
                    className="py-2.5 pr-3 text-right cursor-pointer hover:text-white"
                    onClick={() => handleSort('Quantity')}
                  >
                    Qty <SortIcon col="Quantity" />
                  </th>
                  <th
                    className="py-2.5 pr-3 text-right cursor-pointer hover:text-white"
                    onClick={() => handleSort('Discount')}
                  >
                    Disc <SortIcon col="Discount" />
                  </th>
                  <th
                    className="py-2.5 text-right cursor-pointer hover:text-white"
                    onClick={() => handleSort('Profit')}
                  >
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
                    <td className="py-2.5 pr-3 text-slate-200 whitespace-nowrap">
                      {r.customer_name}
                      <span className="text-[10px] text-slate-500 ml-1">({r.segment})</span>
                    </td>
                    <td className="py-2.5 pr-3 text-slate-300 whitespace-nowrap">
                      {r.region} · {r.state}
                    </td>
                    <td className="py-2.5 pr-3 text-white max-w-[260px] truncate" title={r.product_name}>
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-800 text-purple-300 mr-1.5">
                        {r.sub_category}
                      </span>
                      {r.product_name}
                    </td>
                    <td className="py-2.5 pr-3 text-right font-semibold text-white tabular-nums">
                      {formatCurrency(r.sales, 2)}
                    </td>
                    <td className="py-2.5 pr-3 text-right text-slate-300 tabular-nums">
                      {r.quantity}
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

          {/* Pagination */}
          {recordsData && (
            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-800 text-xs text-slate-400">
              <div className="flex items-center gap-2">
                <span>
                  Page <strong className="text-white">{recordsData.page}</strong> of{' '}
                  <strong className="text-white">{recordsData.total_pages}</strong> (
                  {recordsData.total_records.toLocaleString()} matching rows)
                </span>
                <select
                  value={query.page_size}
                  onChange={(e) =>
                    setQuery((q) => ({ ...q, page_size: Number(e.target.value), page: 1 }))
                  }
                  className="bg-[#0B1020] border border-slate-700 rounded-lg px-2 py-1 text-xs text-white"
                >
                  {[25, 50, 100].map((ps) => (
                    <option key={ps} value={ps}>
                      {ps} / page
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center gap-2">
                <button
                  disabled={recordsData.page <= 1}
                  onClick={() => setQuery((q) => ({ ...q, page: Math.max(1, q.page - 1) }))}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#0B1020] border border-slate-700 text-slate-200 disabled:opacity-40"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                  Prev
                </button>
                <button
                  disabled={recordsData.page >= recordsData.total_pages}
                  onClick={() =>
                    setQuery((q) => ({
                      ...q,
                      page: Math.min(recordsData.total_pages, q.page + 1),
                    }))
                  }
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#0B1020] border border-slate-700 text-slate-200 disabled:opacity-40"
                >
                  Next
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          )}
        </GlassCard>
      ) : (
        <div className="space-y-5">
          <GlassCard className="p-5">
            <SectionHeader
              title="Column Schema, Data Types & Missing Values"
              subtitle="Verified across all 21 CSV columns after cp1252 decoding and strict date parsing"
            />
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead>
                  <tr className="border-b border-slate-800 text-slate-400 uppercase tracking-wider">
                    <th className="py-2.5 pr-4">Column</th>
                    <th className="py-2.5 pr-4">Data Type</th>
                    <th className="py-2.5 pr-4 text-right">Non-Null</th>
                    <th className="py-2.5 pr-4 text-right">Missing (Raw / Clean)</th>
                    <th className="py-2.5 pr-4 text-right">Unique</th>
                    <th className="py-2.5">Sample Values</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {(info?.columns || []).map((col) => (
                    <tr key={col.column} className="hover:bg-slate-800/35">
                      <td className="py-2.5 pr-4 font-semibold text-white">{col.column}</td>
                      <td className="py-2.5 pr-4">
                        <span className="px-2 py-0.5 rounded bg-slate-800 text-cyan-300 font-mono text-[11px]">
                          {col.dtype}
                        </span>
                      </td>
                      <td className="py-2.5 pr-4 text-right text-slate-200 tabular-nums">
                        {col.non_null_count.toLocaleString()}
                      </td>
                      <td className="py-2.5 pr-4 text-right text-emerald-400 tabular-nums">
                        {col.missing_raw} / {col.missing_after_cleaning} ({formatPercent(col.missing_pct)})
                      </td>
                      <td className="py-2.5 pr-4 text-right text-slate-300 tabular-nums">
                        {col.unique_count.toLocaleString()}
                      </td>
                      <td className="py-2.5 text-slate-400 truncate max-w-xs">
                        {col.sample_values?.join(', ')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </GlassCard>

          {info?.near_duplicate_examples?.length > 0 && (
            <GlassCard className="p-5 border border-amber-500/25">
              <div className="flex items-center gap-2 text-amber-300 text-sm font-semibold mb-2">
                <ShieldAlert className="h-4 w-4" />
                <span>Business-Key Duplicate Audit (Excluding Surrogate Row ID)</span>
              </div>
              <p className="text-xs text-slate-300 mb-3">
                Exact full-row duplicates: 0. However, excluding <code>Row ID</code>, 1 identical order line
                appears twice in the source file (toggleable in Settings):
              </p>
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead>
                    <tr className="border-b border-slate-800 text-slate-400">
                      <th className="py-2 pr-4">Row ID</th>
                      <th className="py-2 pr-4">Order ID</th>
                      <th className="py-2 pr-4">Date</th>
                      <th className="py-2 pr-4">Product</th>
                      <th className="py-2 pr-4 text-right">Sales</th>
                      <th className="py-2 text-right">Profit</th>
                    </tr>
                  </thead>
                  <tbody>
                    {info.near_duplicate_examples.map((ex) => (
                      <tr key={ex.row_id} className="border-b border-slate-800/50">
                        <td className="py-2 pr-4 text-amber-300">{ex.row_id}</td>
                        <td className="py-2 pr-4 text-white">{ex.order_id}</td>
                        <td className="py-2 pr-4 text-slate-300">{ex.order_date}</td>
                        <td className="py-2 pr-4 text-slate-200">{ex.product_name}</td>
                        <td className="py-2 pr-4 text-right text-white">{formatCurrency(ex.sales, 2)}</td>
                        <td className="py-2 text-right text-rose-400">{formatCurrency(ex.profit, 2)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </GlassCard>
          )}
        </div>
      )}

      {/* Row Detail Modal */}
      <Modal
        open={Boolean(selectedRow)}
        onClose={() => setSelectedRow(null)}
        title={`Order ${selectedRow?.order_id}`}
        subtitle={`Row ID #${selectedRow?.row_id} · ${selectedRow?.product_id}`}
      >
        {selectedRow && (
          <div className="grid grid-cols-2 gap-3 text-xs">
            {Object.entries(selectedRow).map(([k, v]) => (
              <div key={k} className="p-2.5 rounded-xl bg-[#0B1020] border border-slate-800">
                <div className="text-[10px] uppercase tracking-wider text-slate-400">
                  {k.replace(/_/g, ' ')}
                </div>
                <div className="text-slate-100 font-medium mt-0.5 break-words">{String(v)}</div>
              </div>
            ))}
          </div>
        )}
      </Modal>
    </div>
  );
}
