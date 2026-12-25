import React, { useEffect, useRef, useState } from 'react';
import { User } from 'firebase/auth';
import {
  Clapperboard,
  Download,
  Film,
  Image as ImageIcon,
  Mic,
  Play,
  RefreshCw,
  Sparkles,
  Square,
  Volume2,
  VolumeX,
  Wand2,
  X,
} from 'lucide-react';
import { safeJsonFetch } from '../lib/api';
import {
  compressImageIfNeeded,
  downloadBlob,
  downloadTextFile,
  triggerDownload,
} from '../utils/storage';
import {
  VideoAspectRatio,
  VideoMotionStyle,
  extractSubtitleLines,
  renderPhotoToAnimeVideo,
} from '../utils/animeVideoRenderer';
import { TabId } from '../types';

export type ArieVideoModelId =
  | 'seedance-2.5'
  | 'seedance-2.5-draft'
  | 'seedance-2.5-flash'
  | 'seedance-2.6'
  | 'magi-2'
  | 'gemini-omni-flash'
  | 'kling-4.0'
  | 'kling-4.5-preview'
  | 'seedance-v2';

export interface ArieVideoModelMeta {
  id: ArieVideoModelId;
  name: string;
  speed: string;
  badge?: string;
  description: string;
}

export const ARIE_VIDEO_MODELS: ArieVideoModelMeta[] = [
  { id: 'seedance-2.5-draft', name: 'Seedance 2.5 Draft', speed: '0.47x', badge: 'Draft', description: 'Cepat & efisien untuk pratinjau storyboard anime.' },
  { id: 'seedance-2.5', name: 'Seedance 2.5', speed: '1.04x', description: 'Model standar pembuatan anime beresolusi tinggi.' },
  { id: 'seedance-2.5-flash', name: 'Seedance 2.5 Flash', speed: '0.68x', description: 'Generasi kilat untuk gerak aksi cepat.' },
  { id: 'seedance-2.6', name: 'Seedance 2.6', speed: '1.13x', badge: 'New', description: 'Model terbaru dengan konsistensi karakter anime konsisten.' },
  { id: 'magi-2', name: 'Magi 2', speed: '0.36x', badge: 'New', description: 'Ahli visualisasi sinematik fantasi & efek magis.' },
  { id: 'gemini-omni-flash', name: 'Gemini Omni 1.2 Flash', speed: '0.31x', badge: 'New', description: 'Model multimodal cepat untuk transisi foto ke video.' },
  { id: 'kling-4.0', name: 'Kling 4.0', speed: '0.71x', description: 'Dinamika fisika & ekspresi wajah realistis.' },
  { id: 'kling-4.5-preview', name: 'Kling 4.5 Preview', speed: '1.11x', badge: 'New', description: 'Pratinjau eksperimental detail ultra-halus.' },
  { id: 'seedance-v2', name: 'Seedance v2', speed: '0.68x', description: 'Generasi klasik stabil.' },
];

interface ArieVideoPanelProps {
  user: User | null;
  authReady: boolean;
  isOwner: boolean;
  hasFullAccess: boolean;
  accentButtonClass: string;
  onLoginClick: () => void;
  onNotify: (message: string, kind?: 'success' | 'error') => void;
  onNavigate?: (tab: TabId) => void;
  onOpenTerminal?: () => void;
}

interface GeneratedVideoItem {
  id: string;
  prompt: string;
  modelName: string;
  videoUrl?: string;
  videoBlob?: Blob;
  videoExt?: 'webm' | 'mp4';
  posterDataUrl?: string;
  sourceImageUrl?: string;
  durationSec?: number;
  hasAudio?: boolean;
  script: string;
  dubbingText: string;
  createdAt: string;
}

function buildLocalFallbackScript(promptText: string, modelName: string, dubbingVoice: string): string {
  const core = promptText || 'Karakter utama muncul dengan efek pencahayaan anime sinematik.';
  return [
    `Scene 1 (Wide Shot · ${modelName}): Kamera perlahan mendekat menampilkan suasana dramatis. ${core}`,
    `Scene 2 (Close Up Dynamic): Ekspresi karakter tegas dengan efek speed lines, kilau partikel cahaya, dan gradasi warna senja sinematik.`,
    `Scene 3 (Climax & Outro): Kamera bergerak mengikuti aksi utama lalu memudar halus ke layar penutup Arie X.X.`,
    `Dubbing (${dubbingVoice}): "${core}"`,
  ].join('\n\n');
}

