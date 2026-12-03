import axios, { AxiosError, InternalAxiosRequestConfig } from 'axios';
import * as SecureStore from 'expo-secure-store';
import { API_BASE_URL, STORAGE_KEYS } from '../constants';
import { logger } from '../utils/logger';
import { reportServerReached, reportServerUnreachable } from '../offline/network';

const api = axios.create({
  baseURL: API_BASE_URL,
  timeout: 30000,
  headers: { 'Content-Type': 'application/json' },
});

let isRefreshing = false;
let failedQueue: Array<{
  resolve: (token: string) => void;
  reject: (error: unknown) => void;
}> = [];

function processQueue(error: unknown, token: string | null) {
  failedQueue.forEach((p) => {
    if (error) p.reject(error);
    else if (token) p.resolve(token);
  });
  failedQueue = [];
}

api.interceptors.request.use(async (config: InternalAxiosRequestConfig) => {
  const token = await SecureStore.getItemAsync(STORAGE_KEYS.ACCESS_TOKEN);
  if (token && config.headers) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

api.interceptors.response.use(
  (response) => {
    reportServerReached();
    logger.api(
      response.config.method?.toUpperCase() || 'GET',
      response.config.url || '',
      response.status,
    );
    return response;
  },
  async (error: AxiosError) => {
    const originalRequest = error.config as InternalAxiosRequestConfig & { _retry?: boolean };

    // Offline mode counts the app as online only while the server answers (offline/network.ts)
    const status = error.response?.status;
    if (!error.response || status === 502 || status === 503 || status === 504) reportServerUnreachable();
    else reportServerReached();

    if (error.response?.status === 401 && !originalRequest._retry) {
      if (isRefreshing) {
        return new Promise((resolve, reject) => {
          failedQueue.push({
            resolve: (token: string) => {
              if (originalRequest.headers) {
                originalRequest.headers.Authorization = `Bearer ${token}`;
              }
              resolve(api(originalRequest));
            },
            reject,
          });
        });
      }

      originalRequest._retry = true;
      isRefreshing = true;

      try {
        const refreshToken = await SecureStore.getItemAsync(STORAGE_KEYS.REFRESH_TOKEN);
        if (!refreshToken) throw new Error('No refresh token');

        const { data } = await axios.post(`${API_BASE_URL}/auth/refresh`, {
          refresh_token: refreshToken,
        });

        const newAccess = data.data.tokens.access_token;
        const newRefresh = data.data.tokens.refresh_token;

        await SecureStore.setItemAsync(STORAGE_KEYS.ACCESS_TOKEN, newAccess);
        await SecureStore.setItemAsync(STORAGE_KEYS.REFRESH_TOKEN, newRefresh);

        processQueue(null, newAccess);

        if (originalRequest.headers) {
          originalRequest.headers.Authorization = `Bearer ${newAccess}`;
        }
        return api(originalRequest);
      } catch (refreshError) {
        processQueue(refreshError, null);
        logger.error('API', 'Token refresh failed');

        // Only a refusal ends the session. A refresh that got no answer (no signal) keeps the
        // tokens, so someone working offline is not signed out and can carry on when back online.
        const refused =
          !(refreshError instanceof AxiosError) || (refreshError.response != null && refreshError.response.status < 500);
        if (refused) {
          await SecureStore.deleteItemAsync(STORAGE_KEYS.ACCESS_TOKEN);
          await SecureStore.deleteItemAsync(STORAGE_KEYS.REFRESH_TOKEN);
          await SecureStore.deleteItemAsync(STORAGE_KEYS.USER);
        }

        return Promise.reject(refreshError);
      } finally {
        isRefreshing = false;
      }
    }

    const url = error.config?.url || '';
    const method = error.config?.method?.toUpperCase() || '';
    logger.error('API', `${method} ${url} failed`, { status: error.response?.status });

    return Promise.reject(error);
  },
);

export default api;
