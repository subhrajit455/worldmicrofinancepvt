import { httpClient } from '../../shared/services/httpClient.js';

export async function listCustomers(params, options = {}) {
  const res = await httpClient.get('/admin/customers', {
    params,
    signal: options.signal
  });
  return res.data.data;
}

export async function getCustomer(id) {
  const res = await httpClient.get(`/admin/customers/${id}`);
  return res.data.data;
}

export async function getCustomerBreakdown(id) {
  const res = await httpClient.get(`/admin/customers/${id}/breakdown`);
  return res.data.data;
}

export async function createCustomer(payload) {
  const res = await httpClient.post('/admin/customers', payload);
  return res.data.data;
}

export async function updateCustomer(id, payload) {
  const res = await httpClient.put(`/admin/customers/${id}`, payload);
  return res.data.data;
}

function buildUploadRequestConfig(params) {
  return {
    params,
    timeout: 60000,
    transformRequest: [
      (data, headers) => {
        if (headers && typeof headers.delete === 'function') {
          headers.delete('Content-Type');
        } else if (headers) {
          delete headers['Content-Type'];
        }
        return data;
      }
    ]
  };
}

export async function uploadDryRun(file) {
  const formData = new FormData();
  formData.append('file', file);
  const res = await httpClient.post(
    '/admin/customers/bulk-upload',
    formData,
    buildUploadRequestConfig({ dryRun: 'true' })
  );
  return res.data.data;
}

export async function uploadImport(file) {
  const formData = new FormData();
  formData.append('file', file);
  const res = await httpClient.post(
    '/admin/customers/bulk-upload',
    formData,
    buildUploadRequestConfig()
  );
  return res.data.data;
}

export async function downloadTemplate() {
  const res = await httpClient.get('/admin/customers/bulk-upload/template', {
    responseType: 'blob'
  });
  const url = URL.createObjectURL(res.data);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'customer-template.xlsx';
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
