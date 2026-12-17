import axios, { type AxiosError, type AxiosInstance, type InternalAxiosRequestConfig } from 'axios';
import { getAccessToken, readStoredAccessToken, useAuthStore } from '@/stores/auth.store';
import type { ApiFailure, AuthUser } from '@/types/api';

export class ApiRequestError extends Error {
  readonly status: number;
  readonly errors: { field: string; message: string }[];
  readonly isNetworkError: boolean;

  constructor(message: string, status: number, errors: { field: string; message: string }[] = [], isNetworkError = false) {
    super(message);
    this.name = 'ApiRequestError';
    this.status = status;
    this.errors = errors;
    this.isNetworkError = isNetworkError;
  }
}

const BASE_URL = import.meta.env.VITE_API_URL ?? '/api/v1';

/** Turns an API path such as `/branding/companies/:id/logo?v=…` into a URL the browser can load. */
export function apiAssetUrl(path: string | null | undefined): string | null {
  return path ? `${BASE_URL}${path}` : null;
}

export const api: AxiosInstance = axios.create({
  baseURL: BASE_URL,
  withCredentials: true,
  timeout: 30_000,
  headers: { 'Content-Type': 'application/json' },
});

/**
 * Calls that must never trigger a token refresh: the refresh itself, signing in
 * and out, and changing the password (which answers a wrong current password
 * with 401). Every other call, `/auth/me` included, refreshes on a 401.
 */
const NO_REFRESH_PATHS = ['/auth/login', '/auth/refresh', '/auth/logout', '/auth/change-password'];

function skipsRefresh(url: string | undefined): boolean {
  return NO_REFRESH_PATHS.some((path) => url?.includes(path));
}

/** When the access token expires (ms since epoch), read from its own `exp` claim. */
function tokenExpiry(token: string): number | null {
  try {
    const part = token.split('.')[1];
    if (!part) return null;
    const payload = JSON.parse(atob(part.replace(/-/g, '+').replace(/_/g, '/'))) as { exp?: number };
    return typeof payload.exp === 'number' ? payload.exp * 1000 : null;
  } catch {
    return null;
  }
}

/** Refresh this long before the access token runs out. */
const REFRESH_AHEAD_MS = 60_000;

function expiresWithin(token: string, ms: number): boolean {
  const expiry = tokenExpiry(token);
  return expiry !== null && expiry - Date.now() < ms;
}

interface RefreshPayload {
  user: AuthUser;
  tokens: { accessToken: string; expiresIn: number };
}

/**
 * Only one tab refreshes at a time. The refresh cookie rotates on every use, so
 * two tabs sending the same cookie at once looks like a stolen token to the
 * server. Browsers without Web Locks rely on the server's short grace window.
 */
function withRefreshLock<T>(task: () => Promise<T>): Promise<T> {
  const locks = typeof navigator !== 'undefined' ? navigator.locks : undefined;
  return locks ? (locks.request('superlink-hrms.auth-refresh', task) as Promise<T>) : task();
}

let refreshing: Promise<string | null> | null = null;

/**
 * Gets a new access token. Resolves to null only when the server has ended the
 * session (the user is then signed out). A network error, a timeout, rate
 * limiting or a server error rejects instead and keeps the user signed in, so a
 * brief outage never logs anyone out.
 */
function refreshAccessToken(staleToken: string | null): Promise<string | null> {
  refreshing ??= withRefreshLock(async () => {
    // Another tab may have refreshed while this one waited for the lock.
    const stored = readStoredAccessToken();
    if (stored && stored !== staleToken && !expiresWithin(stored, REFRESH_AHEAD_MS)) {
      useAuthStore.getState().hydrate();
      return stored;
    }

    try {
      const response = await axios.post<{ data: RefreshPayload }>(
        `${BASE_URL}/auth/refresh`,
        {},
        { withCredentials: true, timeout: 15_000 },
      );
      const session = response.data.data;
      useAuthStore.getState().setSession({ user: session.user, accessToken: session.tokens.accessToken });
      return session.tokens.accessToken;
    } catch (error) {
      const status = axios.isAxiosError(error) ? error.response?.status : undefined;
      if (status === 401 || status === 403) {
        useAuthStore.getState().clear();
        return null;
      }
      throw await toApiError(error);
    }
  }).finally(() => {
    refreshing = null;
  });
  return refreshing;
}

