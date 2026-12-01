import React from 'react';
import { formatCurrency, formatNumber } from '../../utils/formatters';

export default function ChartTooltip({
  active,
  payload,
  label,
  valueFormatter,
  currencyKeys = ['sales', 'profit', 'actual', 'predicted', 'actual_sales', 'forecast_sales', 'baseline_revenue', 'simulated_revenue', 'baseline_profit', 'simulated_profit', 'aov', 'ci_lower', 'ci_upper', 'ma_3', 'ma_6', 'sarima', 'holt_winters', 'random_forest', 'xgboost', 'seasonal_naive', 'naive'],
}) {
  if (!active || !payload || !payload.length) return null;

  return (
    <div className="rounded-xl bg-[#0F172A]/95 backdrop-blur-md border border-slate-700/80 px-3.5 py-2.5 shadow-xl text-xs min-w-[175px]">
      {label !== undefined && label !== null && (
        <div className="font-semibold text-slate-100 pb-1.5 mb-1.5 border-b border-slate-800">
          {label}
        </div>
      )}
      <div className="space-y-1">
        {payload.map((entry, idx) => {
          if (entry.value === null || entry.value === undefined) return null;
          const key = String(entry.dataKey || entry.name || '').toLowerCase();
          let formatted;
          if (valueFormatter) {
            formatted = valueFormatter(entry.value, entry.name, entry.dataKey);
          } else if (key.includes('pct') || key.includes('discount') || key.includes('margin') || key.includes('mape')) {
            formatted = `${Number(entry.value).toFixed(2)}%`;
          } else if (key === 'quantity' || key === 'orders' || key === 'transactions') {
            formatted = formatNumber(entry.value, 0);
          } else if (currencyKeys.some((ck) => key.includes(ck)) || /^\d{4}$/.test(key)) {
            formatted = formatCurrency(entry.value, 2);
          } else {
            formatted = formatNumber(entry.value, 2);
          }

          return (
            <div key={`${entry.dataKey}-${idx}`} className="flex items-center justify-between gap-4">
              <span className="flex items-center gap-1.5 text-slate-300">
                <span
                  className="inline-block w-2 h-2 rounded-full"
                  style={{ backgroundColor: entry.color || '#8B5CF6' }}
                />
                {entry.name}
              </span>
              <span className="font-medium text-white tabular-nums">{formatted}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
