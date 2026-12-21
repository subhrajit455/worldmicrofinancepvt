import { httpClient } from '../../shared/services/httpClient.js';
import { usePaySessionStore } from '../store/paySessionStore.js';

let isRegistered = false;

export function registerPayInterceptor() {
  if (isRegistered) {
    return;
  }
  isRegistered = true;

  httpClient.interceptors.response.use(
    (response) => response,
    (error) => {
      const status = error?.response?.status;
      const url = error?.config?.url || '';

      if (status === 401 && url.startsWith('/pay')) {
        usePaySessionStore.getState().clearLoanNumber();
        window.location.replace('/?sessionExpired=1');
      }

      return Promise.reject(error);
    }
  );
}
