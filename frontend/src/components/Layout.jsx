import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Activity,
  ChevronLeft,
  ChevronRight,
  Database,
  FileDown,
  LayoutDashboard,
  Menu,
  Sparkles,
  TrendingUp,
  UploadCloud,
  X,
} from 'lucide-react';
import { api, downloadFileFromUrl } from '../api/client';
import { useToast } from './ui/ToastProvider';

export const NAV_ITEMS = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'predict-sales', label: 'Predict Sales', icon: UploadCloud, badge: 'CSV' },
  { id: 'forecast-simulator', label: 'Forecast & What-If', icon: TrendingUp },
  { id: 'insights-models', label: 'Insights & Models', icon: Sparkles },
  { id: 'data-export', label: 'Data & Export', icon: Database },
];

export default function Layout({
  activePage,
  onNavigate,
  healthInfo,
  bestModelName,
  children,
}) {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const { addToast } = useToast();

  const currentMeta = NAV_ITEMS.find((i) => i.id === activePage) || NAV_ITEMS[0];

  const handleExportPdf = async () => {
    setDownloadingPdf(true);
    try {
      await downloadFileFromUrl(
        api.getExportPdfReportUrl({ model_id: 'auto', horizon: 6 }),
        'SalesIQ_Executive_Report_6M.pdf'
      );
      addToast('Executive PDF report downloaded.', 'success');
    } catch (err) {
      addToast(err.message || 'Failed to export PDF report.', 'error');
    } finally {
      setDownloadingPdf(false);
    }
  };

  const SidebarContent = ({ isMobile = false }) => (
    <div className="flex flex-col h-full bg-[#111827]/95 border-r border-slate-800/80 backdrop-blur-xl">
      <div className="h-16 px-4 flex items-center justify-between border-b border-slate-800/80 shrink-0">
        <div className="flex items-center gap-3 overflow-hidden">
          <div className="h-9 w-9 rounded-xl bg-gradient-to-br from-purple-500 via-indigo-500 to-cyan-400 flex items-center justify-center shadow-glowPurple shrink-0">
            <Activity className="h-5 w-5 text-white" />
          </div>
          {(!collapsed || isMobile) && (
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="font-bold text-base tracking-tight text-white">SalesIQ</span>
                <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-purple-500/20 text-purple-300 border border-purple-500/30">
                  AI
                </span>
              </div>
              <p className="text-[11px] text-slate-400 truncate">Simple Sales Forecasting</p>
            </div>
          )}
        </div>

        {isMobile ? (
          <button
            onClick={() => setMobileOpen(false)}
            aria-label="Close navigation"
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        ) : (
          <button
            onClick={() => setCollapsed((c) => !c)}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800/90 transition-colors"
            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
          </button>
        )}
      </div>

      <nav className="flex-1 px-2.5 py-4 space-y-1.5 overflow-y-auto">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activePage === item.id;
          return (
            <button
              key={item.id}
              onClick={() => {
                onNavigate(item.id);
                if (isMobile) setMobileOpen(false);
              }}
              title={collapsed && !isMobile ? item.label : undefined}
              className={`relative w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-all duration-150 group ${
                isActive
                  ? 'text-white bg-gradient-to-r from-purple-600/25 via-indigo-600/15 to-cyan-500/10 border border-purple-500/35 shadow-glowPurple'
                  : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/60 border border-transparent'
              }`}
            >
              <Icon
                className={`h-4 w-4 shrink-0 transition-colors ${
                  isActive ? 'text-cyan-300' : 'text-slate-400 group-hover:text-slate-200'
                }`}
              />
              {(!collapsed || isMobile) && <span className="truncate">{item.label}</span>}
              {item.badge && (!collapsed || isMobile) && (
                <span className="ml-auto shrink-0 whitespace-nowrap text-[10px] font-semibold px-2 py-0.5 rounded-md bg-cyan-500/15 text-cyan-300 border border-cyan-500/25">
                  {item.badge}
                </span>
              )}
              {!item.badge && isActive && (!collapsed || isMobile) && (
                <span className="ml-auto h-1.5 w-1.5 rounded-full bg-cyan-400 shadow-[0_0_8px_#22D3EE]" />
              )}
            </button>
          );
        })}
      </nav>

      {(!collapsed || isMobile) && (
        <div className="p-3 m-3 rounded-xl bg-[#172033]/80 border border-slate-700/50 space-y-2">
          <div className="flex items-center justify-between text-[11px]">
            <span className="text-slate-400">AI Engine</span>
            <span className="flex items-center gap-1.5 text-emerald-400 font-medium">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
              Ready
            </span>
          </div>
          <div className="text-xs font-medium text-slate-100 truncate">
            {bestModelName || 'Auto Best Model'}
          </div>
          <div className="text-[11px] text-slate-400 truncate">
            {healthInfo
              ? `${healthInfo.records?.toLocaleString()} records loaded`
              : 'Connecting…'}
          </div>
        </div>
      )}
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#0B1020] ambient-bg text-[#F8FAFC]">
      <motion.aside
        animate={{ width: collapsed ? 76 : 264 }}
        transition={{ duration: 0.22, ease: 'easeInOut' }}
        className="hidden lg:block shrink-0 sticky top-0 h-screen z-30"
      >
        <SidebarContent />
      </motion.aside>

      <AnimatePresence>
        {mobileOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 lg:hidden bg-slate-950/75 backdrop-blur-sm"
            onClick={() => setMobileOpen(false)}
          >
            <motion.div
              initial={{ x: -270 }}
              animate={{ x: 0 }}
              exit={{ x: -270 }}
              transition={{ duration: 0.22 }}
              className="w-64 h-full"
              onClick={(e) => e.stopPropagation()}
            >
              <SidebarContent isMobile />
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-20 h-16 px-4 sm:px-6 lg:px-8 border-b border-slate-800/80 bg-[#0B1020]/80 backdrop-blur-xl flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-2 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800"
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <h1 className="text-base sm:text-lg font-semibold text-white truncate">
              {currentMeta.label}
            </h1>
          </div>

          <div className="flex items-center gap-2.5">
            {activePage !== 'predict-sales' && (
              <button
                onClick={() => onNavigate('predict-sales')}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-semibold bg-[#172033] hover:bg-slate-800 text-cyan-300 border border-cyan-500/35 transition-all"
              >
                <UploadCloud className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Predict Custom Sales</span>
                <span className="sm:hidden">Predict</span>
              </button>
            )}

            <button
              onClick={handleExportPdf}
              disabled={downloadingPdf}
              className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-xl text-xs font-semibold bg-gradient-to-r from-purple-600 to-cyan-500 hover:from-purple-500 hover:to-cyan-400 text-white shadow-glowPurple transition-all disabled:opacity-60"
            >
              <FileDown className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">
                {downloadingPdf ? 'Generating PDF…' : 'Download PDF'}
              </span>
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto">
          <AnimatePresence mode="wait">
            <motion.div
              key={activePage}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.2 }}
            >
              {children}
            </motion.div>
          </AnimatePresence>
        </main>
      </div>
    </div>
  );
}
