const API_BASE = import.meta.env.VITE_API_URL || '';

async function request(path, options = {}) {
  const url = `${API_BASE}${path}`;
  const method = (options.method || 'GET').toUpperCase();
  const maxAttempts = method === 'GET' ? 4 : 1;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      const res = await fetch(url, {
        headers: {
          'Content-Type': 'application/json',
          ...(options.headers || {}),
        },
        ...options,
      });

      if (!res.ok) {
        if (attempt < maxAttempts && res.status >= 500) {
          await new Promise((r) => setTimeout(r, 1500));
          continue;
        }
        let detail = `Request failed (${res.status})`;
        try {
          const errBody = await res.json();
          detail = errBody.detail || errBody.message || detail;
        } catch {
          // ignore non-json error body
        }
        throw new Error(detail);
      }
      return res.json();
    } catch (err) {
      if (attempt < maxAttempts && (err.name === 'TypeError' || /failed \(5\d\d\)/i.test(err.message))) {
        await new Promise((r) => setTimeout(r, 1500));
        continue;
      }
      throw err;
    }
  }
}

function toQuery(params = {}) {
  const sp = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== '' && v !== 'All') {
      sp.set(k, String(v));
    }
  });
  const str = sp.toString();
  return str ? `?${str}` : '';
}

export const api = {
  getHealth: () => request('/api/health'),
  getOverview: (filters = {}) => request(`/api/overview${toQuery(filters)}`),
  getDatasetInfo: () => request('/api/dataset/info'),
  getDatasetRecords: (params = {}) => request(`/api/dataset/records${toQuery(params)}`),
  getSalesTrends: (filters = {}) => request(`/api/sales/trends${toQuery(filters)}`),
  getRegionalSales: (filters = {}) => request(`/api/sales/regional${toQuery(filters)}`),
  getProductSales: (filters = {}) => request(`/api/sales/products${toQuery(filters)}`),
  trainModels: (payload = {}) =>
    request('/api/forecast/train', { method: 'POST', body: JSON.stringify(payload) }),
  predictForecast: (payload = {}) =>
    request('/api/forecast/predict', { method: 'POST', body: JSON.stringify(payload) }),
  getModelPerformance: (filters = {}) => request(`/api/models/performance${toQuery(filters)}`),
  getInsights: () => request('/api/insights'),
  runSimulator: (payload = {}) =>
    request('/api/simulator/run', { method: 'POST', body: JSON.stringify(payload) }),
  getSettings: () => request('/api/settings'),
  updateSettings: (payload = {}) =>
    request('/api/settings', { method: 'POST', body: JSON.stringify(payload) }),

  inspectCustomCsv: async (file) => {
    const formData = new FormData();
    formData.append('file', file);
    const res = await fetch(`${API_BASE}/api/custom-forecast/inspect-csv`, {
      method: 'POST',
      body: formData,
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.detail || `CSV inspection failed (${res.status})`);
    }
    return res.json();
  },

  predictCustomCsv: async ({ file, dateColumn, salesColumn, horizon, modelId }) => {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('date_column', dateColumn);
    formData.append('sales_column', salesColumn);
    formData.append('horizon', String(horizon));
    formData.append('model_id', modelId || 'auto');
    const res = await fetch(`${API_BASE}/api/custom-forecast/predict-csv`, {
      method: 'POST',
      body: formData,
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.detail || `Custom CSV forecast failed (${res.status})`);
    }
    return res.json();
  },

  predictCustomValues: (payload = {}) =>
    request('/api/custom-forecast/predict-values', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getSampleCsvUrl: () => `${API_BASE}/api/custom-forecast/sample-csv`,

  getExportPredictionsUrl: (params = {}) => `${API_BASE}/api/export/predictions.csv${toQuery(params)}`,
  getExportModelsUrl: () => `${API_BASE}/api/export/models.csv`,
  getExportDatasetUrl: (params = {}) => `${API_BASE}/api/export/dataset.csv${toQuery(params)}`,
  getExportPdfReportUrl: (params = {}) => `${API_BASE}/api/export/report.pdf${toQuery(params)}`,
};

export async function downloadFileFromUrl(url, fallbackFilename) {
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Export failed (${res.status})`);
  }
  const blob = await res.blob();
  const disposition = res.headers.get('content-disposition') || '';
  const match = disposition.match(/filename="?([^"]+)"?/i);
  const filename = match ? match[1] : fallbackFilename;

  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(objectUrl);
}
