import { httpClient } from '../../shared/services/httpClient.js';

export async function getSettings() {
  const res = await httpClient.get('/admin/charges/settings');
  return res.data.data;
}

export async function updateSettings(payload) {
  const res = await httpClient.put('/admin/charges/settings', payload);
  return res.data.data;
}

export async function previewCharge(payload, options = {}) {
  const res = await httpClient.post('/admin/charges/preview', payload, {
    signal: options.signal
  });
  return res.data.data;
}

export async function adjustCharge(payload) {
  const res = await httpClient.post('/admin/charges/adjust', payload);
  return res.data.data;
}

export async function removeAdjustment(payload) {
  const res = await httpClient.post('/admin/charges/adjust/remove', payload);
  return res.data.data;
}
