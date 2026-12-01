export const API_BASE = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/+$/, '');

export class ApiClientError extends Error {
  status: number;
  code: string;
  details: Array<{ field?: string; issue?: string }>;

  constructor(status: number, code: string, message: string, details: Array<{ field?: string; issue?: string }> = []) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

let unauthorizedHandler: (() => void) | null = null;
export function setUnauthorizedHandler(fn: () => void) {
  unauthorizedHandler = fn;
}

export async function apiRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = localStorage.getItem('hydroroot_token');
  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), 15000);

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string> | undefined),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  try {
    const res = await fetch(`${API_BASE}${path}`, {
      ...options,
      headers,
      signal: options.signal || controller.signal,
    });

    if (res.status === 401 && unauthorizedHandler && !path.includes('/auth/login')) {
      unauthorizedHandler();
    }

    const text = await res.text();
    const data = text ? JSON.parse(text) : {};

    if (!res.ok) {
      const errObj = data?.error || {};
      throw new ApiClientError(
        res.status,
        errObj.code || 'API_ERROR',
        errObj.message || `Request failed (${res.status})`,
        errObj.details || []
      );
    }

    return data as T;
  } catch (err) {
    if (err instanceof ApiClientError) throw err;
    if ((err as Error).name === 'AbortError') {
      throw new ApiClientError(408, 'TIMEOUT', 'Request timed out. Please check backend connection.');
    }
    throw new ApiClientError(0, 'NETWORK_ERROR', 'Unable to reach backend API server.');
  } finally {
    window.clearTimeout(timeoutId);
  }
}

