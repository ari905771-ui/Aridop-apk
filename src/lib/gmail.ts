const GMAIL_API_BASE = 'https://gmail.googleapis.com/gmail/v1/users/me';

export interface GmailHeader {
  name?: string;
  value?: string;
}

export interface GmailPart {
  mimeType?: string;
  body?: { data?: string; size?: number };
  parts?: GmailPart[];
}

export interface RawGmailMessage {
  id: string;
  threadId?: string;
  labelIds?: string[];
  snippet?: string;
  internalDate?: string;
  payload?: {
    mimeType?: string;
    headers?: GmailHeader[];
    body?: { data?: string; size?: number };
    parts?: GmailPart[];
  };
}

export interface GmailMessageSummary {
  id: string;
  threadId: string;
  subject: string;
  from: string;
  to: string;
  date: string;
  snippet: string;
  labelIds: string[];
  unread: boolean;
}

export interface GmailMessageDetail extends GmailMessageSummary {
  bodyText: string;
}

export class GmailApiError extends Error {
  status: number;
  isAuthError: boolean;

  constructor(message: string, status: number) {
    super(message);
    this.status = status;
    this.isAuthError = status === 401 || status === 403;
  }
}

function decodeBase64Url(encoded?: string): string {
  if (!encoded) return '';
  try {
    const normalized = encoded.replace(/-/g, '+').replace(/_/g, '/');
    const pad = normalized.length % 4;
    const padded = pad ? normalized + '='.repeat(4 - pad) : normalized;
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new TextDecoder('utf-8', { fatal: false }).decode(bytes);
  } catch {
    return '';
  }
}

