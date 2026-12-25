export interface OrderMessageParams {
  siteName: string;
  itemLabel: string;
  priceLabel: string;
  userEmail?: string | null;
}

export function sanitizeHttpUrl(
  rawUrl: string | null | undefined,
  fallbackUrl = '#'
): string {
  const trimmed = (rawUrl ?? '').trim();
  if (!trimmed || trimmed === '#') return fallbackUrl;

  if (/^[a-zA-Z][a-zA-Z\d+\-.]*:/.test(trimmed)) {
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        return parsed.toString();
      }
      return fallbackUrl;
    } catch {
      return fallbackUrl;
    }
  }

  try {
    const parsed = new URL(`https://${trimmed}`);
    return parsed.protocol === 'https:' ? parsed.toString() : fallbackUrl;
  } catch {
    return fallbackUrl;
  }
}

export function normalizeExternalUrl(rawUrl: string, fallbackUrl: string): string {
  return sanitizeHttpUrl(rawUrl, fallbackUrl);
}

export function buildOrderSubject(params: OrderMessageParams): string {
  const site = params.siteName.trim() || 'Web Aridop';
  return `[${site}] Pembelian: ${params.itemLabel} (${params.priceLabel})`;
}

export function buildOrderMessage(params: OrderMessageParams): string {
  const site = params.siteName.trim() || 'Web Aridop';
  const emailLine = params.userEmail?.trim()
    ? `Akun Google saya: ${params.userEmail.trim()}`
    : 'Akun Google saya: (isi email Google Anda di sini)';

  return [
    `Halo Admin ${site},`,
    `Saya ingin membeli / mengaktifkan akses:`,
    `- Item: ${params.itemLabel}`,
    `- Harga: ${params.priceLabel}`,
    `- ${emailLine}`,
    '',
    'Mohon info pembayaran & aktivasi aksesnya. Terima kasih!',
  ].join('\n');
}

export function buildGmailComposeUrl(params: {
  toEmail: string;
  subject: string;
  body: string;
}): string {
  const search = new URLSearchParams({
    view: 'cm',
    fs: '1',
    to: params.toEmail.trim(),
    su: params.subject,
    body: params.body,
  });
  return `https://mail.google.com/mail/?${search.toString()}`;
}

export function buildMailtoUrl(params: {
  toEmail: string;
  subject: string;
  body: string;
}): string {
  const to = encodeURIComponent(params.toEmail.trim());
  const su = encodeURIComponent(params.subject);
  const body = encodeURIComponent(params.body);
  return `mailto:${to}?subject=${su}&body=${body}`;
}

export function buildTelegramChatUrl(rawTelegramUrl: string, messageText: string): string {
  const base = normalizeExternalUrl(rawTelegramUrl, 'https://t.me/Ari1927Ahoy');
  try {
    const url = new URL(base);
    url.searchParams.set('text', messageText);
    return url.toString();
  } catch {
    return `${base}${base.includes('?') ? '&' : '?'}text=${encodeURIComponent(messageText)}`;
  }
}

export function buildInstagramChatUrl(rawInstagramUrl: string): string {
  return normalizeExternalUrl(
    rawInstagramUrl,
    'https://www.instagram.com/rvlsiari?dmpr=MTEyNTY2NGxudDJ3dw=='
  );
}
