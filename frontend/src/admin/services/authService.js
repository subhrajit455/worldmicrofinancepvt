import { httpClient } from '../../shared/services/httpClient.js';

export function getApiErrorMessage(err, fallback = 'Something went wrong. Please try again.') {
  if (err?.response?.data?.error?.message) {
    return err.response.data.error.message;
  }
  if (!err?.response && err?.message) {
    return err.message;
  }
  return fallback;
}

export async function login({ email, password }) {
  const res = await httpClient.post('/admin/auth/login', { email, password });
  return res.data.data;
}

export async function verifyTwoFactor({ code }) {
  const res = await httpClient.post('/admin/auth/2fa/verify', { code });
  return res.data.data;
}

export async function logout() {
  const res = await httpClient.post('/admin/auth/logout', {});
  return res.data.data;
}

export async function getMe() {
  const res = await httpClient.get('/admin/auth/me');
  return res.data.data;
}

export async function changePassword({ currentPassword, newPassword }) {
  const res = await httpClient.post('/admin/auth/change-password', {
    currentPassword,
    newPassword
  });
  return res.data.data;
}

export async function setupTwoFactor() {
  const res = await httpClient.post('/admin/auth/2fa/setup', {});
  return res.data.data;
}

export async function enableTwoFactor({ code }) {
  const res = await httpClient.post('/admin/auth/2fa/enable', { code });
  return res.data.data;
}

export async function disableTwoFactor({ password, code }) {
  const res = await httpClient.post('/admin/auth/2fa/disable', { password, code });
  return res.data.data;
}
