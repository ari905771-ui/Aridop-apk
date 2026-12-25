export const DEFAULT_CLOUD_API_BASE =
  'https://ais-pre-j52uckpvcs7vt7pvwyofhd-454532104263.asia-northeast1.run.app';
export const DEV_CLOUD_API_BASE =
  'https://ais-dev-j52uckpvcs7vt7pvwyofhd-454532104263.asia-northeast1.run.app';

const API_BASE_STORAGE_KEY = 'aridop_api_base_url_v1';
let cachedWorkingApiBase: string | null = null;

declare global {
  interface Window {
    Capacitor?: {
      isNativePlatform?: () => boolean;
      getPlatform?: () => string;
    };
  }
}

export function isApkRuntime(): boolean {
  if (typeof window === 'undefined') return false;
  if (window.Capacitor?.isNativePlatform?.()) return true;

  const { protocol, hostname, port } = window.location;
  if (protocol === 'capacitor:' || protocol === 'file:' || protocol === 'ionic:') {
    return true;
  }
  if (hostname === 'appassets.androidplatform.net') {
    return true;
  }

  // Capacitor / AppMint local WebView bundles serve from localhost without Vite dev port
  if (hostname === 'localhost' && (!port || port === '80' || port === '443')) {
    return true;
  }

  // Hosted HTTPS web pages (even inside Android Chrome/WebView) should NOT be treated as packaged APK
  if (
    protocol === 'https:' &&
    hostname &&
    hostname !== 'localhost' &&
    hostname !== '127.0.0.1'
  ) {
    return false;
  }

  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  return /Android/i.test(ua) && /\bwv\b/i.test(ua);
}

export function getStoredApiBaseUrl(): string {
  try {
    const raw = localStorage.getItem(API_BASE_STORAGE_KEY) ?? '';
    return raw.trim().replace(/\/+$/, '');
  } catch {
    return '';
  }
}

export function setStoredApiBaseUrl(url: string): void {
  cachedWorkingApiBase = null;
  try {
    const cleaned = url.trim().replace(/\/+$/, '');
    if (!cleaned) {
      localStorage.removeItem(API_BASE_STORAGE_KEY);
    } else {
      localStorage.setItem(API_BASE_STORAGE_KEY, cleaned);
    }
  } catch {
    // Ignore storage error
  }
}

export function getApiBaseUrl(): string {
  const override = getStoredApiBaseUrl();
  if (override) return override;

  const envUrl =
    typeof import.meta !== 'undefined' && import.meta.env?.VITE_API_BASE_URL
      ? String(import.meta.env.VITE_API_BASE_URL).trim().replace(/\/+$/, '')
      : '';
  if (envUrl) return envUrl;

  return isApkRuntime() ? DEFAULT_CLOUD_API_BASE : '';
}

export function getHostedWebAppUrl(): string {
  if (typeof window !== 'undefined') {
    const { protocol, hostname, origin } = window.location;
    if (
      protocol === 'https:' &&
      hostname &&
      hostname !== 'localhost' &&
      hostname !== '127.0.0.1' &&
      hostname !== 'appassets.androidplatform.net'
    ) {
      return origin;
    }
  }
  return getApiBaseUrl() || DEFAULT_CLOUD_API_BASE;
}

