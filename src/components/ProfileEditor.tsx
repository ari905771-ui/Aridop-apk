import React, { useRef, useState } from 'react';
import { Check, Download, RotateCcw, Sparkles, Upload, X } from 'lucide-react';
import { ThemeAccent, UserProfile } from '../types';
import { THEME_MAP } from '../data/defaults';
import { compressImageIfNeeded } from '../utils/storage';
import { safeJsonFetch } from '../lib/api';

interface ProfileEditorProps {
  profile: UserProfile;
  theme: ThemeAccent;
  onSave: (profile: UserProfile, theme: ThemeAccent) => void;
  onClose: () => void;
  onExportBackup: () => void;
  onResetDefaults: () => void;
  onNotify: (message: string, kind?: 'success' | 'error') => void;
  getAuthToken: () => Promise<string | null>;
}

export function ProfileEditor({
  profile,
  theme,
  onSave,
  onClose,
  onExportBackup,
  onResetDefaults,
  onNotify,
  getAuthToken,
}: ProfileEditorProps) {
  const [form, setForm] = useState<UserProfile>(profile);
  const [selectedTheme, setSelectedTheme] = useState<ThemeAccent>(theme);
  const [generatingBio, setGeneratingBio] = useState(false);
  const avatarInputRef = useRef<HTMLInputElement | null>(null);

  const accent = THEME_MAP[selectedTheme];

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const isImage =
      file.type.startsWith('image/') ||
      /\.(png|jpe?g|webp|gif|bmp|avif)$/i.test(file.name);
    if (!isImage) {
      onNotify('Pilih berkas gambar (JPG, PNG, atau WebP).', 'error');
      return;
    }
    try {
      const { dataUrl } = await compressImageIfNeeded(file, 720, 0.85);
      setForm((prev) => ({ ...prev, avatar: dataUrl }));
      onNotify('Foto profil siap disimpan.');
    } catch {
      onNotify('Gagal memuat gambar profil.', 'error');
    } finally {
      if (avatarInputRef.current) avatarInputRef.current.value = '';
    }
  };

  const handleGenerateBio = async () => {
    const token = await getAuthToken();
    if (!token) {
      onNotify('Masuk dengan akun pemilik di Terminal untuk memakai Arie Agen.', 'error');
      return;
    }
    setGeneratingBio(true);
    try {
      const prompt = `Tulis bio singkat profesional dalam Bahasa Indonesia (maksimal 3 kalimat) untuk ${form.name}, yang bekerja sebagai ${form.title} di ${form.location}.`;
      const { ok, data } = await safeJsonFetch<{ result?: string; error?: string }>(
        '/api/ai/generate',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ prompt, type: 'bio' }),
        }
      );
      if (ok && data.result) {
        setForm((prev) => ({ ...prev, bio: String(data.result).trim() }));
        onNotify('Draf bio berhasil dibuat.');
      } else {
        onNotify(data.error || 'Asisten penulisan belum tersedia.', 'error');
      }
    } catch {
      onNotify('Tidak dapat menghubungi layanan penulisan.', 'error');
    } finally {
      setGeneratingBio(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned: UserProfile = {
      ...form,
      siteName: form.siteName.trim() || 'Web Aridop',
      name: form.name.trim() || profile.name,
    };
    onSave(cleaned, selectedTheme);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl max-h-[90vh] flex flex-col rounded-2xl bg-[#141416] border border-zinc-800 overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-zinc-800">
          <div>
            <h2 className="text-base font-semibold text-zinc-100">Pengaturan &amp; Edit Profil</h2>
            <p className="text-xs text-zinc-400 mt-0.5">
              Ubah nama website, foto profil, bio, dan tautan sosial dalam satu langkah.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800"
            aria-label="Tutup pengaturan"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-6 space-y-6">
          {/* Avatar Upload */}
          <div className="flex flex-col sm:flex-row sm:items-center gap-5 pb-6 border-b border-zinc-800/80">
            <img
              src={form.avatar}
              alt={form.name}
              referrerPolicy="no-referrer"
              className="w-20 h-20 rounded-xl object-cover bg-zinc-900 border border-zinc-800 shrink-0"
            />
            <div className="flex-1 space-y-2">
              <p className="text-sm font-medium text-zinc-100">Foto Profil</p>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  ref={avatarInputRef}
                  type="file"
                  onChange={(e) => void handleAvatarUpload(e)}
                  className="sr-only"
                />
                <button
                  type="button"
                  onClick={() => avatarInputRef.current?.click()}
                  className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-xs font-medium text-zinc-100 transition-colors"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>Unggah Foto</span>
                </button>
                <span className="text-xs text-zinc-500">JPG, PNG, atau WebP</span>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-zinc-400 mb-1.5">
                Nama Website
              </label>
              <input
                type="text"
                value={form.siteName}
                onChange={(e) => setForm({ ...form, siteName: e.target.value })}
                className="w-full px-3 py-2 text-sm rounded-lg bg-[#0A0A0B] border border-zinc-800 text-zinc-100 focus:outline-none focus:border-zinc-500"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-400 mb-1.5">
                Nama Lengkap
              </label>
              <input
                type="text"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="w-full px-3 py-2 text-sm rounded-lg bg-[#0A0A0B] border border-zinc-800 text-zinc-100 focus:outline-none focus:border-zinc-500"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-400 mb-1.5">
                Peran / Profesi Singkat
              </label>
              <input
                type="text"
                value={form.profession}
                onChange={(e) => setForm({ ...form, profession: e.target.value })}
                className="w-full px-3 py-2 text-sm rounded-lg bg-[#0A0A0B] border border-zinc-800 text-zinc-100 focus:outline-none focus:border-zinc-500"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-400 mb-1.5">
                Jabatan Saat Ini
              </label>
              <input
                type="text"
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                className="w-full px-3 py-2 text-sm rounded-lg bg-[#0A0A0B] border border-zinc-800 text-zinc-100 focus:outline-none focus:border-zinc-500"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-400 mb-1.5">
                Email
              </label>
              <input
                type="email"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                className="w-full px-3 py-2 text-sm rounded-lg bg-[#0A0A0B] border border-zinc-800 text-zinc-100 focus:outline-none focus:border-zinc-500"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-400 mb-1.5">
                Lokasi
              </label>
              <input
                type="text"
                value={form.location}
                onChange={(e) => setForm({ ...form, location: e.target.value })}
                className="w-full px-3 py-2 text-sm rounded-lg bg-[#0A0A0B] border border-zinc-800 text-zinc-100 focus:outline-none focus:border-zinc-500"
              />
            </div>
          </div>

          {/* Bio with AI helper */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-xs font-medium text-zinc-400">Ringkasan Profil</label>
              <button
                type="button"
                disabled={generatingBio}
                onClick={() => void handleGenerateBio()}
                className="inline-flex items-center gap-1.5 text-xs text-zinc-300 hover:text-white disabled:opacity-50"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>{generatingBio ? 'Arie Agen menulis...' : 'Minta Arie Agen buatkan bio'}</span>
              </button>
            </div>
            <textarea
              rows={3}
              value={form.bio}
              onChange={(e) => setForm({ ...form, bio: e.target.value })}
              className="w-full px-3 py-2 text-sm rounded-lg bg-[#0A0A0B] border border-zinc-800 text-zinc-100 focus:outline-none focus:border-zinc-500 leading-relaxed"
            />
          </div>

          {/* Accent Color */}
          <div>
            <p className="text-xs font-medium text-zinc-400 mb-2">Warna Aksen</p>
            <div className="flex flex-wrap items-center gap-2">
              {(Object.keys(THEME_MAP) as ThemeAccent[]).map((key) => {
                const item = THEME_MAP[key];
                const active = selectedTheme === key;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setSelectedTheme(key)}
                    className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                      active
                        ? 'bg-zinc-800 border-zinc-600 text-zinc-100'
                        : 'bg-[#0A0A0B] border-zinc-800 text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    <span className={`w-2.5 h-2.5 rounded-full ${item.swatch}`} />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Social Links */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-zinc-800/80">
            <div>
              <label className="block text-xs font-medium text-zinc-400 mb-1.5">Instagram</label>
              <input
                type="url"
                value={form.socials.instagram}
                onChange={(e) =>
                  setForm({ ...form, socials: { ...form.socials, instagram: e.target.value } })
                }
                className="w-full px-3 py-2 text-sm rounded-lg bg-[#0A0A0B] border border-zinc-800 text-zinc-100 focus:outline-none focus:border-zinc-500"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-zinc-400 mb-1.5">Telegram</label>
              <input
                type="url"
                value={form.socials.telegram}
                onChange={(e) =>
                  setForm({ ...form, socials: { ...form.socials, telegram: e.target.value } })
                }
                className="w-full px-3 py-2 text-sm rounded-lg bg-[#0A0A0B] border border-zinc-800 text-zinc-100 focus:outline-none focus:border-zinc-500"
              />
            </div>
          </div>

          {/* Data Utility */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-zinc-800/80">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={onExportBackup}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-xs text-zinc-300"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Ekspor Backup JSON</span>
              </button>
              <button
                type="button"
                onClick={onResetDefaults}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-xs text-zinc-400 hover:text-rose-400"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset Awal</span>
              </button>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-lg text-xs font-medium text-zinc-300 hover:text-white hover:bg-zinc-800"
              >
                Batal
              </button>
              <button
                type="submit"
                className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-medium transition-colors ${accent.button}`}
              >
                <Check className="w-4 h-4" />
                <span>Simpan</span>
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
