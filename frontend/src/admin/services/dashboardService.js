import { httpClient } from '../../shared/services/httpClient.js';

export async function getDashboardSummary(month) {
  const res = await httpClient.get('/admin/dashboard/summary', {
    params: month ? { month } : undefined
  });
  return res.data.data;
}
