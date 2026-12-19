import { httpClient } from '../../shared/services/httpClient.js';

export async function listStaff(params) {
  const res = await httpClient.get('/admin/staff', { params });
  return res.data.data;
}

export async function createStaff(payload) {
  const res = await httpClient.post('/admin/staff', payload);
  return res.data.data;
}

export async function updateStaff(id, payload) {
  const res = await httpClient.put(`/admin/staff/${id}`, payload);
  return res.data.data;
}

export async function resetStaffPassword(id) {
  const res = await httpClient.post(`/admin/staff/${id}/reset-password`, {});
  return res.data.data;
}
