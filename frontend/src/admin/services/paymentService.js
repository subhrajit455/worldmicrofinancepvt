import { httpClient } from '../../shared/services/httpClient.js';
import { downloadBlob } from '../../shared/utils/download.js';

export async function listPayments(params) {
  const res = await httpClient.get('/admin/payments', { params });
  return res.data.data;
}

export async function getPayment(id) {
  const res = await httpClient.get(`/admin/payments/${id}`);
  return res.data.data;
}

export async function downloadReceipt(id, receiptNo) {
  const fallback = receiptNo ? `receipt-${receiptNo}.pdf` : 'receipt.pdf';
  return downloadBlob(
    () =>
      httpClient.get(`/admin/payments/${id}/receipt`, {
        responseType: 'blob',
        timeout: 60000
      }),
    fallback
  );
}

export async function resendReceipt(id) {
  const res = await httpClient.post(`/admin/payments/${id}/resend-receipt`);
  return res.data.data;
}

export async function resolveReview(id, note) {
  const res = await httpClient.put(`/admin/payments/${id}/review`, { note });
  return res.data.data;
}
