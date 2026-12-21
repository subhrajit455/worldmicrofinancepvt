import axios from 'axios';

export const httpClient = axios.create({
  baseURL: '/api',
  withCredentials: true,
  timeout: 30000,
  headers: {
    'Content-Type': 'application/json'
  }
});

httpClient.interceptors.response.use(
  (response) => response,
  (error) => {
    if (!error.response) {
      const offline =
        typeof navigator !== 'undefined' && navigator.onLine === false;
      if (offline) {
        error.message =
          'You appear to be offline. Check your connection and try again.';
      } else if (error.code === 'ECONNABORTED') {
        error.message = 'The request timed out. Please try again.';
      } else if (error.code === 'ERR_NETWORK') {
        error.message =
          'Unable to reach the server. Check your connection and try again.';
      }
    }
    return Promise.reject(error);
  }
);
