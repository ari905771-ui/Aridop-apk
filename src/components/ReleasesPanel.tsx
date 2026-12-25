/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { ReleaseItem, ThemeAccent } from '../types';
import { loadFromStorage, saveToStorage, STORAGE_KEYS } from '../utils/storage';
import { getHostedWebAppUrl, resolveDownloadUrl } from '../lib/api';
import { GitBranch, Download, Plus, Sparkles, CheckCircle2, Copy, Trash2, Tag, Shield, RefreshCw } from 'lucide-react';

interface ReleasesPanelProps {
  accentButtonClass: string;
  theme: ThemeAccent;
  isOwner: boolean;
  canUseFeature: boolean;
  onNotify: (msg: string) => void;
}

const DEFAULT_RELEASES: ReleaseItem[] = [
  {
    id: 'rel-3-3-0',
    version: 'v3.3.0',
    title: 'Web Aridop Ultimate Release & Stokfris AI Core',
    changelog: [
      'Menambahkan fitur Rilis Otomatis & Changelog Center untuk manajemen versi APK/ZIP.',
      'Pembaruan logo aplikasi Android di seluruh resolusi launcher (mdpi s.d. xxxhdpi).',
      'Pembersihan total situs eksternal/Dicoding dari profil dan portofolio default.',
      'Integrasi skill terhebat Stokfris ultimate dengan penanganan timeout cerdas dan retry otomatis pada Arie Agen.',
      'Optimasi performa Pop Game dan Blender 3D Add-on Exporter Pro.'
    ],
    apkUrl: '/web-aridop.apk',
    zipUrl: '/app.zip',
    date: '23 Des 2026',
    author: "arie'x_x & Stokfris Bot",
    isStable: true,
    downloadsCount: 1240,
  },
  {
    id: 'rel-3-2-0',
    version: 'v3.2.0',
    title: 'Pop Game 504 Fix & 3D Game Studio Upgrade',
    changelog: [
      'Memperbaiki error 504 pada Pop Game server proxy.',
      'Menambahkan 3D Game Studio dengan custom XPS/OBJ mesh loader dan rotasi gizmo.',
      'Peningkatan sistem otentikasi APK Bridge com.apk.heckking://auth.'
    ],
    apkUrl: '/web-aridop.apk',
    zipUrl: '/app.zip',
    date: '20 Des 2026',
    author: "arie'x_x",
    isStable: true,
    downloadsCount: 890,
  },
  {
    id: 'rel-3-1-0',
    version: 'v3.1.0',
    title: 'Terminal & Multi-Skill Premium Architecture',
    changelog: [
      'Peluncuran Hidden Terminal interaktif dengan prompt perintah instan.',
      'Sistem pembelian skill premium (Katalis Skill) dengan harga seimbang.',
      'Sinkronisasi Capacitor Android 7 untuk pembungkusan APK native.'
    ],
    apkUrl: '/web-aridop.apk',
    zipUrl: '/app.zip',
    date: '15 Des 2026',
    author: "arie'x_x",
    isStable: false,
    downloadsCount: 540,
  },
];

