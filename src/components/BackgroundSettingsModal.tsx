import React, { useRef } from 'react';
import { Globe, Image as ImageIcon, Layers, RotateCcw, Sparkles, Upload, X } from 'lucide-react';
import { BackgroundMode, BackgroundSettings, ThemeAccent } from '../types';
import { DEFAULT_BACKGROUND, THEME_MAP } from '../data/defaults';
import { compressImageIfNeeded } from '../utils/storage';

interface BackgroundSettingsModalProps {
  open: boolean;
  onClose: () => void;
  settings: BackgroundSettings;
  theme: ThemeAccent;
  onChangeSettings: (next: BackgroundSettings) => void;
  onChangeTheme: (next: ThemeAccent) => void;
  onNotify: (message: string, kind?: 'success' | 'error') => void;
}

const MODE_OPTIONS: {
  id: BackgroundMode;
  label: string;
  desc: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'obsidian', label: 'Gelap Minimal', desc: 'Hitam arang bersih', icon: Layers },
  { id: 'earth', label: 'Bumi Berputar 3D', desc: 'Globe 3D & bintang', icon: Globe },
  { id: 'aurora', label: 'Cahaya Aurora', desc: 'Gradien lembut', icon: Sparkles },
  { id: 'grid', label: 'Grid Arsitektur', desc: 'Pola garis presisi', icon: Layers },
  { id: 'photo', label: 'Foto Kustom', desc: 'Latar atau globe foto', icon: ImageIcon },
];

