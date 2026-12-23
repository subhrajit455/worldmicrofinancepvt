import { httpClient } from '../../shared/services/httpClient.js';

export async function getDashboardSummary(month, options = {}) {
  const res = await httpClient.get('/admin/dashboard/summary', {
    params: month ? { month } : undefined,
    ...options
  });
  return res.data.data;
}
