import React, { useMemo, useState } from 'react';
import { User } from 'firebase/auth';
import {
  Copy,
  KeyRound,
  Lock,
  MailCheck,
  Server,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import {
  OWNER_EMAIL,
  getApkAuthBridgeUrl,
  getAuthErrorMessage,
  openApkAuthBridgeInBrowser,
  sendOwnerVerificationEmail,
  signInWithApkBridgeCode,
  signInWithEmailPassword,
} from '../lib/firebase';
import {
  DEFAULT_CLOUD_API_BASE,
  getApiBaseUrl,
  isApkRuntime,
  setStoredApiBaseUrl,
} from '../lib/api';

interface OwnerLoginFormProps {
  user: User | null;
  isOwner: boolean;
  signingIn: boolean;
  authReady: boolean;
  buttonClassName?: string;
  onGoogleSignIn: () => Promise<void>;
  onSignOut: () => Promise<void>;
  onEmailSuccess?: (user: User) => void;
  onViewCatalog?: () => void;
  onNotify: (message: string, kind?: 'success' | 'error') => void;
}

export function OwnerLoginForm({
  user,
  isOwner,
  signingIn,
  authReady,
  buttonClassName = 'bg-zinc-100 hover:bg-white text-zinc-950',
  onGoogleSignIn,
  onSignOut,
  onEmailSuccess,
  onViewCatalog,
  onNotify,
}: OwnerLoginFormProps) {
  const apkMode = useMemo(() => isApkRuntime(), []);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [bridgeCode, setBridgeCode] = useState('');
  const [showBridgeInput, setShowBridgeInput] = useState(false);
  const [showServerConfig, setShowServerConfig] = useState(false);
  const [apiServerUrl, setApiServerUrl] = useState(
    () => getApiBaseUrl() || DEFAULT_CLOUD_API_BASE
  );
  const [submitting, setSubmitting] = useState(false);
  const [sendingVerify, setSendingVerify] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const isUnverifiedEmail = Boolean(user) && user?.emailVerified === false;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!email.trim() || !password) {
      setFormError('Email dan kata sandi wajib diisi.');
      return;
    }
    setSubmitting(true);
    try {
      const cred = await signInWithEmailPassword(email, password);
      setPassword('');
      onEmailSuccess?.(cred.user);
    } catch (err) {
      const message = getAuthErrorMessage(err);
      setFormError(message);
      onNotify(message, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleApkBridgeSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!bridgeCode.trim()) {
      setFormError('Tempel kode login APK yang disalin dari browser.');
      return;
    }
    setSubmitting(true);
    try {
      const cred = await signInWithApkBridgeCode(bridgeCode);
      setBridgeCode('');
      onEmailSuccess?.(cred.user);
    } catch (err) {
      const message = getAuthErrorMessage(err);
      setFormError(message);
      onNotify(message, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleAction = async () => {
    setFormError(null);
    if (apkMode) {
      setShowBridgeInput(true);
      openApkAuthBridgeInBrowser('login');
      onNotify(
        'Tab login Google dibuka di dalam APK. Pilih akun Google Anda lalu kembali otomatis.'
      );
      return;
    }
    await onGoogleSignIn();
  };

  const handleCopyBridgeUrl = () => {
    const url = getApkAuthBridgeUrl('login');
    void navigator.clipboard
      ?.writeText(url)
      .then(() => {
        setShowBridgeInput(true);
        onNotify('Link login Google disalin! Buka link tersebut di Chrome lalu login.');
      })
      .catch(() => onNotify(`Buka di Chrome: ${url}`, 'error'));
  };

  const handleSaveServerUrl = () => {
    setStoredApiBaseUrl(apiServerUrl);
    onNotify('Alamat server API APK disimpan.');
    setShowServerConfig(false);
  };

  const handleSendVerify = async () => {
    if (!user) return;
    setSendingVerify(true);
    try {
      await sendOwnerVerificationEmail(user);
      onNotify('Link verifikasi dikirim ke email Anda. Klik link tersebut lalu muat ulang.');
    } catch {
      onNotify('Gagal mengirim email verifikasi. Coba beberapa saat lagi.', 'error');
    } finally {
      setSendingVerify(false);
    }
  };

  const roleSensor = !authReady
    ? {
        label: 'Memeriksa status akun...',
        detail: 'Menyinkronkan sesi login Anda.',
        tone: 'border-zinc-800 bg-[#0A0A0B] text-zinc-400',
        kind: 'pending' as const,
      }
    : isOwner
    ? {
        label: 'Akun Admin Aktif',
        detail: `${user?.email ?? OWNER_EMAIL} · Semua fitur dan skill terbuka penuh.`,
        tone: 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300',
        kind: 'admin' as const,
      }
    : isUnverifiedEmail
    ? {
        label: 'Menunggu Verifikasi Email',
        detail: `${user?.email} · Verifikasi email Anda untuk mengaktifkan akses.`,
        tone: 'border-amber-500/40 bg-amber-500/10 text-amber-200',
        kind: 'warn' as const,
      }
    : user
    ? {
        label: 'Akun Pengguna Aktif',
        detail: `${user.email} · Termasuk uji coba 200 token Python. Buka fitur lain lewat Katalog.`,
        tone: 'border-blue-500/40 bg-blue-500/10 text-blue-200',
        kind: 'member' as const,
      }
    : {
        label: 'Masuk dengan Akun Google atau Email',
        detail: apkMode
          ? 'Login Google terbuka langsung di tab APK untuk semua akun.'
          : 'Pengguna baru langsung mendapat 200 token uji coba skill Python.',
        tone: 'border-zinc-800 bg-[#0A0A0B] text-zinc-300',
        kind: 'guest' as const,
      };

  return (
    <div className="space-y-4">
      {/* Live Account Role Sensor */}
      <div className={`rounded-xl border p-3.5 text-left space-y-1 ${roleSensor.tone}`}>
        <p className="inline-flex items-center gap-1.5 text-[11px] font-semibold">
          {roleSensor.kind === 'admin' ? (
            <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
          ) : roleSensor.kind === 'member' ? (
            <UserCheck className="w-3.5 h-3.5 shrink-0" />
          ) : (
            <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
          )}
          <span>{roleSensor.label}</span>
        </p>
        <p className="text-[11px] opacity-85 break-all leading-relaxed">{roleSensor.detail}</p>
      </div>

      {isUnverifiedEmail && user ? (
        <div className="flex flex-col gap-2.5">
          <button
            type="button"
            disabled={sendingVerify}
            onClick={() => void handleSendVerify()}
            className={`w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg text-xs font-semibold transition-colors disabled:opacity-60 ${buttonClassName}`}
          >
            <MailCheck className="w-4 h-4" />
            <span>{sendingVerify ? 'Mengirim...' : 'Kirim Link Verifikasi Email'}</span>
          </button>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="w-full py-2 px-4 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-xs font-medium text-zinc-100 transition-colors"
          >
            Sudah Verifikasi? Muat Ulang
          </button>
          <button
            type="button"
            onClick={() => void onSignOut()}
            className="w-full py-2 px-4 rounded-lg text-xs text-zinc-400 hover:text-zinc-100 transition-colors"
          >
            Keluar &amp; Ganti Akun
          </button>
        </div>
      ) : user && !isOwner ? (
        <div className="space-y-2.5">
          {onViewCatalog && (
            <button
              type="button"
              onClick={onViewCatalog}
              className={`w-full py-2.5 px-4 rounded-lg text-xs font-semibold transition-colors ${buttonClassName}`}
            >
              Beli / Kelola Skill di Katalog
            </button>
          )}
          <button
            type="button"
            onClick={() => void onSignOut()}
            className="w-full py-2.5 px-4 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-xs font-semibold text-zinc-100 transition-colors"
          >
            Keluar / Ganti Akun Google
          </button>
        </div>
      ) : (
        <>
          <button
            type="button"
            disabled={submitting || signingIn || !authReady}
            onClick={() => void handleGoogleAction()}
            className={`w-full inline-flex items-center justify-center gap-2.5 py-2.5 px-4 rounded-lg text-sm font-medium transition-colors disabled:opacity-60 ${buttonClassName}`}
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
            <span>
              {signingIn
                ? 'Membuka login Google...'
                : apkMode
                ? 'Masuk dengan Google (APK)'
                : 'Masuk dengan Google'}
            </span>
          </button>

          {(apkMode || showBridgeInput) && (
            <div className="rounded-xl border border-zinc-800 bg-[#0A0A0B] p-3.5 space-y-2.5 text-left">
              <div className="flex items-center justify-between gap-2">
                <p className="inline-flex items-center gap-1.5 text-[11px] font-medium text-zinc-300">
                  <KeyRound className="w-3.5 h-3.5 text-blue-400" />
                  <span>Login Google di APK</span>
                </p>
                <button
                  type="button"
                  onClick={handleCopyBridgeUrl}
                  className="inline-flex items-center gap-1 text-[11px] text-blue-400 hover:text-blue-300"
                >
                  <Copy className="w-3 h-3" />
                  <span>Salin Link</span>
                </button>
              </div>
              <p className="text-[11px] text-zinc-500 leading-relaxed">
                Otentikasi Google terbuka langsung di dalam tab APK tanpa keluar aplikasi. Setelah login berhasil, aplikasi otomatis masuk kembali (atau tempel kode ARIDOP1 jika diminta).
              </p>
              {showBridgeInput ? (
                <form onSubmit={(e) => void handleApkBridgeSignIn(e)} className="space-y-2">
                  <textarea
                    rows={2}
                    value={bridgeCode}
                    onChange={(e) => setBridgeCode(e.target.value)}
                    placeholder="Tempel ARIDOP1:... atau link dari Chrome"
                    className="w-full px-3 py-2 text-xs font-mono rounded-lg bg-[#141416] border border-zinc-800 text-zinc-100 placeholder-zinc-600 focus:outline-none focus:border-zinc-500"
                  />
                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full py-2 px-3 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-semibold text-white transition-colors disabled:opacity-60"
                  >
                    {submitting ? 'Memverifikasi akun...' : 'Masuk ke APK dengan Kode'}
                  </button>
                </form>
              ) : (
                <button
                  type="button"
                  onClick={() => setShowBridgeInput(true)}
                  className="text-[11px] text-zinc-300 hover:text-white underline underline-offset-2"
                >
                  Sudah punya kode ARIDOP1? Tempel di sini
                </button>
              )}
            </div>
          )}

          <div className="flex items-center gap-3">
            <div className="h-px flex-1 bg-zinc-800" />
            <span className="text-[11px] text-zinc-500">atau Email &amp; Sandi</span>
            <div className="h-px flex-1 bg-zinc-800" />
          </div>

          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3 text-left">
            <div>
              <input
                type="email"
                required
                autoComplete="username"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="email@gmail.com"
                className="w-full px-3.5 py-2 text-sm rounded-lg bg-[#0A0A0B] border border-zinc-800 text-zinc-100 placeholder-zinc-600 focus:outline-none focus:border-zinc-500"
              />
            </div>

            <div>
              <input
                type="password"
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Kata sandi"
                className="w-full px-3.5 py-2 text-sm rounded-lg bg-[#0A0A0B] border border-zinc-800 text-zinc-100 placeholder-zinc-600 focus:outline-none focus:border-zinc-500"
              />
            </div>

            {formError && (
              <p className="text-xs text-rose-400 leading-relaxed">{formError}</p>
            )}

            <button
              type="submit"
              disabled={submitting || signingIn || !authReady}
              className="w-full inline-flex items-center justify-center gap-2 py-2 px-4 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-xs font-medium text-zinc-100 transition-colors disabled:opacity-60"
            >
              <Lock className="w-3.5 h-3.5" />
              <span>
                {!authReady
                  ? 'Memeriksa sesi...'
                  : submitting
                  ? 'Memeriksa akun...'
                  : 'Masuk dengan Email & Sandi'}
              </span>
            </button>
          </form>

          {apkMode && (
            <div className="pt-1 text-left">
              <button
                type="button"
                onClick={() => setShowServerConfig((v) => !v)}
                className="inline-flex items-center gap-1.5 text-[11px] text-zinc-500 hover:text-zinc-300 transition-colors"
              >
                <Server className="w-3 h-3" />
                <span>{showServerConfig ? 'Tutup Pengaturan Server APK' : 'Atur Server API APK'}</span>
              </button>
              {showServerConfig && (
                <div className="mt-2 flex gap-2">
                  <input
                    type="url"
                    value={apiServerUrl}
                    onChange={(e) => setApiServerUrl(e.target.value)}
                    placeholder={DEFAULT_CLOUD_API_BASE}
                    className="flex-1 min-w-0 px-2.5 py-1.5 text-xs font-mono rounded-lg bg-[#0A0A0B] border border-zinc-800 text-zinc-200 focus:outline-none focus:border-zinc-500"
                  />
                  <button
                    type="button"
                    onClick={handleSaveServerUrl}
                    className="px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-xs font-medium text-zinc-100 shrink-0"
                  >
                    Simpan
                  </button>
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