function encodeBase64Url(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function extractHeader(headers: GmailHeader[] | undefined, name: string): string {
  if (!headers) return '';
  const target = name.toLowerCase();
  const found = headers.find((h) => h.name?.toLowerCase() === target);
  return found?.value?.trim() || '';
}

function formatGmailDate(rawDate: string, internalDate?: string): string {
  const ms = internalDate ? Number(internalDate) : Date.parse(rawDate);
  if (Number.isFinite(ms) && ms > 0) {
    return new Date(ms).toLocaleString('id-ID', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  }
  return rawDate || '-';
}

function stripHtmlToPlainText(html: string): string {
  if (typeof DOMParser !== 'undefined') {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    return (doc.body.textContent ?? '').replace(/\n{3,}/g, '\n\n').trim();
  }
  return html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
}

function extractPlainBody(payload?: RawGmailMessage['payload']): string {
  if (!payload) return '';

  const findMime = (parts: GmailPart[] | undefined, mime: string): string | null => {
    if (!parts) return null;
    for (const part of parts) {
      if (part.mimeType === mime && part.body?.data) {
        return decodeBase64Url(part.body.data);
      }
      if (part.parts) {
        const nested = findMime(part.parts, mime);
        if (nested) return nested;
      }
    }
    return null;
  };

  if (payload.mimeType === 'text/plain' && payload.body?.data) {
    return decodeBase64Url(payload.body.data).trim();
  }

  const plainPart = findMime(payload.parts, 'text/plain');
  if (plainPart) return plainPart.trim();

  if (payload.mimeType === 'text/html' && payload.body?.data) {
    return stripHtmlToPlainText(decodeBase64Url(payload.body.data));
  }

  const htmlPart = findMime(payload.parts, 'text/html');
  if (htmlPart) return stripHtmlToPlainText(htmlPart);

  return '';
}

function toSummary(raw: RawGmailMessage): GmailMessageSummary {
  const headers = raw.payload?.headers;
  const labelIds = Array.isArray(raw.labelIds) ? raw.labelIds : [];
  return {
    id: raw.id,
    threadId: raw.threadId || raw.id,
    subject: extractHeader(headers, 'Subject') || '(Tanpa Subjek)',
    from: extractHeader(headers, 'From') || '(Pengirim tidak diketahui)',
    to: extractHeader(headers, 'To'),
    date: formatGmailDate(extractHeader(headers, 'Date'), raw.internalDate),
    snippet: raw.snippet || '',
    labelIds,
    unread: labelIds.includes('UNREAD'),
  };
}

async function gmailRequest<T>(
  accessToken: string,
  path: string,
  init?: RequestInit
): Promise<T> {
  const res = await fetch(`${GMAIL_API_BASE}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
      ...(init?.headers ?? {}),
    },
  });

  if (!res.ok) {
    let message = `Gmail mengembalikan status ${res.status}.`;
    try {
      const errData = (await res.json()) as { error?: { message?: string } };
      if (errData?.error?.message) {
        message = errData.error.message;
      }
    } catch {
      // Keep default status message
    }
    throw new GmailApiError(message, res.status);
  }

  if (res.status === 204) {
    return {} as T;
  }
  return (await res.json()) as T;
}

export async function listGmailMessages(
  accessToken: string,
  options?: {
    q?: string;
    labelIds?: string[];
    maxResults?: number;
    pageToken?: string;
  }
): Promise<{ messages: GmailMessageSummary[]; nextPageToken: string | null }> {
  const params = new URLSearchParams();
  params.set('maxResults', String(options?.maxResults ?? 15));
  if (options?.q?.trim()) {
    params.set('q', options.q.trim());
  }
  if (options?.labelIds && options.labelIds.length > 0) {
    options.labelIds.forEach((label) => params.append('labelIds', label));
  }
  if (options?.pageToken) {
    params.set('pageToken', options.pageToken);
  }

  const listData = await gmailRequest<{
    messages?: { id: string; threadId: string }[];
    nextPageToken?: string;
  }>(accessToken, `/messages?${params.toString()}`);

  const refs = listData.messages ?? [];
  if (refs.length === 0) {
    return { messages: [], nextPageToken: null };
  }

  const metadataFields = 'metadataHeaders=Subject&metadataHeaders=From&metadataHeaders=To&metadataHeaders=Date';
  const details = await Promise.all(
    refs.map((ref) =>
      gmailRequest<RawGmailMessage>(
        accessToken,
        `/messages/${encodeURIComponent(ref.id)}?format=metadata&${metadataFields}`
      )
    )
  );

  return {
    messages: details.map(toSummary),
    nextPageToken: listData.nextPageToken ?? null,
  };
}

export async function getGmailMessageDetail(
  accessToken: string,
  messageId: string
): Promise<GmailMessageDetail> {
  const raw = await gmailRequest<RawGmailMessage>(
    accessToken,
    `/messages/${encodeURIComponent(messageId)}?format=full`
  );
  const summary = toSummary(raw);
  const bodyText = extractPlainBody(raw.payload) || summary.snippet || '(Email tidak memiliki isi teks)';
  return {
    ...summary,
    bodyText,
  };
}

export async function sendGmailMessage(
  accessToken: string,
  payload: {
    to: string;
    subject: string;
    body: string;
    threadId?: string;
  }
): Promise<{ id: string }> {
  const sanitizedTo = payload.to.replace(/[\r\n]/g, '').trim();
  const sanitizedSubject = payload.subject.replace(/[\r\n]/g, '').trim();
  const encodedSubject = `=?UTF-8?B?${btoa(unescape(encodeURIComponent(sanitizedSubject)))}?=`;

  const mimeLines = [
    `To: ${sanitizedTo}`,
    `Subject: ${encodedSubject}`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset="UTF-8"',
    'Content-Transfer-Encoding: 8bit',
    '',
    payload.body,
  ];

  const raw = encodeBase64Url(mimeLines.join('\r\n'));
  return gmailRequest<{ id: string }>(accessToken, '/messages/send', {
    method: 'POST',
    body: JSON.stringify({
      raw,
      ...(payload.threadId ? { threadId: payload.threadId } : {}),
    }),
  });
}

export async function trashGmailMessage(accessToken: string, messageId: string): Promise<void> {
  await gmailRequest(accessToken, `/messages/${encodeURIComponent(messageId)}/trash`, {
    method: 'POST',
  });
}

export async function deleteGmailMessage(accessToken: string, messageId: string): Promise<void> {
  await gmailRequest(accessToken, `/messages/${encodeURIComponent(messageId)}`, {
    method: 'DELETE',
  });
}

export async function markGmailReadStatus(
  accessToken: string,
  messageId: string,
  markRead: boolean
): Promise<void> {
  await gmailRequest(accessToken, `/messages/${encodeURIComponent(messageId)}/modify`, {
    method: 'POST',
    body: JSON.stringify(
      markRead ? { removeLabelIds: ['UNREAD'] } : { addLabelIds: ['UNREAD'] }
    ),
  });
}
