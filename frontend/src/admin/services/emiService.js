import { httpClient } from '../../shared/services/httpClient.js';

export async function listEmis(params, options = {}) {
  const res = await httpClient.get('/admin/emis', {
    params,
    signal: options.signal
  });
  return res.data.data;
}

export async function listAwaitingUpdate(params, options = {}) {
  const res = await httpClient.get('/admin/emis/awaiting-update', {
    params,
    signal: options.signal
  });
  return res.data.data;
}

export async function generateEmis(month) {
  const res = await httpClient.post('/admin/emis/generate', { month });
  return res.data.data;
}

export async function updateEmiStatus(id, payload) {
  const res = await httpClient.put(`/admin/emis/${id}/status`, payload);
  return res.data.data;
}

export async function bulkUpdateEmiStatus(payload) {
  const res = await httpClient.put('/admin/emis/bulk-status', payload);
  return res.data.data;
}