export default function ReleasesPanel({ accentButtonClass, isOwner, canUseFeature, onNotify }: ReleasesPanelProps) {
  const [releases, setReleases] = useState<ReleaseItem[]>(() => {
    return loadFromStorage<ReleaseItem[]>(STORAGE_KEYS.releases, DEFAULT_RELEASES);
  });

  const [isGenerating, setIsGenerating] = useState(false);
  const [newVersionInput, setNewVersionInput] = useState('v3.4.0');
  const [newTitleInput, setNewTitleInput] = useState('Stokfris Ultimate AI & Auto-Release Edition');
  const [customChangelog, setCustomChangelog] = useState('Optimalisasi engine AI Stokfris,\nPeningkatan kecepatan build APK otomatis,\nPenambahan fitur rilis satu klik.');

  const saveReleases = (updated: ReleaseItem[]) => {
    setReleases(updated);
    saveToStorage(STORAGE_KEYS.releases, updated);
  };

  const handleAutoGenerateRelease = () => {
    if (!isOwner && !canUseFeature) {
      onNotify('Fitur Rilis Otomatis memerlukan akses penuh atau skill premium Stokfris.');
      return;
    }

    setIsGenerating(true);
    setTimeout(() => {
      const lines = customChangelog.split('\n').map(s => s.trim()).filter(Boolean);
      const newRelease: ReleaseItem = {
        id: `rel-${Date.now()}`,
        version: newVersionInput.startsWith('v') ? newVersionInput : `v${newVersionInput}`,
        title: newTitleInput || 'Web Aridop Automatic Release',
        changelog: lines.length > 0 ? lines : ['Pembaruan otomatis engine sistem dan sinkronisasi APK.'],
        apkUrl: '/web-aridop.apk',
        zipUrl: '/app.zip',
        date: new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' }),
        author: "arie'x_x (Stokfris Bot AI)",
        isStable: true,
        downloadsCount: 1,
      };

      const next = [newRelease, ...releases];
      saveReleases(next);
      setIsGenerating(false);
      onNotify(`Berhasil membuat rilis ${newRelease.version} secara otomatis!`);
    }, 800);
  };

  const handleDeleteRelease = (id: string) => {
    if (!isOwner) {
      onNotify('Hanya pemilik (admin) yang dapat menghapus rilis.');
      return;
    }
    const next = releases.filter(r => r.id !== id);
    saveReleases(next);
    onNotify('Rilis berhasil dihapus.');
  };

  const handleCopyMarkdown = (release: ReleaseItem) => {
    const baseUrl = getHostedWebAppUrl();
    const apkAbs = /^https?:\/\//i.test(release.apkUrl) ? release.apkUrl : `${baseUrl}${release.apkUrl.startsWith('/') ? '' : '/'}${release.apkUrl}`;
    const zipAbs = /^https?:\/\//i.test(release.zipUrl) ? release.zipUrl : `${baseUrl}${release.zipUrl.startsWith('/') ? '' : '/'}${release.zipUrl}`;
    const md = `### Release ${release.version}: ${release.title}\n*Tanggal:* ${release.date} | *Author:* ${release.author}\n\n**Changelog:**\n${release.changelog.map(c => `- ${c}`).join('\n')}\n\n[Unduh APK (${release.version})](${apkAbs}) | [Unduh Source ZIP](${zipAbs})`;
    if (navigator.clipboard?.writeText) {
      void navigator.clipboard
        .writeText(md)
        .then(() => onNotify(`Catatan rilis ${release.version} disalin ke clipboard!`))
        .catch(() => onNotify('Tidak dapat mengakses clipboard browser/APK.'));
    } else {
      onNotify('Clipboard tidak tersedia di perangkat ini.');
    }
  };

  return (
    <div className="max-w-6xl mx-auto px-4 py-8 space-y-8">
      {/* Header Banner */}
      <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-zinc-900 via-zinc-900/90 to-zinc-950 border border-zinc-800 p-8 shadow-2xl">
        <div className="absolute -right-12 -top-12 w-64 h-64 bg-cyan-500/10 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute -left-12 -bottom-12 w-64 h-64 bg-indigo-500/10 rounded-full blur-3xl pointer-events-none" />

        <div className="relative z-10 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-cyan-500/10 border border-cyan-500/20 text-cyan-400 text-xs font-mono font-medium">
              <Sparkles className="w-3.5 h-3.5 animate-spin" />
              STOKFRIS AI RELEASE AUTOMATION
            </div>
            <h1 className="text-3xl font-extrabold text-zinc-50 tracking-tight flex items-center gap-3">
              <GitBranch className="w-8 h-8 text-cyan-400" />
              Pusat Rilis & Changelog Otomatis
            </h1>
            <p className="text-zinc-400 text-sm max-w-2xl leading-relaxed">
              Kelola, buat, dan distribusikan rilis APK native dan source ZIP secara otomatis dengan integrasi AI Stokfris. Setiap rilis diverifikasi dan dikemas secara instan untuk Android 10–17+.
            </p>
          </div>

          <div className="flex items-center gap-3 bg-zinc-950/80 border border-zinc-800/80 px-5 py-4 rounded-xl shadow-inner">
            <div className="text-right">
              <p className="text-xs text-zinc-400">Total Rilis Aktif</p>
              <p className="text-2xl font-bold font-mono text-zinc-50">{releases.length}</p>
            </div>
            <div className="w-10 h-10 rounded-lg bg-cyan-500/10 text-cyan-400 flex items-center justify-center font-bold">
              <Tag className="w-5 h-5" />
            </div>
          </div>
        </div>
      </div>

      {/* Auto Release Generator Card */}
      {(isOwner || canUseFeature) ? (
        <div className="bg-zinc-900/80 border border-zinc-800/80 rounded-2xl p-6 shadow-xl space-y-6">
          <div className="flex items-center justify-between border-b border-zinc-800 pb-4">
            <div className="flex items-center gap-2 text-zinc-100 font-semibold">
              <Plus className="w-5 h-5 text-cyan-400" />
              <span>Generator Rilis & Changelog Otomatis (Stokfris AI)</span>
            </div>
            <span className="text-xs font-mono px-2.5 py-1 rounded bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
              Auto-Pack Ready
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="text-xs font-mono text-zinc-400">Versi Rilis (Semantic Version)</label>
              <input
                type="text"
                value={newVersionInput}
                onChange={(e) => setNewVersionInput(e.target.value)}
                placeholder="v3.4.0"
                className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2.5 text-sm text-zinc-100 focus:outline-none focus:border-cyan-500 font-mono"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-mono text-zinc-400">Judul Rilis</label>
              <input
                type="text"
                value={newTitleInput}
                onChange={(e) => setNewTitleInput(e.target.value)}
                placeholder="Judul rilis utama..."
                className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2.5 text-sm text-zinc-100 focus:outline-none focus:border-cyan-500"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-mono text-zinc-400">Changelog (Poin per baris)</label>
            <textarea
              rows={3}
              value={customChangelog}
              onChange={(e) => setCustomChangelog(e.target.value)}
              placeholder="Tulis changelog per baris..."
              className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2.5 text-sm text-zinc-100 focus:outline-none focus:border-cyan-500 font-mono leading-relaxed"
            />
          </div>

          <div className="flex justify-end gap-3 pt-2">
            <button
              onClick={handleAutoGenerateRelease}
              disabled={isGenerating}
              className={`inline-flex items-center gap-2 px-6 py-3 rounded-xl font-semibold text-sm transition-all shadow-lg ${
                isGenerating ? 'bg-zinc-800 text-zinc-500 cursor-not-allowed' : `${accentButtonClass} active:scale-95`
              }`}
            >
              {isGenerating ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
              {isGenerating ? 'Menyusun Rilis Otomatis...' : 'Buat & Publikasikan Rilis Baru'}
            </button>
          </div>
        </div>
      ) : (
        <div className="bg-zinc-900/60 border border-amber-500/20 rounded-2xl p-6 text-center space-y-3">
          <Shield className="w-8 h-8 text-amber-400 mx-auto" />
          <h2 className="text-lg font-semibold text-zinc-100">Fitur Rilis Otomatis Terkunci</h2>
          <p className="text-sm text-zinc-400 max-w-md mx-auto">
            Gunakan Akses Penuh atau aktifkan skill Stokfris Ultimate untuk dapat membuat dan menerbitkan rilis aplikasi secara otomatis.
          </p>
        </div>
      )}

      {/* Releases List */}
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <h2 className="text-xl font-bold text-zinc-50 flex items-center gap-2">
            <Tag className="w-5 h-5 text-cyan-400" />
            Riwayat Rilis & Artefak APK
          </h2>
          <span className="text-xs font-mono text-zinc-400">Menampilkan {releases.length} versi</span>
        </div>

        <div className="space-y-4">
          {releases.map((rel) => (
            <div
              key={rel.id}
              className="bg-zinc-900/80 border border-zinc-800/80 rounded-2xl p-6 hover:border-zinc-700 transition-all shadow-lg space-y-4"
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-zinc-800/80 pb-4">
                <div className="flex items-center gap-3">
                  <span className="px-3 py-1 rounded-lg bg-cyan-500/10 border border-cyan-500/20 text-cyan-400 font-mono font-bold text-sm">
                    {rel.version}
                  </span>
                  <div>
                    <h3 className="text-lg font-bold text-zinc-50">{rel.title}</h3>
                    <p className="text-xs text-zinc-400">
                      Dirilis pada {rel.date} oleh <span className="text-zinc-300 font-medium">{rel.author}</span>
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  {rel.isStable && (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-xs font-medium">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Stable
                    </span>
                  )}
                  <span className="text-xs font-mono text-zinc-400 bg-zinc-950 px-3 py-1 rounded-lg border border-zinc-800">
                    {rel.downloadsCount} unduhan
                  </span>
                </div>
              </div>

              {/* Changelog items */}
              <div className="space-y-2">
                <p className="text-xs font-mono text-zinc-400 uppercase tracking-wider">Catatan Perubahan (Changelog):</p>
                <ul className="space-y-1.5 text-sm text-zinc-300">
                  {rel.changelog.map((item, idx) => (
                    <li key={idx} className="flex items-start gap-2">
                      <span className="text-cyan-400 mt-0.5">•</span>
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>

              {/* Actions & Downloads */}
              <div className="flex flex-wrap items-center justify-between gap-4 pt-4 border-t border-zinc-800/80">
                <div className="flex flex-wrap items-center gap-3">
                  <a
                    href={resolveDownloadUrl(rel.apkUrl)}
                    download="web-aridop.apk"
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-cyan-500/10 border border-cyan-500/30 text-cyan-400 hover:bg-cyan-500/20 text-xs font-semibold transition-all"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Unduh APK ({rel.version})
                  </a>
                  <a
                    href={resolveDownloadUrl(rel.zipUrl)}
                    download="app.zip"
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-zinc-800 border border-zinc-700 text-zinc-300 hover:bg-zinc-700 text-xs font-semibold transition-all"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Source ZIP
                  </a>
                  <button
                    onClick={() => handleCopyMarkdown(rel)}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-zinc-800 border border-zinc-700 text-zinc-300 hover:bg-zinc-700 text-xs font-semibold transition-all"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    Salin Markdown
                  </button>
                </div>

                {isOwner && (
                  <button
                    onClick={() => handleDeleteRelease(rel.id)}
                    className="p-2 rounded-xl text-rose-400 hover:bg-rose-500/10 transition-all"
                    title="Hapus Rilis"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
