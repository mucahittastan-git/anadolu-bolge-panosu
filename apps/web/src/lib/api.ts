const BASE = import.meta.env.VITE_API_URL ?? '';

export class ApiError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

let onUnauthorized: (() => void) | undefined;
/** Oturum düştüğünde (401) çağrılacak işlev */
export const setUnauthorizedHandler = (fn: () => void) => { onUnauthorized = fn; };

export async function api<T>(path: string, init: RequestInit & { json?: unknown } = {}): Promise<T> {
  const { json, headers, ...rest } = init;
  if (import.meta.env.VITE_DEMO === '1') {
    const { demoApi } = await import('./demo');
    return demoApi<T>(path, init.method ?? 'GET', json);
  }
  const res = await fetch(BASE + '/api' + path, {
    credentials: 'include',
    ...rest,
    headers: { ...(json !== undefined ? { 'content-type': 'application/json' } : {}), ...headers },
    body: json !== undefined ? JSON.stringify(json) : init.body,
  });
  if (res.status === 204) return undefined as T;
  const data = await res.json().catch(() => null);
  if (res.status === 401 && path !== '/auth/me' && path !== '/auth/login' && !path.startsWith('/kurye/')) onUnauthorized?.();
  if (!res.ok) throw new ApiError(res.status, (data as { error?: string } | null)?.error ?? `İstek başarısız (${res.status})`);
  return data as T;
}

export const apiUrl = (path: string) => BASE + '/api' + path;
