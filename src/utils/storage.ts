import { FileKind } from '../types';

export const STORAGE_KEYS = {
  profile: 'penakarya_profile_v1',
  projects: 'penakarya_projects_v1',
  blogs: 'penakarya_blogs_v1',
  files: 'penakarya_files_v1',
  messages: 'penakarya_messages_v1',
  theme: 'penakarya_theme_v1',
  background: 'penakarya_background_v1',
  releases: 'penakarya_releases_v1',
  plugins: 'penakarya_plugins_v1',
  freeTime: 'penakarya_freetime_v1',
} as const;

export const MAX_STORAGE_BYTES = 4 * 1024 * 1024; // ~4 MB safe browser quota
export const MAX_SINGLE_FILE_BYTES = 2.8 * 1024 * 1024; // persisted in localStorage
export const MAX_SESSION_FILE_BYTES = 500 * 1024 * 1024; // 500 MB session reading/preview limit

export function loadFromStorage<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function saveToStorage<T>(key: string, value: T): boolean {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export function estimateStorageBytes(): number {
  let total = 0;
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key && key.startsWith('penakarya_')) {
        const val = localStorage.getItem(key) ?? '';
        total += (key.length + val.length) * 2;
      }
    }
  } catch {
    return 0;
  }
  return total;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function detectFileKind(name: string, mimeType: string): FileKind {
  const lower = name.toLowerCase();
  if (mimeType.startsWith('image/') || /\.(png|jpe?g|webp|gif|svg|avif)$/.test(lower)) {
    return 'image';
  }
  if (mimeType === 'application/pdf' || lower.endsWith('.pdf')) {
    return 'pdf';
  }
  if (
    mimeType.includes('zip') ||
    mimeType.includes('tar') ||
    mimeType.includes('rar') ||
    /\.(zip|rar|7z|tar|gz)$/.test(lower)
  ) {
    return 'archive';
  }
  if (
    mimeType.startsWith('text/') ||
    mimeType === 'application/json' ||
    /\.(txt|md|markdown|json|csv|doc|docx|rtf|xml|yml|yaml|js|ts|tsx|css|html)$/.test(lower)
  ) {
    return 'document';
  }
  return 'other';
}

export function isTextReadable(name: string, mimeType: string): boolean {
  const lower = name.toLowerCase();
  return (
    mimeType.startsWith('text/') ||
    mimeType === 'application/json' ||
    /\.(txt|md|markdown|json|csv|xml|yml|yaml|js|ts|tsx|css|html|log)$/.test(lower)
  );
}

export function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Gagal membaca berkas'));
    reader.readAsDataURL(file);
  });
}

export function readFileAsText(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).slice(0, 12000));
    reader.onerror = () => reject(new Error('Gagal membaca teks'));
    reader.readAsText(file);
  });
}

/**
 * Compresses raster images to keep browser storage snappy and well within quota.
 */
export async function compressImageIfNeeded(
  file: File,
  maxDimension = 1280,
  quality = 0.82
): Promise<{ dataUrl: string; approxSize: number }> {
  if (!file.type.startsWith('image/') || file.type === 'image/svg+xml' || file.type === 'image/gif') {
    const raw = await readFileAsDataUrl(file);
    return { dataUrl: raw, approxSize: file.size };
  }

  const rawUrl = await readFileAsDataUrl(file);
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const ratio = Math.min(1, maxDimension / Math.max(img.width, img.height));
      const width = Math.max(1, Math.round(img.width * ratio));
      const height = Math.max(1, Math.round(img.height * ratio));

      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve({ dataUrl: rawUrl, approxSize: file.size });
        return;
      }

      ctx.drawImage(img, 0, 0, width, height);
      const outputMime = file.type === 'image/png' ? 'image/webp' : 'image/jpeg';
      const compressed = canvas.toDataURL(outputMime, quality);
      if (compressed.length < rawUrl.length) {
        const approxSize = Math.round((compressed.length * 3) / 4);
        resolve({ dataUrl: compressed, approxSize });
      } else {
        resolve({ dataUrl: rawUrl, approxSize: file.size });
      }
    };
    img.onerror = () => resolve({ dataUrl: rawUrl, approxSize: file.size });
    img.src = rawUrl;
  });
}

function isWebViewDownloadContext(): boolean {
  if (typeof window === 'undefined') return false;
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  return (
    Boolean(window.Capacitor?.isNativePlatform?.()) ||
    window.location.protocol === 'capacitor:' ||
    window.location.protocol === 'file:' ||
    window.location.hostname === 'appassets.androidplatform.net' ||
    (/Android/i.test(ua) && /\bwv\b/i.test(ua))
  );
}

export function triggerDownload(dataUrl: string, filename: string): void {
  if (isWebViewDownloadContext() && dataUrl.startsWith('blob:')) {
    void fetch(dataUrl)
      .then((res) => res.blob())
      .then(
        (blob) =>
          new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(String(reader.result));
            reader.onerror = () => reject(new Error('read failed'));
            reader.readAsDataURL(blob);
          })
      )
      .then((resolvedDataUrl) => {
        const a = document.createElement('a');
        a.href = resolvedDataUrl;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
      })
      .catch(() => {
        const a = document.createElement('a');
        a.href = dataUrl;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
      });
    return;
  }

  const a = document.createElement('a');
  a.href = dataUrl;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

export function downloadBlob(blob: Blob, filename: string): void {
  const safeName = filename.replace(/[^\w.\-]+/g, '_').replace(/_+/g, '_') || 'download';
  // For small files in Android WebView/APK, convert to data URL because blob: downloads are often ignored
  if (isWebViewDownloadContext() && blob.size <= 15 * 1024 * 1024) {
    const reader = new FileReader();
    reader.onload = () => {
      triggerDownload(String(reader.result), safeName);
    };
    reader.onerror = () => {
      const fallbackUrl = URL.createObjectURL(blob);
      triggerDownload(fallbackUrl, safeName);
      window.setTimeout(() => URL.revokeObjectURL(fallbackUrl), 60_000);
    };
    reader.readAsDataURL(blob);
    return;
  }

  const url = URL.createObjectURL(blob);
  triggerDownload(url, safeName);
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export function downloadTextFile(content: string, filename: string, mimeType = 'text/plain;charset=utf-8'): void {
  const blob = new Blob([content], { type: mimeType });
  downloadBlob(blob, filename);
}

export function downloadJson(data: unknown, filename: string): void {
  const jsonText = JSON.stringify(data, null, 2);
  downloadTextFile(jsonText, filename, 'application/json;charset=utf-8');
}
