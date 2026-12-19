import { httpClient } from '../../shared/services/httpClient.js';

export async function listActivityLogs(params) {
  const res = await httpClient.get('/admin/activity-log', { params });
  return res.data.data;
}
