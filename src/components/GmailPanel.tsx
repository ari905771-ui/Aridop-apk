import React, { useCallback, useEffect, useState } from 'react';
import { User } from 'firebase/auth';
import {
  AlertTriangle,
  Inbox,
  Mail,
  MailOpen,
  PenSquare,
  RefreshCw,
  Reply,
  Search,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import {
  GmailApiError,
  GmailMessageDetail,
  GmailMessageSummary,
  deleteGmailMessage,
  getGmailMessageDetail,
  listGmailMessages,
  markGmailReadStatus,
  sendGmailMessage,
  trashGmailMessage,
} from '../lib/gmail';
import { isApkRuntime } from '../lib/api';

type FolderFilter = 'INBOX' | 'SENT' | 'TRASH' | 'ALL';

type PendingConfirmation =
  | {
      kind: 'send';
      to: string;
      subject: string;
      body: string;
      threadId?: string;
    }
  | {
      kind: 'trash';
      message: GmailMessageSummary;
    }
  | {
      kind: 'delete';
      message: GmailMessageSummary;
    };

interface GmailPanelProps {
  user: User | null;
  authReady: boolean;
  gmailToken: string | null;
  signingIn: boolean;
  accentButtonClass: string;
  onConnectGmail: () => Promise<void>;
  onOpenApkLoginModal: () => void;
  onNotify: (message: string, kind?: 'success' | 'error') => void;
}

const FOLDER_TABS: { id: FolderFilter; label: string }[] = [
  { id: 'INBOX', label: 'Kotak Masuk' },
  { id: 'SENT', label: 'Terkirim' },
  { id: 'TRASH', label: 'Sampah' },
  { id: 'ALL', label: 'Semua' },
];

function GoogleSignInButton({
  disabled,
  loading,
  onClick,
  label = 'Sign in with Google',
}: {
  disabled?: boolean;
  loading?: boolean;
  onClick: () => void;
  label?: string;
}) {
  return (
    <button
      type="button"
      disabled={disabled || loading}
      onClick={onClick}
      className="inline-flex items-center justify-center gap-3 px-5 py-2.5 rounded-lg bg-white hover:bg-zinc-100 text-zinc-900 border border-zinc-300 text-sm font-medium shadow-sm transition-colors disabled:opacity-60"
    >
      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 48 48"
        className="w-4 h-4 shrink-0"
        aria-hidden="true"
      >
        <path
          fill="#EA4335"
          d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
        />
        <path
          fill="#4285F4"
          d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
        />
        <path
          fill="#FBBC05"
          d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
        />
        <path
          fill="#34A853"
          d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
        />
      </svg>
      <span>{loading ? 'Menghubungkan ke Google...' : label}</span>
    </button>
  );
}

export function GmailPanel({
  user,
  authReady,
  gmailToken,
  signingIn,
  accentButtonClass,
  onConnectGmail,
  onOpenApkLoginModal,
  onNotify,
}: GmailPanelProps) {
  const apkMode = isApkRuntime();
  const [folder, setFolder] = useState<FolderFilter>('INBOX');
  const [searchInput, setSearchInput] = useState('');
  const [appliedQuery, setAppliedQuery] = useState('');
  const [messages, setMessages] = useState<GmailMessageSummary[]>([]);
  const [nextPageToken, setNextPageToken] = useState<string | null>(null);
  const [loadingList, setLoadingList] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [needsReauth, setNeedsReauth] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);

  const [selectedDetail, setSelectedDetail] = useState<GmailMessageDetail | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);

  const [composeOpen, setComposeOpen] = useState(false);
  const [composeForm, setComposeForm] = useState({
    to: '',
    subject: '',
    body: '',
    threadId: undefined as string | undefined,
  });

  const [pendingConfirm, setPendingConfirm] = useState<PendingConfirmation | null>(null);
  const [mutating, setMutating] = useState(false);

  const fetchMessages = useCallback(
    async (options?: { pageToken?: string | null; append?: boolean }) => {
      if (!gmailToken) return;
      const append = options?.append ?? false;
      if (append) {
        setLoadingMore(true);
      } else {
        setLoadingList(true);
      }
      setApiError(null);
      setNeedsReauth(false);

      try {
        const res = await listGmailMessages(gmailToken, {
          q: appliedQuery || undefined,
          labelIds: folder === 'ALL' ? undefined : [folder],
          maxResults: 15,
          pageToken: options?.pageToken || undefined,
        });
        setMessages((prev) => (append ? [...prev, ...res.messages] : res.messages));
        setNextPageToken(res.nextPageToken);
      } catch (err) {
        if (err instanceof GmailApiError && err.isAuthError) {
          setNeedsReauth(true);
          setApiError('Sesi akses Gmail kedaluwarsa atau belum diberi izin. Silakan sambungkan ulang akun Google Anda.');
        } else {
          setApiError(err instanceof Error ? err.message : 'Gagal memuat daftar email dari Gmail.');
        }
      } finally {
        setLoadingList(false);
        setLoadingMore(false);
      }
    },
    [gmailToken, appliedQuery, folder]
  );

  useEffect(() => {
    if (!gmailToken) {
      setMessages([]);
      setSelectedDetail(null);
      setNextPageToken(null);
      return;
    }
    void fetchMessages({ append: false });
  }, [gmailToken, folder, appliedQuery, fetchMessages]);

  const handleOpenMessage = async (msg: GmailMessageSummary) => {
    if (!gmailToken) return;
    setLoadingDetail(true);
    try {
      const detail = await getGmailMessageDetail(gmailToken, msg.id);
      setSelectedDetail(detail);
      if (msg.unread) {
        await markGmailReadStatus(gmailToken, msg.id, true);
        setMessages((prev) =>
          prev.map((m) => (m.id === msg.id ? { ...m, unread: false } : m))
        );
        setSelectedDetail((prev) => (prev ? { ...prev, unread: false } : prev));
      }
    } catch (err) {
      if (err instanceof GmailApiError && err.isAuthError) {
        setNeedsReauth(true);
      }
      onNotify(err instanceof Error ? err.message : 'Gagal membuka isi email.', 'error');
    } finally {
      setLoadingDetail(false);
    }
  };

  const handleToggleUnread = async (msg: GmailMessageSummary) => {
    if (!gmailToken) return;
    const nextRead = msg.unread;
    try {
      await markGmailReadStatus(gmailToken, msg.id, nextRead);
      setMessages((prev) =>
        prev.map((m) => (m.id === msg.id ? { ...m, unread: !nextRead } : m))
      );
      if (selectedDetail?.id === msg.id) {
        setSelectedDetail({ ...selectedDetail, unread: !nextRead });
      }
      onNotify(nextRead ? 'Ditandai sudah dibaca.' : 'Ditandai belum dibaca.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal mengubah status baca.', 'error');
    }
  };

  const handleReply = (detail: GmailMessageDetail) => {
    const emailMatch = detail.from.match(/<([^>]+)>/);
    const replyTo = emailMatch ? emailMatch[1] : detail.from;
    const subject = detail.subject.startsWith('Re:') ? detail.subject : `Re: ${detail.subject}`;
    setComposeForm({
      to: replyTo,
      subject,
      body: `\n\n--- Balasan untuk ${detail.from} (${detail.date}) ---\n${detail.bodyText.slice(0, 600)}`,
      threadId: detail.threadId,
    });
    setComposeOpen(true);
  };

  const handleComposeSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!composeForm.to.trim() || !composeForm.subject.trim() || !composeForm.body.trim()) {
      onNotify('Tujuan, subjek, dan isi email wajib diisi.', 'error');
      return;
    }
    setPendingConfirm({
      kind: 'send',
      to: composeForm.to.trim(),
      subject: composeForm.subject.trim(),
      body: composeForm.body.trim(),
      threadId: composeForm.threadId,
    });
  };

  const executeConfirmedAction = async () => {
    if (!pendingConfirm || !gmailToken) return;
    setMutating(true);
    try {
      if (pendingConfirm.kind === 'send') {
        await sendGmailMessage(gmailToken, {
          to: pendingConfirm.to,
          subject: pendingConfirm.subject,
          body: pendingConfirm.body,
          threadId: pendingConfirm.threadId,
        });
        setComposeOpen(false);
        setComposeForm({ to: '', subject: '', body: '', threadId: undefined });
        onNotify(`Email berhasil dikirim ke ${pendingConfirm.to}.`);
        void fetchMessages({ append: false });
      } else if (pendingConfirm.kind === 'trash') {
        await trashGmailMessage(gmailToken, pendingConfirm.message.id);
        setMessages((prev) => prev.filter((m) => m.id !== pendingConfirm.message.id));
        if (selectedDetail?.id === pendingConfirm.message.id) {
          setSelectedDetail(null);
        }
        onNotify('Email dipindahkan ke Sampah.');
      } else if (pendingConfirm.kind === 'delete') {
        await deleteGmailMessage(gmailToken, pendingConfirm.message.id);
        setMessages((prev) => prev.filter((m) => m.id !== pendingConfirm.message.id));
        if (selectedDetail?.id === pendingConfirm.message.id) {
          setSelectedDetail(null);
        }
        onNotify('Email dihapus permanen dari Gmail.');
      }
      setPendingConfirm(null);
    } catch (err) {
      if (err instanceof GmailApiError && err.isAuthError) {
        setNeedsReauth(true);
      }
      onNotify(
        err instanceof Error ? err.message : 'Operasi Gmail gagal dijalankan.',
        'error'
      );
    } finally {
      setMutating(false);
    }
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setAppliedQuery(searchInput.trim());
  };

  const handleConnectClick = () => {
    if (apkMode) {
      onOpenApkLoginModal();
    }
    void onConnectGmail();
  };

  if (!authReady) {
    return (
      <section className="max-w-lg mx-auto rounded-2xl bg-[#141416] border border-zinc-800/80 p-8 text-center space-y-4">
        <div className="w-10 h-10 rounded-full border-2 border-zinc-700 border-t-zinc-200 animate-spin mx-auto" />
        <p className="text-xs text-zinc-400">Memeriksa sesi akun Google &amp; Gmail...</p>
      </section>
    );
  }

  if (!user || !gmailToken || needsReauth) {
    return (
      <section className="max-w-xl mx-auto rounded-2xl bg-[#141416] border border-zinc-800/80 p-8 md:p-10 text-center space-y-6">
        <div className="mx-auto w-12 h-12 rounded-2xl bg-zinc-900 border border-zinc-800 flex items-center justify-center">
          <Mail className="w-5 h-5 text-blue-400" />
        </div>
        <div className="space-y-2">
          <h1 className="font-serif text-2xl md:text-3xl text-zinc-50">
            {needsReauth ? 'Sambungkan Ulang Gmail Anda' : 'Hubungkan Akun Gmail'}
          </h1>
          <p className="text-sm text-zinc-400 leading-relaxed max-w-md mx-auto">
            {user && !gmailToken
              ? `Anda masuk sebagai ${user.email}, namun token akses Gmail sesi ini belum aktif. Klik tombol di bawah untuk mengizinkan akses membaca dan mengirim email langsung dari Gmail.`
              : 'Masuk dengan Google untuk membaca kotak masuk Gmail, mencari pesan, mengirim atau membalas email, dan mengelola arsip langsung di Web Aridop.'}
          </p>
        </div>

        {apiError && (
          <div className="rounded-xl bg-rose-500/10 border border-rose-500/30 p-3 text-xs text-rose-200">
            {apiError}
          </div>
        )}

        <div className="flex flex-col items-center gap-3">
          <GoogleSignInButton
            loading={signingIn}
            onClick={handleConnectClick}
            label={
              apkMode
                ? 'Sign in with Google (APK Chrome)'
                : user
                ? 'Sign in with Google untuk Aktifkan Gmail'
                : 'Sign in with Google'
            }
          />
          <p className="text-[11px] text-zinc-500">
            Akses Gmail hanya digunakan saat Anda membuka tab ini dengan izin akun Google Anda.
          </p>
        </div>
      </section>
    );
  }

  return (
    <section className="space-y-6">
      {/* Header & Actions */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-zinc-800/80 pb-5">
        <div>
          <h1 className="font-serif text-3xl md:text-4xl font-medium tracking-tight text-zinc-50">
            Gmail
          </h1>
          <p className="text-xs text-zinc-400 mt-1.5">
            Terhubung dengan akun <span className="text-zinc-200 font-medium">{user.email}</span>
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={loadingList}
            onClick={() => void fetchMessages({ append: false })}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-xs font-medium text-zinc-200 transition-colors disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingList ? 'animate-spin' : ''}`} />
            <span>Muat Ulang</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setComposeForm({ to: '', subject: '', body: '', threadId: undefined });
              setComposeOpen(true);
            }}
            className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold transition-colors ${accentButtonClass}`}
          >
            <PenSquare className="w-3.5 h-3.5" />
            <span>Tulis Email</span>
          </button>
        </div>
      </div>

      {/* Folder & Search Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          {FOLDER_TABS.map((tab) => {
            const active = folder === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setFolder(tab.id);
                  setSelectedDetail(null);
                }}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-medium border whitespace-nowrap transition-colors ${
                  active
                    ? 'bg-zinc-100 text-zinc-950 border-zinc-100'
                    : 'bg-[#141416] text-zinc-400 border-zinc-800 hover:text-zinc-100 hover:border-zinc-700'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <form onSubmit={handleSearchSubmit} className="flex items-center gap-2 w-full md:w-80">
          <div className="relative flex-1">
            <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Cari pengirim atau subjek..."
              className="w-full pl-8 pr-3 py-2 text-xs rounded-lg bg-[#141416] border border-zinc-800 text-zinc-100 placeholder-zinc-600 focus:outline-none focus:border-zinc-500"
            />
          </div>
          <button
            type="submit"
            className="px-3 py-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-xs font-medium text-zinc-100 shrink-0"
          >
            Cari
          </button>
          {appliedQuery && (
            <button
              type="button"
              onClick={() => {
                setSearchInput('');
                setAppliedQuery('');
              }}
              className="p-2 rounded-lg bg-zinc-900 border border-zinc-800 text-zinc-400 hover:text-zinc-100"
              aria-label="Reset pencarian"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </form>
      </div>

      {apiError && (
        <div className="rounded-xl bg-rose-500/10 border border-rose-500/30 p-4 flex flex-wrap items-center justify-between gap-3 text-xs text-rose-200">
          <span>{apiError}</span>
          <button
            type="button"
            onClick={() => void fetchMessages({ append: false })}
            className="px-3 py-1.5 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 border border-rose-400/40 font-medium"
          >
            Coba Lagi
          </button>
        </div>
      )}

      {/* Split View: Message List & Detail */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-5 rounded-2xl bg-[#141416] border border-zinc-800/80 overflow-hidden">
          {loadingList ? (
            <div className="p-4 space-y-3">
              {[1, 2, 3, 4, 5].map((item) => (
                <div
                  key={item}
                  className="rounded-xl bg-[#0A0A0B] border border-zinc-800/60 p-3.5 space-y-2 animate-pulse"
                >
                  <div className="h-3 w-1/2 bg-zinc-800 rounded" />
                  <div className="h-3.5 w-3/4 bg-zinc-800 rounded" />
                  <div className="h-2.5 w-full bg-zinc-900 rounded" />
                </div>
              ))}
            </div>
          ) : messages.length === 0 ? (
            <div className="px-6 py-16 text-center space-y-2">
              <Inbox className="w-8 h-8 text-zinc-600 mx-auto" />
              <p className="text-sm font-medium text-zinc-200">
                Tidak ada email di folder ini
              </p>
              <p className="text-xs text-zinc-500">
                {appliedQuery
                  ? `Tidak ada email yang cocok dengan "${appliedQuery}".`
                  : 'Kotak pesan ini kosong pada akun Gmail Anda.'}
              </p>
            </div>
          ) : (
            <div className="divide-y divide-zinc-800/80 max-h-[620px] overflow-y-auto">
              {messages.map((msg) => {
                const selected = selectedDetail?.id === msg.id;
                return (
                  <button
                    key={msg.id}
                    type="button"
                    onClick={() => void handleOpenMessage(msg)}
                    className={`w-full text-left p-4 transition-colors space-y-1.5 ${
                      selected
                        ? 'bg-zinc-800/80'
                        : 'hover:bg-zinc-900/70'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`text-xs truncate ${
                          msg.unread
                            ? 'font-semibold text-zinc-50'
                            : 'font-medium text-zinc-300'
                        }`}
                      >
                        {msg.from}
                      </span>
                      <span className="text-[10px] text-zinc-500 shrink-0">{msg.date}</span>
                    </div>
                    <p
                      className={`text-xs truncate ${
                        msg.unread ? 'font-semibold text-blue-300' : 'text-zinc-200'
                      }`}
                    >
                      {msg.subject}
                    </p>
                    <p className="text-[11px] text-zinc-500 line-clamp-2 leading-relaxed">
                      {msg.snippet}
                    </p>
                  </button>
                );
              })}

              {nextPageToken && (
                <div className="p-3 text-center">
                  <button
                    type="button"
                    disabled={loadingMore}
                    onClick={() =>
                      void fetchMessages({ pageToken: nextPageToken, append: true })
                    }
                    className="w-full py-2 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-xs font-medium text-zinc-200 disabled:opacity-60"
                  >
                    {loadingMore ? 'Memuat...' : 'Muat Email Berikutnya'}
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Message Reader */}
        <div className="lg:col-span-7 rounded-2xl bg-[#141416] border border-zinc-800/80 p-6 min-h-[380px] flex flex-col">
          {loadingDetail ? (
            <div className="space-y-4 animate-pulse">
              <div className="h-5 w-2/3 bg-zinc-800 rounded" />
              <div className="h-3 w-1/3 bg-zinc-800 rounded" />
              <div className="h-40 w-full bg-zinc-900 rounded-xl" />
            </div>
          ) : !selectedDetail ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center space-y-2 py-16">
              <MailOpen className="w-8 h-8 text-zinc-600" />
              <p className="text-sm font-medium text-zinc-200">Pilih email untuk dibaca</p>
              <p className="text-xs text-zinc-500 max-w-xs">
                Ketuk salah satu pesan di daftar sebelah kiri untuk melihat isi lengkap, membalas, atau menghapusnya.
              </p>
            </div>
          ) : (
            <div className="space-y-5 flex-1 flex flex-col">
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-zinc-800/80 pb-4">
                <div className="space-y-1 min-w-0">
                  <h2 className="font-serif text-xl font-medium text-zinc-50 break-words">
                    {selectedDetail.subject}
                  </h2>
                  <p className="text-xs text-zinc-300 break-all">
                    Dari: <span className="font-medium">{selectedDetail.from}</span>
                  </p>
                  {selectedDetail.to && (
                    <p className="text-[11px] text-zinc-500 break-all">
                      Kepada: {selectedDetail.to} · {selectedDetail.date}
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleReply(selectedDetail)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium ${accentButtonClass}`}
                  >
                    <Reply className="w-3.5 h-3.5" />
                    <span>Balas</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleToggleUnread(selectedDetail)}
                    className="px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-xs font-medium text-zinc-200"
                  >
                    {selectedDetail.unread ? 'Tandai Dibaca' : 'Tandai Belum Dibaca'}
                  </button>
                  {folder === 'TRASH' ? (
                    <button
                      type="button"
                      onClick={() =>
                        setPendingConfirm({ kind: 'delete', message: selectedDetail })
                      }
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/40 text-xs font-medium text-rose-200"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Hapus Permanen</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() =>
                        setPendingConfirm({ kind: 'trash', message: selectedDetail })
                      }
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-rose-500/20 text-xs font-medium text-zinc-300 hover:text-rose-200"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Buang</span>
                    </button>
                  )}
                </div>
              </div>

              <div className="flex-1 rounded-xl bg-[#0A0A0B] border border-zinc-800/80 p-4 text-sm text-zinc-200 leading-relaxed whitespace-pre-wrap break-words max-h-[460px] overflow-y-auto">
                {selectedDetail.bodyText}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Compose / Reply Modal */}
      {composeOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setComposeOpen(false)}
        >
          <div
            className="w-full max-w-lg rounded-2xl bg-[#141416] border border-zinc-800 p-6 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-zinc-100">
                {composeForm.threadId ? 'Balas Email' : 'Tulis Email Baru'}
              </h2>
              <button
                type="button"
                onClick={() => setComposeOpen(false)}
                className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleComposeSubmit} className="space-y-3.5">
              <div>
                <label className="block text-xs font-medium text-zinc-400 mb-1">
                  Kepada (Email)
                </label>
                <input
                  type="email"
                  required
                  value={composeForm.to}
                  onChange={(e) => setComposeForm({ ...composeForm, to: e.target.value })}
                  placeholder="penerima@gmail.com"
                  className="w-full px-3 py-2 text-sm rounded-lg bg-[#0A0A0B] border border-zinc-800 text-zinc-100 focus:outline-none focus:border-zinc-500"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-400 mb-1">Subjek</label>
                <input
                  type="text"
                  required
                  value={composeForm.subject}
                  onChange={(e) =>
                    setComposeForm({ ...composeForm, subject: e.target.value })
                  }
                  placeholder="Judul pesan"
                  className="w-full px-3 py-2 text-sm rounded-lg bg-[#0A0A0B] border border-zinc-800 text-zinc-100 focus:outline-none focus:border-zinc-500"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-400 mb-1">Pesan</label>
                <textarea
                  rows={7}
                  required
                  value={composeForm.body}
                  onChange={(e) => setComposeForm({ ...composeForm, body: e.target.value })}
                  placeholder="Tulis pesan Anda..."
                  className="w-full px-3 py-2 text-sm rounded-lg bg-[#0A0A0B] border border-zinc-800 text-zinc-100 focus:outline-none focus:border-zinc-500 leading-relaxed"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setComposeOpen(false)}
                  className="px-4 py-2 rounded-lg text-xs text-zinc-300 hover:bg-zinc-800"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold ${accentButtonClass}`}
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>Tinjau &amp; Kirim</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Mandatory Explicit Confirmation Dialog Before Send / Trash / Permanent Delete */}
      {pendingConfirm && (
        <div
          className="fixed inset-0 z-[60] bg-black/85 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => !mutating && setPendingConfirm(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl bg-[#141416] border border-zinc-700 p-6 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5 text-amber-400" />
              </div>
              <div className="space-y-1">
                <h3 className="text-base font-semibold text-zinc-50">
                  {pendingConfirm.kind === 'send'
                    ? 'Konfirmasi Pengiriman Email'
                    : pendingConfirm.kind === 'delete'
                    ? 'Hapus Email Permanen?'
                    : 'Pindahkan Email ke Sampah?'}
                </h3>
                <p className="text-xs text-zinc-400 leading-relaxed">
                  {pendingConfirm.kind === 'send'
                    ? `Email dengan subjek "${pendingConfirm.subject}" akan dikirim melalui akun Gmail Anda ke ${pendingConfirm.to}.`
                    : pendingConfirm.kind === 'delete'
                    ? `Email "${pendingConfirm.message.subject}" dari ${pendingConfirm.message.from} akan dihapus permanen dan tidak dapat dipulihkan.`
                    : `Email "${pendingConfirm.message.subject}" dari ${pendingConfirm.message.from} akan dipindahkan ke folder Sampah Gmail.`}
                </p>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={mutating}
                onClick={() => setPendingConfirm(null)}
                className="px-4 py-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-xs font-medium text-zinc-200 disabled:opacity-50"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={mutating}
                onClick={() => void executeConfirmedAction()}
                className={`px-4 py-2 rounded-lg text-xs font-semibold transition-colors disabled:opacity-50 ${
                  pendingConfirm.kind === 'delete'
                    ? 'bg-rose-600 hover:bg-rose-500 text-white'
                    : accentButtonClass
                }`}
              >
                {mutating
                  ? 'Memproses...'
                  : pendingConfirm.kind === 'send'
                  ? 'Ya, Kirim Sekarang'
                  : pendingConfirm.kind === 'delete'
                  ? 'Ya, Hapus Permanen'
                  : 'Ya, Pindahkan ke Sampah'}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
