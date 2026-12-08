import type { FieldErrors } from '../../shared/types';

export class ApiError extends Error {
  constructor(message: string, public status: number, public fieldErrors: FieldErrors = {}) {
    super(message);
  }
}

/** An API client with its own sign-in token. The HR app and the applicant portal each have one,
 *  so signing in to one never signs you in to the other. */
export function createClient(tokenKey: string, prefix: string) {
  let onUnauthorised: () => void = () => {};

  const getToken = (): string | null => {
    try { return sessionStorage.getItem(tokenKey); } catch { return null; }
  };
  const setToken = (token: string | null) => {
    try {
      if (token) sessionStorage.setItem(tokenKey, token);
      else sessionStorage.removeItem(tokenKey);
    } catch { /* storage unavailable: the session lasts until reload */ }
  };

  async function request<T>(method: string, url: string, body?: unknown): Promise<T> {
    const token = getToken();
    let res: Response;
    try {
      res = await fetch(`${prefix}${url}`, {
        method,
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    } catch {
      throw new ApiError('Cannot reach the Resume Filter server. Check the network connection and try again.', 0);
    }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      if (res.status === 401 && token) onUnauthorised();
      throw new ApiError(data.message ?? 'Something went wrong.', res.status, data.fieldErrors ?? {});
    }
    return data as T;
  }

  return {
    getToken,
    setToken,
    setUnauthorisedHandler: (fn: () => void) => { onUnauthorised = fn; },
    api: {
      get: <T>(url: string) => request<T>('GET', url),
      post: <T>(url: string, body?: unknown) => request<T>('POST', url, body ?? {}),
      put: <T>(url: string, body: unknown) => request<T>('PUT', url, body),
      del: <T>(url: string) => request<T>('DELETE', url),
    },
  };
}

const hr = createClient('rfs.token', '/api');
export const { api, getToken, setToken, setUnauthorisedHandler } = hr;

/** Downloads a CSV export; the auth header means a plain link cannot be used. */
export async function downloadCsv(url: string): Promise<void> {
  const res = await fetch(`/api${url}`, { headers: { Authorization: `Bearer ${getToken()}` } });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new ApiError(data.message ?? 'The export failed.', res.status);
  }
  const name = /filename="([^"]+)"/.exec(res.headers.get('Content-Disposition') ?? '')?.[1] ?? 'export.csv';
  const href = URL.createObjectURL(await res.blob());
  const a = Object.assign(document.createElement('a'), { href, download: name });
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(href), 1000);
}

export function qs(params: Record<string, string | number | boolean | undefined | null>): string {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== '') p.set(k, String(v));
  const s = p.toString();
  return s ? `?${s}` : '';
}