api.interceptors.request.use(async (config: InternalAxiosRequestConfig) => {
  let token = getAccessToken();
  // Don't send a token that is about to expire: renew it first.
  if (token && !skipsRefresh(config.url) && expiresWithin(token, 10_000)) {
    token = (await refreshAccessToken(token).catch(() => token)) ?? null;
  }
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

api.interceptors.response.use(
  (response) => response,
  async (error: AxiosError<ApiFailure>) => {
    const original = error.config as (InternalAxiosRequestConfig & { _retried?: boolean }) | undefined;
    const status = error.response?.status;

    if (status === 401 && original && !original._retried && !skipsRefresh(original.url)) {
      original._retried = true;
      const sent = String(original.headers.Authorization ?? '').replace(/^Bearer /, '') || null;
      // A transient refresh failure rejects with its own error (not this 401), so nothing signs the user out.
      const token = await refreshAccessToken(sent);
      if (token) {
        original.headers.Authorization = `Bearer ${token}`;
        return api.request(original);
      }
    }

    return Promise.reject(await toApiError(error));
  },
);

let refreshTimer: ReturnType<typeof setTimeout> | undefined;

/** Renews the token shortly before it expires, so idle tabs never wake up holding a dead one. */
function scheduleRefresh(token: string | null): void {
  clearTimeout(refreshTimer);
  if (!token) return;
  const expiry = tokenExpiry(token);
  if (expiry === null) return;
  const delay = Math.max(0, expiry - Date.now() - REFRESH_AHEAD_MS);
  refreshTimer = setTimeout(() => {
    // A failure here is retried on the next request, so it is safe to ignore.
    refreshAccessToken(token).catch(() => undefined);
  }, delay);
}

if (typeof window !== 'undefined') {
  scheduleRefresh(getAccessToken());
  useAuthStore.subscribe((state, previous) => {
    if (state.accessToken !== previous.accessToken) scheduleRefresh(state.accessToken);
  });
  // Timers are throttled while a laptop sleeps or a tab is in the background.
  document.addEventListener('visibilitychange', () => {
    const token = getAccessToken();
    if (document.visibilityState === 'visible' && token && expiresWithin(token, REFRESH_AHEAD_MS)) {
      refreshAccessToken(token).catch(() => undefined);
    }
  });
}

/**
 * A failed download returns its JSON error inside a Blob, so that must be
 * unwrapped before the shared error mapping can read the message.
 */
async function toApiError(error: unknown): Promise<ApiRequestError> {
  if (axios.isAxiosError(error)) {
    const axiosError = error as AxiosError<unknown>;
    const response = axiosError.response;
    if (response?.data instanceof Blob) {
      const text = await response.data.text().catch(() => '');
      try {
        response.data = text ? (JSON.parse(text) as unknown) : null;
      } catch {
        response.data = null;
      }
    }
  }
  return normalizeError(error);
}

export function toMessage(error: unknown): string {
  return normalizeError(error).message;
}

/** Drops empty query values so filters are never sent as blank strings. */
export function cleanQuery<T extends object>(params: T): Record<string, string | number | boolean> {
  const cleaned: Record<string, string | number | boolean> = {};

  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === '') continue;
    cleaned[key] = value as string | number | boolean;
  }

  return cleaned;
}

export function normalizeError(error: unknown): ApiRequestError {
  if (error instanceof ApiRequestError) return error;

  if (axios.isAxiosError(error)) {
    const axiosError = error as AxiosError<ApiFailure>;
    const status = axiosError.response?.status ?? 0;
    const body = axiosError.response?.data;

    if (!axiosError.response) {
      return new ApiRequestError('Cannot reach the server. Check your connection and try again.', 0, [], true);
    }

    return new ApiRequestError(
      body?.message ?? axiosError.message ?? 'Request failed',
      status,
      body?.errors ?? [],
    );
  }

  if (error instanceof Error) return new ApiRequestError(error.message, 500);

  return new ApiRequestError('Something went wrong', 500);
}
