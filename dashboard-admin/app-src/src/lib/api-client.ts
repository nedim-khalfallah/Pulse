/**
 * VetraGuard API Client
 * Centralized HTTP client for backend communication
 */

import axios, { AxiosInstance, AxiosError, InternalAxiosRequestConfig } from 'axios';

export function getRawApiUrl(): string {
    if (typeof window !== 'undefined') {
        const { hostname, origin, port } = window.location;
        if ((hostname === 'localhost' || hostname === '127.0.0.1') && port === '3000') {
            return 'http://localhost:3001';
        }
        return origin;
    }
    return process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';
}

export function getApiUrl(): string {
    const raw = getRawApiUrl();
    return raw.endsWith('/api/v1') ? raw : `${raw}/api/v1`;
}

const API_TIMEOUT = parseInt(process.env.NEXT_PUBLIC_API_TIMEOUT || '10000', 10);

// Token storage keys
const TOKEN_KEY = 'pulse_token';
const USER_KEY = 'pulse_user';

/**
 * Create axios instance with default configuration
 */
const apiClient: AxiosInstance = axios.create({
    baseURL: getApiUrl(),
    timeout: API_TIMEOUT,
    headers: {
        'Content-Type': 'application/json',
    },
});

/**
 * Request interceptor - attach JWT token to requests
 */
apiClient.interceptors.request.use(
    (config: InternalAxiosRequestConfig) => {
        config.baseURL = getApiUrl();
        const token = getToken();
        if (token && config.headers) {
            config.headers.Authorization = `Bearer ${token}`;
        }
        return config;
    },
    (error: AxiosError) => {
        return Promise.reject(error);
    }
);

/**
 * Response interceptor - handle errors globally
 * Includes automatic retry with exponential backoff for 429 rate-limit responses.
 */
const MAX_RETRIES = 3;

apiClient.interceptors.response.use(
    (response) => {
        return response;
    },
    async (error: AxiosError) => {
        const config = error.config as InternalAxiosRequestConfig & { _retryCount?: number };

        // ── 429 Too Many Requests: retry with backoff ──────────────────────
        if (error.response?.status === 429 && config) {
            config._retryCount = config._retryCount ?? 0;

            if (config._retryCount < MAX_RETRIES) {
                config._retryCount += 1;

                // Honour Retry-After header if present, otherwise exponential backoff
                const retryAfterHeader = error.response.headers?.['retry-after'];
                const waitMs = retryAfterHeader
                    ? parseInt(retryAfterHeader, 10) * 1000
                    : Math.pow(2, config._retryCount) * 500; // 1s, 2s, 4s

                await new Promise((resolve) => setTimeout(resolve, waitMs));
                return apiClient(config);
            }
        }

        // ── 401 Unauthorized: clear auth and redirect ─────────────────────
        if (error.response?.status === 401) {
            if (typeof window !== 'undefined') {
                try {
                    localStorage.setItem('pulse_last_logout_reason', JSON.stringify({
                        url: error.config?.url,
                        method: error.config?.method,
                        status: error.response?.status,
                        data: error.response?.data,
                        timestamp: new Date().toISOString()
                    }));
                } catch (e) {
                    console.error('Failed to save logout reason to localStorage', e);
                }
            }
            clearAuth();
            if (typeof window !== 'undefined' && !error.config?.url?.endsWith('/auth/login')) {
                window.location.href = '/login';
            }
        }

        // ── Network errors ────────────────────────────────────────────────
        if (!error.response) {
            console.error('Network error:', error.message);
        }

        return Promise.reject(error);
    }
);

/**
 * Token management functions
 */
export function getToken(): string | null {
    if (typeof window === 'undefined') return null;
    return localStorage.getItem(TOKEN_KEY);
}

export function setToken(token: string): void {
    if (typeof window === 'undefined') return;
    localStorage.setItem(TOKEN_KEY, token);
}

export function clearToken(): void {
    if (typeof window === 'undefined') return;
    localStorage.removeItem(TOKEN_KEY);
}

/**
 * User management functions
 */
export function getUser(): any | null {
    if (typeof window === 'undefined') return null;
    const userStr = localStorage.getItem(USER_KEY);
    if (!userStr || userStr === 'undefined' || userStr === 'null') return null;
    try {
        return JSON.parse(userStr);
    } catch (error) {
        console.error('Failed to parse user from localStorage:', error);
        localStorage.removeItem(USER_KEY);
        return null;
    }
}

export function setUser(user: any): void {
    if (typeof window === 'undefined') return;
    localStorage.setItem(USER_KEY, JSON.stringify(user));
}

export function clearUser(): void {
    if (typeof window === 'undefined') return;
    localStorage.removeItem(USER_KEY);
}

/**
 * Clear all authentication data
 */
export function clearAuth(): void {
    clearToken();
    clearUser();
}

/**
 * Check if user is authenticated
 */
export function isAuthenticated(): boolean {
    return !!getToken();
}

export default apiClient;