export function BackgroundSettingsModal({
  open,
  onClose,
  settings,
  theme,
  onChangeSettings,
  onChangeTheme,
  onNotify,
}: BackgroundSettingsModalProps) {
  const earthInputRef = useRef<HTMLInputElement | null>(null);
  const bgInputRef = useRef<HTMLInputElement | null>(null);

  if (!open) return null;

  const accent = THEME_MAP[theme];

  const handleUploadImage = async (
    e: React.ChangeEvent<HTMLInputElement>,
    target: 'earthPhotoUrl' | 'customPhotoUrl'
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const isImageByType = file.type.startsWith('image/');
    const isImageByExt = /\.(png|jpe?g|webp|gif|bmp|avif)$/i.test(file.name);
    if (!isImageByType && !isImageByExt) {
      onNotify('Pilih file gambar (JPG, PNG, atau WebP).', 'error');
      return;
    }
    try {
      const { dataUrl } = await compressImageIfNeeded(file, 1440, 0.84);
      onChangeSettings({
        ...settings,
        mode: target === 'earthPhotoUrl' ? 'earth' : 'photo',
        [target]: dataUrl,
      });
      onNotify(
        target === 'earthPhotoUrl'
          ? 'Foto Bumi dipasang ke globe 3D berputar.'
          : 'Foto latar kustom berhasil diterapkan.'
      );
    } catch {
      onNotify('Gagal membaca file gambar.', 'error');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-2xl bg-[#141416] border border-zinc-800 p-6 space-y-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 border-b border-zinc-800/80 pb-4">
          <div>
            <h2 className="font-serif text-xl text-zinc-50">Tampilan &amp; Background</h2>
            <p className="text-xs text-zinc-400 mt-0.5">
              Aktifkan Bumi Berputar 3D, unggah foto Bumi sendiri, atau atur nuansa latar dan warna aksen.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800"
            aria-label="Tutup pengaturan tampilan"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Background Mode Selector */}
        <div className="space-y-2.5">
          <p className="text-xs font-medium text-zinc-300">Pilih Mode Background</p>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
            {MODE_OPTIONS.map(({ id, label, desc, icon: Icon }) => {
              const active = settings.mode === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => onChangeSettings({ ...settings, mode: id })}
                  className={`p-3 rounded-xl border text-left space-y-1 transition-colors ${
                    active
                      ? 'bg-zinc-800 border-zinc-500 text-zinc-50'
                      : 'bg-[#0A0A0B] border-zinc-800 text-zinc-300 hover:border-zinc-700'
                  }`}
                >
                  <Icon className={`w-4 h-4 ${active ? accent.text : 'text-zinc-400'}`} />
                  <p className="text-xs font-semibold">{label}</p>
                  <p className="text-[11px] text-zinc-400">{desc}</p>
                </button>
              );
            })}
          </div>
        </div>

        {/* Rotating Earth Custom Photo Upload */}
        <div className="rounded-xl bg-[#0A0A0B] border border-zinc-800 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-xs font-semibold text-zinc-100">Foto Bumi Berputar (3D Globe)</p>
              <p className="text-[11px] text-zinc-400 mt-0.5">
                Gunakan peta Bumi bawaan atau unggah foto Bumi Anda agar ikut berputar 3D.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <input
                ref={earthInputRef}
                type="file"
                onChange={(e) => void handleUploadImage(e, 'earthPhotoUrl')}
                className="sr-only"
              />
              <button
                type="button"
                onClick={() => earthInputRef.current?.click()}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium ${accent.button}`}
              >
                <Upload className="w-3.5 h-3.5" />
                <span>Unggah Foto Bumi</span>
              </button>
              {settings.earthPhotoUrl && (
                <button
                  type="button"
                  onClick={() => {
                    onChangeSettings({ ...settings, earthPhotoUrl: null });
                    onNotify('Kembali ke tekstur Bumi 3D bawaan.');
                  }}
                  className="px-2.5 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-[11px] text-zinc-300"
                >
                  Reset
                </button>
              )}
            </div>
          </div>

          <label className="flex items-center justify-between gap-4 text-xs text-zinc-400">
            <span>Kecepatan Putar Bumi</span>
            <input
              type="range"
              min={0.05}
              max={1.5}
              step={0.05}
              value={settings.earthSpeed}
              onChange={(e) =>
                onChangeSettings({ ...settings, earthSpeed: Number(e.target.value) })
              }
              className="w-40 accent-zinc-100"
            />
          </label>
        </div>

        {/* Custom Background Photo Upload */}
        <div className="rounded-xl bg-[#0A0A0B] border border-zinc-800 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-xs font-semibold text-zinc-100">Foto Latar Kustom</p>
              <p className="text-[11px] text-zinc-400 mt-0.5">
                Unggah gambar latar belakang bebas atau putar sebagai bola 3D.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <input
                ref={bgInputRef}
                type="file"
                onChange={(e) => void handleUploadImage(e, 'customPhotoUrl')}
                className="sr-only"
              />
              <button
                type="button"
                onClick={() => bgInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-xs font-medium text-zinc-100"
              >
                <ImageIcon className="w-3.5 h-3.5" />
                <span>Unggah Foto Latar</span>
              </button>
              {settings.customPhotoUrl && (
                <button
                  type="button"
                  onClick={() => {
                    onChangeSettings({ ...settings, customPhotoUrl: null, mode: 'earth' });
                    onNotify('Foto latar kustom dihapus.');
                  }}
                  className="px-2.5 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-[11px] text-zinc-300"
                >
                  Hapus
                </button>
              )}
            </div>
          </div>

          <label className="flex items-center gap-2.5 text-xs text-zinc-300 cursor-pointer">
            <input
              type="checkbox"
              checked={settings.photoRotateGlobe}
              onChange={(e) =>
                onChangeSettings({ ...settings, photoRotateGlobe: e.target.checked })
              }
              className="rounded border-zinc-600 bg-zinc-900 accent-zinc-100"
            />
            <span>Putar foto latar sebagai bola 3D (efek Bumi berputar)</span>
          </label>
        </div>

        {/* Opacity & Accent */}
        <div className="space-y-4">
          <label className="flex items-center justify-between gap-4 text-xs text-zinc-400">
            <span>Kecerahan / Opasitas Latar ({Math.round(settings.opacity * 100)}%)</span>
            <input
              type="range"
              min={0.2}
              max={1}
              step={0.05}
              value={settings.opacity}
              onChange={(e) =>
                onChangeSettings({ ...settings, opacity: Number(e.target.value) })
              }
              className="w-40 accent-zinc-100"
            />
          </label>

          <div className="space-y-2">
            <p className="text-xs font-medium text-zinc-300">Warna Aksen</p>
            <div className="flex flex-wrap items-center gap-2">
              {(Object.keys(THEME_MAP) as ThemeAccent[]).map((key) => {
                const item = THEME_MAP[key];
                const active = theme === key;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => onChangeTheme(key)}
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
        </div>

        <div className="flex items-center justify-between pt-3 border-t border-zinc-800/80">
          <button
            type="button"
            onClick={() => {
              onChangeSettings(DEFAULT_BACKGROUND);
              onNotify('Tampilan background dikembalikan ke bawaan.');
            }}
            className="inline-flex items-center gap-1.5 text-xs text-zinc-400 hover:text-zinc-100"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset Background</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className={`px-4 py-2 rounded-lg text-xs font-semibold ${accent.button}`}
          >
            Selesai
          </button>
        </div>
      </div>
    </div>
  );
}