export function ArieVideoPanel({
  user,
  isOwner,
  hasFullAccess,
  accentButtonClass,
  onLoginClick,
  onNotify,
  onNavigate,
  onOpenTerminal,
}: ArieVideoPanelProps) {
  const isVerifiedUser = Boolean(user && user.emailVerified);
  const [selectedModel, setSelectedModel] = useState<ArieVideoModelId>('seedance-2.5-draft');
  const [prompt, setPrompt] = useState('');
  const [dubbingVoice, setDubbingVoice] = useState('Animenya Arie (Semangat & Dinamis)');
  const [aspectRatio, setAspectRatio] = useState<VideoAspectRatio>('16:9');
  const [durationSec, setDurationSec] = useState<number>(6);
  const [motionStyle, setMotionStyle] = useState<VideoMotionStyle>('zoom-in');
  const [busy, setBusy] = useState(false);
  const [renderPhase, setRenderPhase] = useState('');
  const [renderProgress, setRenderProgress] = useState(0);
  const [renderingItemId, setRenderingItemId] = useState<string | null>(null);
  const [speakingId, setSpeakingId] = useState<string | null>(null);

  const [sourceImage, setSourceImage] = useState<{
    base64: string;
    mimeType: string;
    name: string;
    dataUrl: string;
  } | null>(null);
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const createdBlobUrlsRef = useRef<string[]>([]);

  const [history, setHistory] = useState<GeneratedVideoItem[]>([
    {
      id: 'vid-default-1',
      prompt: 'Duel Gorengan Episode 1: Awrey menantang lomba makan gorengan di warung malam dengan gaya anime aksi sinematik.',
      modelName: 'Seedance 2.5 Draft',
      script: 'Scene 1: Warung malam berkabut tipis. Awrey datang dengan jaket ikonik, menatap tajam ke piring gorengan panas.\nScene 2: Musik latar bertema pertarungan epik berpadu suara kriuk gorengan renyah.',
      dubbingText: 'Narator (Suara Arie X.X): "Pertarungan legendaris dimulai! Siapa yang mampu menghabiskan sepuluh tahu crispy dalam satu napas?"',
      createdAt: 'Baru saja',
    },
  ]);

  useEffect(() => {
    return () => {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
      createdBlobUrlsRef.current.forEach((url) => URL.revokeObjectURL(url));
      createdBlobUrlsRef.current = [];
    };
  }, []);

  const handleImageAttach = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/') && !/\.(png|jpe?g|webp|gif|bmp|avif)$/i.test(file.name)) {
      onNotify('Pilih berkas gambar yang valid (JPG, PNG, WebP, GIF).', 'error');
      if (imageInputRef.current) imageInputRef.current.value = '';
      return;
    }
    try {
      const { dataUrl } = await compressImageIfNeeded(file, 1080, 0.85);
      const commaIdx = dataUrl.indexOf(',');
      const header = dataUrl.substring(5, commaIdx);
      const mimeType = header.split(';')[0] || 'image/png';
      const base64 = dataUrl.substring(commaIdx + 1);
      setSourceImage({ base64, mimeType, name: file.name, dataUrl });
      onNotify('Foto berhasil dilampirkan dan siap dirender ke video anime.');
    } catch {
      onNotify('Gagal membaca berkas gambar.', 'error');
    } finally {
      if (imageInputRef.current) imageInputRef.current.value = '';
    }
  };

  const handleSpeakDubbing = (item: GeneratedVideoItem) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      onNotify('Browser ini belum mendukung pemutar suara dubbing otomatis.', 'error');
      return;
    }
    if (speakingId === item.id) {
      window.speechSynthesis.cancel();
      setSpeakingId(null);
      return;
    }
    window.speechSynthesis.cancel();
    const cleanText = `${item.dubbingText} ${item.script}`
      .replace(/[#*`_]+/g, '')
      .slice(0, 500);
    const utterance = new SpeechSynthesisUtterance(cleanText);
    utterance.lang = 'id-ID';
    const voices = window.speechSynthesis.getVoices();
    const idVoice = voices.find((v) => v.lang.toLowerCase().startsWith('id'));
    if (idVoice) utterance.voice = idVoice;
    utterance.rate = dubbingVoice.includes('Semangat') ? 1.08 : dubbingVoice.includes('Mentor') ? 0.92 : 1.0;
    utterance.pitch = dubbingVoice.includes('Ceria') ? 1.2 : dubbingVoice.includes('Berat') ? 0.82 : 1.0;
    utterance.onend = () => setSpeakingId(null);
    utterance.onerror = () => {
      setSpeakingId(null);
      onNotify('Gagal memutar suara dubbing di perangkat ini.', 'error');
    };
    setSpeakingId(item.id);
    window.speechSynthesis.speak(utterance);
  };

  const renderVideoForItem = async (
    target: {
      prompt: string;
      modelName: string;
      script: string;
      dubbingText: string;
      imageDataUrl?: string | null;
    },
    aspect: VideoAspectRatio,
    duration: number,
    motion: VideoMotionStyle
  ) => {
    const subtitles = extractSubtitleLines(
      `${target.script}\n${target.dubbingText}`,
      target.prompt || 'Arie X.X Anime Studio'
    );
    const rendered = await renderPhotoToAnimeVideo({
      imageDataUrl: target.imageDataUrl,
      title: target.prompt || 'Arie X.X Anime Video',
      subtitleLines: subtitles,
      modelName: target.modelName,
      dubbingVoice,
      aspectRatio: aspect,
      durationSec: duration,
      motionStyle: motion,
      onProgress: (pct) => setRenderProgress(pct),
    });
    createdBlobUrlsRef.current.push(rendered.url);
    return rendered;
  };

  const handleRenderExisting = async (item: GeneratedVideoItem) => {
    if (busy || renderingItemId) return;
    setRenderingItemId(item.id);
    setRenderProgress(0);
    setRenderPhase(`Merender video "${item.modelName}"...`);
    try {
      const rendered = await renderVideoForItem(
        {
          prompt: item.prompt,
          modelName: item.modelName,
          script: item.script,
          dubbingText: item.dubbingText,
          imageDataUrl: item.sourceImageUrl ?? sourceImage?.dataUrl ?? null,
        },
        aspectRatio,
        durationSec,
        motionStyle
      );
      setHistory((prev) =>
        prev.map((row) =>
          row.id === item.id
            ? {
                ...row,
                videoUrl: rendered.url,
                videoBlob: rendered.blob,
                videoExt: rendered.ext,
                posterDataUrl: rendered.posterDataUrl,
                durationSec: rendered.durationSec,
                hasAudio: rendered.hasAudio,
                sourceImageUrl: row.sourceImageUrl ?? sourceImage?.dataUrl ?? undefined,
              }
            : row
        )
      );
      onNotify(
        rendered.hasAudio
          ? `Video anime (.${rendered.ext}) dengan audio musik & SFX selesai dirender!`
          : `Video anime (.${rendered.ext}) selesai dirender (browser tidak mendukung perekaman audio lokal).`
      );
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Gagal merender foto ke video.',
        'error'
      );
    } finally {
      setRenderingItemId(null);
      setRenderPhase('');
      setRenderProgress(0);
    }
  };

  const handleDownloadVideo = (item: GeneratedVideoItem) => {
    if (!item.videoBlob) {
      void handleRenderExisting(item);
      return;
    }
    const ext = item.videoExt || 'webm';
    downloadBlob(item.videoBlob, `arie-xx-anime-${item.id}.${ext}`);
    onNotify(`Mengunduh video anime (.${ext})...`);
  };

  const handleDownloadScript = (item: GeneratedVideoItem) => {
    const content = [
      `ARIE X.X ANIME VIDEO & DUBBING STUDIO`,
      `Model: ${item.modelName}`,
      `Waktu: ${item.createdAt}`,
      ``,
      `Prompt Cerita:`,
      item.prompt,
      ``,
      `Naskah Visual Scene & Storyboard:`,
      item.script,
      ``,
      `Skrip Dubbing & Voiceover:`,
      item.dubbingText,
    ].join('\n');
    downloadTextFile(content, `arie-xx-naskah-${item.id}.txt`);
    onNotify('Naskah & skrip dubbing (.txt) berhasil diunduh.');
  };

  const handleRenderDirectOnly = async (customSuccessMessage?: string) => {
    const cleaned = prompt.trim();
    if (!cleaned && !sourceImage) {
      onNotify('Unggah foto atau tulis deskripsi adegan terlebih dahulu.', 'error');
      return;
    }
    const modelMeta = ARIE_VIDEO_MODELS.find((m) => m.id === selectedModel) || ARIE_VIDEO_MODELS[0];
    const titleText = cleaned || 'Konversi Foto ke Video Anime';
    const script = buildLocalFallbackScript(titleText, modelMeta.name, dubbingVoice);
    const dubbingText = `Dubbing Profil (${dubbingVoice}): "${titleText.slice(0, 140)}"`;
    const imageUrl = sourceImage?.dataUrl ?? null;

    setBusy(true);
    setRenderProgress(0);
    setRenderPhase('Merender foto ke video anime...');
    try {
      const rendered = await renderVideoForItem(
        {
          prompt: titleText,
          modelName: modelMeta.name,
          script,
          dubbingText,
          imageDataUrl: imageUrl,
        },
        aspectRatio,
        durationSec,
        motionStyle
      );
      const newItem: GeneratedVideoItem = {
        id: `vid-${Date.now()}`,
        prompt: titleText,
        modelName: modelMeta.name,
        videoUrl: rendered.url,
        videoBlob: rendered.blob,
        videoExt: rendered.ext,
        posterDataUrl: rendered.posterDataUrl,
        sourceImageUrl: imageUrl ?? undefined,
        durationSec: rendered.durationSec,
        hasAudio: rendered.hasAudio,
        script,
        dubbingText,
        createdAt: new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }),
      };
      setHistory((prev) => [newItem, ...prev]);
      setPrompt('');
      setSourceImage(null);
      onNotify(
        customSuccessMessage ||
          (rendered.hasAudio
            ? `Video anime (.${rendered.ext}) dengan audio musik & SFX selesai dirender!`
            : `Video anime (.${rendered.ext}) selesai dirender dan siap diputar/diunduh!`)
      );
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Gagal merender video dari foto.',
        'error'
      );
    } finally {
      setBusy(false);
      setRenderPhase('');
      setRenderProgress(0);
    }
  };

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = prompt.trim();
    if (!cleaned && !sourceImage) {
      onNotify('Masukkan deskripsi cerita atau unggah foto terlebih dahulu.', 'error');
      return;
    }

    const modelMeta = ARIE_VIDEO_MODELS.find((m) => m.id === selectedModel) || ARIE_VIDEO_MODELS[0];
    const currentImage = sourceImage;
    const titleText = cleaned || 'Konversi Foto ke Video Anime';

    // If user is not signed in, render local photo-to-video right away instead of blocking them
    if (!user || !isVerifiedUser) {
      await handleRenderDirectOnly(
        'Video lokal dengan animasi aksi & audio selesai dirender! Login Google bila ingin naskah AI otomatis dari server.'
      );
      return;
    }

    setBusy(true);
    setRenderProgress(5);
    setRenderPhase('Membuat storyboard & skrip dubbing dengan Arie X.X...');

    let script = '';
    let dubbingText = `Dubbing Profil (${dubbingVoice}): "Aksi sinematik dirender dengan ${modelMeta.name}."`;
    let usedFallback = false;

    try {
      const idToken = await user.getIdToken();
      const { ok, data } = await safeJsonFetch<{ result?: string; error?: string }>(
        '/api/ai/generate',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({
            prompt: `[ARIE X.X ANIME VIDEO STUDIO - Model: ${modelMeta.name}] Buat naskah video anime sinematik dan skrip dubbing suara profesional berdasarkan cerita berikut: "${titleText}". Berikan hasil singkat & padat dalam dua bagian: 1) Naskah Visual per Scene, 2) Skrip Dubbing Suara (${dubbingVoice}).`,
            type: 'terminal',
            skill: 'gamedev',
            image: currentImage ? { base64: currentImage.base64, mimeType: currentImage.mimeType } : undefined,
          }),
        }
      );

      if (ok && data.result) {
        script = String(data.result).trim();
        const dubMatch = script.match(/(?:Dubbing|Voiceover|Narator)[^\n]*:\s*(.+)/i);
        if (dubMatch?.[1]) {
          dubbingText = `${dubbingVoice}: ${dubMatch[1].trim()}`;
        }
      } else {
        usedFallback = true;
        script = buildLocalFallbackScript(titleText, modelMeta.name, dubbingVoice);
        dubbingText = `Dubbing Profil (${dubbingVoice}): "${titleText.slice(0, 140)}"`;
      }
    } catch {
      usedFallback = true;
      script = buildLocalFallbackScript(titleText, modelMeta.name, dubbingVoice);
      dubbingText = `Dubbing Profil (${dubbingVoice}): "${titleText.slice(0, 140)}"`;
    }

    // Step 2: Render actual playable/downloadable video from the photo (or stylized backdrop)
    setRenderPhase('Merender foto menjadi video anime...');
    setRenderProgress(10);
    try {
      const rendered = await renderVideoForItem(
        {
          prompt: titleText,
          modelName: modelMeta.name,
          script,
          dubbingText,
          imageDataUrl: currentImage?.dataUrl ?? null,
        },
        aspectRatio,
        durationSec,
        motionStyle
      );

      const newItem: GeneratedVideoItem = {
        id: `vid-${Date.now()}`,
        prompt: titleText,
        modelName: modelMeta.name,
        videoUrl: rendered.url,
        videoBlob: rendered.blob,
        videoExt: rendered.ext,
        posterDataUrl: rendered.posterDataUrl,
        sourceImageUrl: currentImage?.dataUrl ?? undefined,
        durationSec: rendered.durationSec,
        hasAudio: rendered.hasAudio,
        script,
        dubbingText,
        createdAt: new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }),
      };
      setHistory((prev) => [newItem, ...prev]);
      setPrompt('');
      setSourceImage(null);
      onNotify(
        usedFallback
          ? `Video anime (.${rendered.ext}) berhasil dirender (storyboard lokal karena server AI sedang sibuk).`
          : `Video anime (.${rendered.ext}) & skrip dubbing berhasil diselesaikan oleh Arie X.X!`
      );
    } catch (renderErr) {
      const newItem: GeneratedVideoItem = {
        id: `vid-${Date.now()}`,
        prompt: titleText,
        modelName: modelMeta.name,
        sourceImageUrl: currentImage?.dataUrl ?? undefined,
        script,
        dubbingText,
        createdAt: new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }),
      };
      setHistory((prev) => [newItem, ...prev]);
      onNotify(
        renderErr instanceof Error
          ? `Naskah selesai, tetapi render video gagal: ${renderErr.message}`
          : 'Naskah selesai, tetapi render video gagal di perangkat ini.',
        'error'
      );
    } finally {
      setBusy(false);
      setRenderPhase('');
      setRenderProgress(0);
    }
  };

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 space-y-8">
      {/* Top Banner */}
      <div className="rounded-2xl bg-gradient-to-r from-blue-950/70 via-[#141418] to-purple-950/60 border border-blue-500/35 p-6 sm:p-8 flex flex-col md:flex-row items-start md:items-center justify-between gap-6 shadow-2xl">
        <div className="space-y-2">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-blue-500/15 border border-blue-500/35 text-xs font-medium text-blue-300">
            <Sparkles className="w-3.5 h-3.5 text-blue-400" />
            <span>Arie X.X — AI Video &amp; Dubbing Studio</span>
          </div>
          <h1 className="font-serif text-2xl sm:text-3xl text-zinc-50 tracking-tight">
            Wujudkan Anime dari Foto ke Video &amp; Dubbing Profesional
          </h1>
          <p className="text-xs sm:text-sm text-zinc-400 max-w-2xl leading-relaxed">
            Mode gratis bawaan merender <strong className="text-zinc-200">animasi 3-scene aksi</strong> (efek slash, hujan, api, speed lines sesuai prompt) lengkap dengan <strong className="text-zinc-200">audio musik &amp; SFX</strong> serta dubbing suara langsung di perangkat. (Video AI generatif penuh seperti Gemini Omni / Seedance / Kling membutuhkan API key berbayar.)
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {onNavigate && (
            <button
              type="button"
              onClick={() => onNavigate('popgame')}
              className="px-3 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-xs font-semibold text-white shadow-md transition-colors"
            >
              Buka Pop Game
            </button>
          )}
          {onOpenTerminal && (
            <button
              type="button"
              onClick={onOpenTerminal}
              className="px-3 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-xs font-semibold text-zinc-100 shadow-md transition-colors"
            >
              Buka Terminal
            </button>
          )}
          <span className="px-3 py-1.5 rounded-xl text-xs font-mono bg-zinc-900 border border-zinc-800 text-zinc-300">
            {isOwner ? 'Admin · Akses Tanpa Batas' : hasFullAccess ? 'Full Akses Aktif' : 'Mode Kreator'}
          </span>
        </div>
      </div>

      {/* Model Selector Strip */}
      <div className="space-y-3">
        <label className="block text-xs font-medium text-zinc-400">
          Pilih Mesin AI Video &amp; Animasi:
        </label>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
          {ARIE_VIDEO_MODELS.map((m) => {
            const active = selectedModel === m.id;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => setSelectedModel(m.id)}
                className={`flex flex-col text-left p-3 rounded-xl border transition-all relative ${
                  active
                    ? 'bg-blue-600/20 border-blue-500 text-white shadow-lg'
                    : 'bg-[#141416] border-zinc-800 text-zinc-300 hover:border-zinc-700 hover:text-zinc-100'
                }`}
              >
                {m.badge && (
                  <span className="absolute top-2.5 right-2.5 px-1.5 py-0.5 rounded text-[9px] font-semibold bg-blue-500/30 text-blue-300">
                    {m.badge}
                  </span>
                )}
                <span className="text-xs font-semibold pr-10">{m.name}</span>
                <span className="text-[10px] text-zinc-400 mt-1">{m.speed} speed</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Main Form Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Input Column */}
        <div className="lg:col-span-5 rounded-2xl bg-[#141416] border border-zinc-800 p-6 space-y-5 shadow-xl">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-zinc-100 flex items-center gap-2">
              <Film className="w-4 h-4 text-blue-400" />
              <span>Buat Video &amp; Dubbing Baru</span>
            </h2>
            <span className="text-[11px] text-zinc-400 font-mono">Arie X.X Engine</span>
          </div>

          <form onSubmit={handleGenerate} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-zinc-400 mb-1.5">
                Unggah Foto Referensi (Photo-to-Video)
              </label>
              {sourceImage ? (
                <div className="flex items-center gap-3 p-2.5 rounded-xl bg-[#0A0A0B] border border-zinc-800">
                  <img
                    src={sourceImage.dataUrl}
                    alt="Source"
                    className="w-14 h-14 rounded-lg object-cover border border-zinc-700"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="text-xs text-zinc-200 font-medium truncate">{sourceImage.name}</p>
                    <p className="text-[10px] text-emerald-400">Siap dirender ke animasi video</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSourceImage(null)}
                    className="p-1.5 rounded text-zinc-400 hover:text-rose-400"
                    aria-label="Hapus foto"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => imageInputRef.current?.click()}
                  className="w-full py-5 px-4 rounded-xl border border-dashed border-zinc-700 hover:border-blue-500/70 bg-[#0A0A0B] text-center text-xs text-zinc-400 flex flex-col items-center justify-center gap-2 transition-colors"
                >
                  <ImageIcon className="w-5 h-5 text-blue-400" />
                  <span>Klik untuk pilih foto / gambar anime</span>
                  <span className="text-[10px] text-zinc-600">JPG, PNG, WebP · otomatis dianimasikan ke video</span>
                  <input
                    ref={imageInputRef}
                    type="file"
                    accept="image/*"
                    onChange={handleImageAttach}
                    className="hidden"
                  />
                </button>
              )}
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-400 mb-1.5">
                Jelaskan Cerita atau Adegan Video Anda
              </label>
              <textarea
                rows={4}
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                placeholder="Contoh: Awrey tersenyum penuh semangat di bawah langit senja kota cyberpunk, lalu melompat ke atap gedung dengan efek partikel neon..."
                className="w-full px-3.5 py-2.5 text-xs rounded-xl bg-[#0A0A0B] border border-zinc-800 text-zinc-100 placeholder-zinc-600 focus:outline-none focus:border-blue-500 leading-relaxed"
              />
            </div>

            {/* Video Render Controls */}
            <div className="grid grid-cols-3 gap-2.5">
              <div>
                <label className="block text-[11px] font-medium text-zinc-400 mb-1">Rasio</label>
                <select
                  value={aspectRatio}
                  onChange={(e) => setAspectRatio(e.target.value as VideoAspectRatio)}
                  className="w-full px-2.5 py-2 text-xs rounded-xl bg-[#0A0A0B] border border-zinc-800 text-zinc-100 focus:outline-none focus:border-blue-500"
                >
                  <option value="16:9">16:9 Wide</option>
                  <option value="9:16">9:16 Reels</option>
                  <option value="1:1">1:1 Square</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-zinc-400 mb-1">Durasi</label>
                <select
                  value={durationSec}
                  onChange={(e) => setDurationSec(Number(e.target.value))}
                  className="w-full px-2.5 py-2 text-xs rounded-xl bg-[#0A0A0B] border border-zinc-800 text-zinc-100 focus:outline-none focus:border-blue-500"
                >
                  <option value={4}>4 detik</option>
                  <option value={6}>6 detik</option>
                  <option value={10}>10 detik</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-zinc-400 mb-1">Kamera</label>
                <select
                  value={motionStyle}
                  onChange={(e) => setMotionStyle(e.target.value as VideoMotionStyle)}
                  className="w-full px-2.5 py-2 text-xs rounded-xl bg-[#0A0A0B] border border-zinc-800 text-zinc-100 focus:outline-none focus:border-blue-500"
                >
                  <option value="zoom-in">Zoom In</option>
                  <option value="pan-right">Pan Kanan</option>
                  <option value="action-pulse">Aksi Pulse</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-400 mb-1.5">
                Karakter &amp; Suara Dubbing
              </label>
              <select
                value={dubbingVoice}
                onChange={(e) => setDubbingVoice(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-xl bg-[#0A0A0B] border border-zinc-800 text-zinc-100 focus:outline-none focus:border-blue-500"
              >
                <option value="Animenya Arie (Semangat & Dinamis)">Animenya Arie (Semangat &amp; Dinamis)</option>
                <option value="Narator Epic (Suara Berat & Misterius)">Narator Epic (Suara Berat &amp; Misterius)</option>
                <option value="Karakter Ceria (Imut & Ekspresif)">Karakter Ceria (Imut &amp; Ekspresif)</option>
                <option value="Mentor Bijak (Tenang & Berwibawa)">Mentor Bijak (Tenang &amp; Berwibawa)</option>
              </select>
            </div>

            {(busy || renderingItemId) && (
              <div className="rounded-xl bg-[#0A0A0B] border border-blue-500/40 p-3 space-y-2">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-blue-300 truncate">{renderPhase || 'Memproses...'}</span>
                  <span className="font-mono text-zinc-300">{renderProgress}%</span>
                </div>
                <div className="h-1.5 rounded-full bg-zinc-800 overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-blue-500 to-purple-500 transition-all duration-150"
                    style={{ width: `${renderProgress}%` }}
                  />
                </div>
              </div>
            )}

            <div className="space-y-2">
              <button
                type="submit"
                disabled={busy || Boolean(renderingItemId)}
                className={`w-full inline-flex items-center justify-center gap-2 py-3 px-5 rounded-xl text-xs font-semibold shadow-lg transition-colors disabled:opacity-60 ${accentButtonClass}`}
              >
                {busy ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    <span>Merender Video &amp; Dubbing ({renderProgress}%)...</span>
                  </>
                ) : (
                  <>
                    <Wand2 className="w-4 h-4" />
                    <span>
                      Buat &amp; Render Video ({ARIE_VIDEO_MODELS.find((m) => m.id === selectedModel)?.name})
                    </span>
                  </>
                )}
              </button>

              {!isVerifiedUser && (
                <button
                  type="button"
                  onClick={onLoginClick}
                  className="w-full py-2 px-4 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-[11px] font-medium text-zinc-300 transition-colors"
                >
                  Login Google untuk naskah AI otomatis (render lokal tetap bisa langsung dipakai)
                </button>
              )}
            </div>
          </form>
        </div>

        {/* Results Column */}
        <div className="lg:col-span-7 space-y-6">
          <div className="flex items-center justify-between border-b border-zinc-800 pb-3">
            <h2 className="text-sm font-semibold text-zinc-100 flex items-center gap-2">
              <Clapperboard className="w-4 h-4 text-purple-400" />
              <span>Hasil Video, Naskah &amp; Dubbing Arie X.X</span>
            </h2>
            <span className="text-xs font-mono text-zinc-400">{history.length} karya tersimpan</span>
          </div>

          <div className="space-y-6">
            {history.map((item) => {
              const isRenderingThis = renderingItemId === item.id;
              const isSpeakingThis = speakingId === item.id;
              return (
                <article
                  key={item.id}
                  className="rounded-2xl bg-[#141416] border border-zinc-800 p-5 sm:p-6 space-y-4 shadow-xl"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-800/80 pb-3">
                    <div className="space-y-0.5">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-blue-500/20 text-blue-300 border border-blue-500/30">
                          {item.modelName}
                        </span>
                        {item.durationSec && (
                          <span className="px-2 py-0.5 rounded text-[10px] font-mono bg-zinc-800 text-zinc-300">
                            {item.durationSec}s · .{item.videoExt || 'webm'}
                          </span>
                        )}
                        {item.videoUrl && (
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-medium border ${
                              item.hasAudio
                                ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35'
                                : 'bg-zinc-800 text-zinc-400 border-zinc-700'
                            }`}
                          >
                            {item.hasAudio ? (
                              <>
                                <Volume2 className="w-3 h-3" />
                                <span>Audio Aktif</span>
                              </>
                            ) : (
                              <>
                                <VolumeX className="w-3 h-3" />
                                <span>Tanpa Audio</span>
                              </>
                            )}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-zinc-400 mt-1">{item.createdAt}</p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {item.videoUrl ? (
                        <button
                          type="button"
                          onClick={() => handleDownloadVideo(item)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-semibold text-white transition-colors"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>Unduh Video (.{item.videoExt || 'webm'})</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={busy || Boolean(renderingItemId)}
                          onClick={() => void handleRenderExisting(item)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-xs font-semibold text-white transition-colors"
                        >
                          {isRenderingThis ? (
                            <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Play className="w-3.5 h-3.5" />
                          )}
                          <span>{isRenderingThis ? `Merender ${renderProgress}%` : 'Render ke Video'}</span>
                        </button>
                      )}
                      {item.posterDataUrl && (
                        <button
                          type="button"
                          onClick={() => {
                            triggerDownload(item.posterDataUrl!, `arie-xx-poster-${item.id}.jpg`);
                            onNotify('Poster frame video (.jpg) berhasil diunduh.');
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-xs font-medium text-zinc-200 transition-colors"
                        >
                          <ImageIcon className="w-3.5 h-3.5" />
                          <span>Poster</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleDownloadScript(item)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-xs font-medium text-zinc-200 transition-colors"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Naskah (.txt)</span>
                      </button>
                    </div>
                  </div>

                  {/* Video Preview Player */}
                  {item.videoUrl && (
                    <div className="rounded-xl overflow-hidden bg-black border border-zinc-800">
                      <video
                        controls
                        playsInline
                        loop
                        preload="auto"
                        poster={item.posterDataUrl}
                        src={item.videoUrl}
                        onError={() =>
                          onNotify(
                            'Video gagal diputar di browser/WebView ini. Coba unduh file video atau buka aplikasi di Chrome terbaru.',
                            'error'
                          )
                        }
                        className="w-full max-h-[420px] object-contain bg-black"
                      />
                    </div>
                  )}

                  <div className="space-y-3">
                    <div>
                      <h3 className="text-xs font-semibold text-zinc-400 uppercase tracking-wider">Prompt Cerita:</h3>
                      <p className="text-sm text-zinc-100 font-medium mt-1">{item.prompt}</p>
                    </div>

                    <div className="rounded-xl bg-[#0A0A0B] border border-zinc-800 p-4 space-y-3">
                      <div className="flex items-center gap-2 text-xs font-semibold text-blue-400">
                        <Film className="w-3.5 h-3.5" />
                        <span>Naskah Visual Scene &amp; Storyboard:</span>
                      </div>
                      <pre className="text-xs font-mono text-zinc-300 whitespace-pre-wrap leading-relaxed">
                        {item.script}
                      </pre>
                    </div>

                    <div className="rounded-xl bg-[#0A0A0B] border border-zinc-800 p-4 space-y-2.5">
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <div className="flex items-center gap-2 text-xs font-semibold text-purple-400">
                          <Mic className="w-3.5 h-3.5" />
                          <span>Skrip Dubbing &amp; Voiceover:</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleSpeakDubbing(item)}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-purple-600/20 hover:bg-purple-600/30 border border-purple-500/40 text-[11px] font-medium text-purple-200 transition-colors"
                        >
                          {isSpeakingThis ? (
                            <>
                              <Square className="w-3 h-3" />
                              <span>Stop Suara</span>
                            </>
                          ) : (
                            <>
                              <Play className="w-3 h-3" />
                              <span>Putar Dubbing</span>
                            </>
                          )}
                        </button>
                      </div>
                      <p className="text-xs font-mono text-zinc-200 italic">{item.dubbingText}</p>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
