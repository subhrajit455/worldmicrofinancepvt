import { httpClient } from '../../shared/services/httpClient.js';
import { downloadBlob } from '../../shared/utils/download.js';

export async function exportReport(params) {
  const period = params.month || `${params.from}_to_${params.to}`;
  const fallback = `${params.type}-${period}.${params.format}`;
  return downloadBlob(
    () =>
      httpClient.get('/admin/reports/export', {
        params,
        responseType: 'blob',
        timeout: 60000
      }),
    fallback
  );
}
