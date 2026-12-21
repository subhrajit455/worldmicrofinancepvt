import { httpClient } from '../../shared/services/httpClient.js';
import { downloadBlob } from '../../shared/utils/download.js';

export async function lookupLoan(loanNumber) {
  const res = await httpClient.post('/pay/lookup', { loanNumber });
  return res.data.data;
}

export async function verifyOtp(loanNumber, otp) {
  const res = await httpClient.post('/pay/verify-otp', { loanNumber, otp });
  return res.data.data;
}

export async function resendOtp(loanNumber) {
  const res = await httpClient.post('/pay/resend-otp', { loanNumber });
  return res.data.data;
}

export async function getSummary() {
  const res = await httpClient.get('/pay/summary');
  return res.data.data;
}

export async function logout() {
  const res = await httpClient.post('/pay/logout', {});
  return res.data.data;
}

export async function createOrder(expectedTotal) {
  const res = await httpClient.post('/pay/create-order', {
    expectedTotal
  });
  return res.data.data;
}

export async function getStatus(orderId) {
  const res = await httpClient.get(`/pay/status/${encodeURIComponent(orderId)}`);
  return res.data.data;
}

export async function downloadReceipt(paymentId, receiptNo) {
  const fallback = receiptNo ? `receipt-${receiptNo}.pdf` : 'receipt.pdf';
  return downloadBlob(
    () =>
      httpClient.get(`/pay/receipt/${encodeURIComponent(paymentId)}`, {
        responseType: 'blob',
        timeout: 60000
      }),
    fallback
  );
}
