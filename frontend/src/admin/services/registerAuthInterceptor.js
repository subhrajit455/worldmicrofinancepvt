import { httpClient } from '../../shared/services/httpClient.js';
import { useAuthStore } from '../store/authStore.js';

let isRegistered = false;
let navigateHandler = null;

export function setAuthNavigator(fn) {
  navigateHandler = fn;
}

export function registerAuthInterceptor() {
  if (isRegistered) {
    return;
  }
  isRegistered = true;

  httpClient.interceptors.response.use(
    (response) => response,
    (error) => {
      const status = error?.response?.status;
      const url = error?.config?.url || '';

      const isAuthProbeOrLogin =
        url.includes('/admin/auth/me') ||
        url.includes('/admin/auth/login') ||
        url.includes('/admin/auth/2fa/verify');

      if (status === 401 && url.startsWith('/admin') && !isAuthProbeOrLogin) {
        useAuthStore.getState().clearAuth();
        const currentPath = window.location.pathname + window.location.search;
        if (window.location.pathname !== '/admin/login' && navigateHandler) {
          navigateHandler('/admin/login', {
            replace: true,
            state: { from: currentPath }
          });
        }
      }

      return Promise.reject(error);
    }
  );
}