export function resolveApiUrl(path: string): string {
  if (/^https?:\/\//i.test(path)) return path;
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  const base = cachedWorkingApiBase !== null ? cachedWorkingApiBase : getApiBaseUrl();
  return base ? `${base}${normalizedPath}` : normalizedPath;
}

export function resolveDownloadUrl(path: string): string {
  if (/^https?:\/\//i.test(path)) return path;
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  if (isApkRuntime()) {
    return `${getHostedWebAppUrl()}${normalizedPath}`;
  }
  return normalizedPath;
}

function getApiBaseCandidates(): string[] {
  const candidates: string[] = [];
  const add = (value: string | null | undefined) => {
    if (value === null || value === undefined) return;
    const normalized = value.trim().replace(/\/+$/, '');
    if (!candidates.includes(normalized)) {
      candidates.push(normalized);
    }
  };

  if (cachedWorkingApiBase !== null) {
    add(cachedWorkingApiBase);
  }

  const override = getStoredApiBaseUrl();
  if (override) add(override);

  const envUrl =
    typeof import.meta !== 'undefined' && import.meta.env?.VITE_API_BASE_URL
      ? String(import.meta.env.VITE_API_BASE_URL)
      : '';
  if (envUrl) add(envUrl);

  const apk = isApkRuntime();
  if (!apk && typeof window !== 'undefined' && window.location.protocol.startsWith('http')) {
    // Prefer same-origin first on Web (dev, Cloud Run, localhost:3000)
    add('');
  }

  add(DEFAULT_CLOUD_API_BASE);
  add(DEV_CLOUD_API_BASE);

  if (apk && typeof window !== 'undefined' && window.location.protocol.startsWith('http')) {
    add('');
  }

  return candidates;
}

export async function safeJsonFetch<T = Record<string, unknown>>(
  path: string,
  init?: RequestInit
): Promise<{ ok: boolean; status: number; unreachableBackend?: boolean; data: T }> {
  if (/^https?:\/\//i.test(path)) {
    const res = await fetch(path, init);
    const text = await res.text();
    let data: unknown = {};
    if (text) {
      try {
        data = JSON.parse(text);
      } catch {
        data = {
          error: res.ok
            ? 'Respons server bukan format JSON yang valid.'
            : `Server mengembalikan status ${res.status}.`,
        };
      }
    }
    return { ok: res.ok, status: res.status, data: data as T };
  }

  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  const candidates = getApiBaseCandidates();
  let lastStatus = 404;
  let lastData: unknown = { error: 'Server API tidak dapat dijangkau.' };
  let sawReachableJson = false;

  for (const base of candidates) {
    const url = base ? `${base}${normalizedPath}` : normalizedPath;
    const controller = !init?.signal ? new AbortController() : null;
    const timeoutId = controller ? setTimeout(() => controller.abort(), 40_000) : null;
    try {
      const res = await fetch(url, {
        ...init,
        signal: init?.signal ?? controller?.signal,
      });
      const text = await res.text();
      const contentType = res.headers.get('content-type') || '';

      // Detect Cloud Run / AI Studio cookie gate or static host HTML 404/405/504
      const looksHtml =
        contentType.includes('text/html') || /^\s*<!doctype|^\s*<html/i.test(text);

      if (text && !looksHtml) {
        try {
          const parsed = JSON.parse(text) as Record<string, unknown>;
          // If Express JSON 404 returned, try next candidate only if another host exists
          if (res.status === 404 && parsed?.error === 'Endpoint API tidak ditemukan.') {
            lastStatus = 404;
            lastData = parsed;
            continue;
          }
          cachedWorkingApiBase = base;
          sawReachableJson = true;
          return {
            ok: res.ok,
            status: res.status,
            data: parsed as T,
          };
        } catch {
          // Not JSON, fall through
        }
      }

      lastStatus = res.status;
      if (res.status === 504 || res.status === 502 || res.status === 503) {
        lastData = {
          error:
            res.status === 504
              ? 'Server AI sedang lambat atau timeout (504). Silakan coba kirim ulang sebentar lagi.'
              : `Server sedang sibuk (${res.status}). Silakan coba lagi sebentar.`,
        };
        return {
          ok: false,
          status: res.status,
          unreachableBackend: false,
          data: lastData as T,
        };
      }

      lastData = {
        error:
          res.status === 404 || res.status === 405
            ? 'Server API belum aktif di URL ini (404). Aktifkan mode offline Arie Agen atau atur URL server di menu Pengaturan Server APK.'
            : `Server mengembalikan status ${res.status}.`,
      };
    } catch (err) {
      const aborted = err instanceof Error && err.name === 'AbortError';
      lastStatus = aborted ? 504 : 0;
      lastData = {
        error: aborted
          ? 'Permintaan ke server AI melewati batas waktu (504). Coba ulangi dengan prompt lebih ringkas.'
          : 'Tidak dapat menghubungi server backend. Periksa koneksi atau gunakan mode lokal.',
      };
      if (aborted) {
        return {
          ok: false,
          status: 504,
          unreachableBackend: false,
          data: lastData as T,
        };
      }
    } finally {
      if (timeoutId) clearTimeout(timeoutId);
    }
  }

  return {
    ok: false,
    status: lastStatus,
    unreachableBackend: !sawReachableJson,
    data: lastData as T,
  };
}
