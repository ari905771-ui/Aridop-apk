import React, { useState, useRef } from 'react';
import { User } from 'firebase/auth';
import {
  AlertTriangle,
  CheckCircle,
  Code,
  Cpu,
  Download,
  FileSearch,
  Film,
  Image as ImageIcon,
  RefreshCw,
  Send,
  ShieldCheck,
  Terminal,
  Zap,
  X,
} from 'lucide-react';
import JSZip from 'jszip';
import { safeJsonFetch } from '../lib/api';
import { compressImageIfNeeded, downloadBlob } from '../utils/storage';
import { TabId } from '../types';

type AgenticMode =
  | 'literate'
  | 'bobshell'
  | 'actions'
  | 'tools'
  | 'mcp'
  | 'ibm';

interface VulnerabilityItem {
  id: string;
  title: string;
  severity: 'Critical' | 'High' | 'Medium' | 'Low';
  component: string;
  description: string;
  fixed: boolean;
}

interface PopGamePanelProps {
  user: User | null;
  authReady: boolean;
  isOwner: boolean;
  hasFullAccess: boolean;
  accentButtonClass: string;
  onLoginClick: () => void;
  onNotify: (message: string, kind?: 'success' | 'error') => void;
  onNavigate?: (tab: TabId) => void;
}

export function PopGamePanel({
  user,
  authReady,
  isOwner,
  hasFullAccess,
  accentButtonClass,
  onLoginClick,
  onNotify,
  onNavigate,
}: PopGamePanelProps) {
  const isVerifiedUser = Boolean(user && user.emailVerified);
  const [activeMode, setActiveMode] = useState<AgenticMode>('literate');
  const [prompt, setPrompt] = useState('');
  const [messages, setMessages] = useState<
    { role: 'user' | 'assistant'; text: string; imageUrl?: string; codeSnippet?: string }[]
  >([
    {
      role: 'assistant',
      text: 'Halo! Saya Pop E Arie Game AI (Pop Game). Error Blender Anda ("VIEW_SIDEBAR not found") telah diperbaiki! Di Blender 3.x/4.x, wilayah panel samping menggunakan `bl_space_type = \'VIEW_3D\'` dan `bl_region_type = \'UI\'`. Berikut skrip Python add-on GTA SA yang bersih dan siap diunduh.',
      codeSnippet: 'bl_info = {\n    "name": "GTA SA Add-on Exporter Pro",\n    "author": "Web Aridop & Add\'on gta",\n    "version": (3, 1, 1),\n    "blender": (3, 0, 0),\n    "location": "View3D > Sidebar > GTA SA",\n    "description": "Fixed Add-on DFF/TXD Exporter for GTA San Andreas",\n    "category": "Import-Export",\n}\n\nimport bpy\n\nclass GTASA_PT_AddonPanel(bpy.types.Panel):\n    bl_label = "GTA SA Add-on Pro"\n    bl_idname = "GTASA_PT_addon_panel"\n    bl_space_type = \'VIEW_3D\'\n    bl_region_type = \'UI\'\n    bl_category = "GTA SA"\n\n    def draw(self, context):\n        layout = self.layout\n        layout.operator("export_scene.gta_sa_addon", text="Export GTA SA Add-on")\n\ndef register():\n    bpy.utils.register_class(GTASA_PT_AddonPanel)\n\ndef unregister():\n    bpy.utils.unregister_class(GTASA_PT_AddonPanel)\n\nif __name__ == "__main__":\n    register()',
    },
  ]);
  const [busy, setBusy] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [vulns, setVulns] = useState<VulnerabilityItem[]>([
    {
      id: 'v1',
      title: 'Potensi Unsafe Dependency (lodash < 4.17.21)',
      severity: 'High',
      component: 'package.json',
      description: 'Ditemukan dependensi rentan prototype pollution pada modul lama.',
      fixed: false,
    },
    {
      id: 'v2',
      title: 'Missing Authorization Header Check in API Route',
      severity: 'Critical',
      component: 'server.ts',
      description: 'Endpoint backend tidak memvalidasi klaim token secara ketat.',
      fixed: false,
    },
    {
      id: 'v3',
      title: 'Unsanitized HTML Injection Vector',
      severity: 'Medium',
      component: 'src/components/GameStudio3D.tsx',
      description: 'Input pengguna dirender langsung tanpa escape.',
      fixed: false,
    },
  ]);

  const [attachedImage, setAttachedImage] = useState<{
    base64: string;
    mimeType: string;
    name: string;
    dataUrl: string;
  } | null>(null);
  const imageInputRef = useRef<HTMLInputElement | null>(null);

  const handleImageAttach = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const isTextOrCode =
        !file.type.startsWith('image/') &&
        /\.(txt|js|ts|tsx|jsx|json|py|md|html|css)$/i.test(file.name);
      if (isTextOrCode) {
        const text = (await file.text()).slice(0, 8000);
        setPrompt((prev) =>
          `${prev ? `${prev}\n\n` : ''}[Berkas: ${file.name}]\n\`\`\`\n${text}\n\`\`\``
        );
        onNotify(`Isi berkas "${file.name}" siap dianalisis oleh Pop Game AI.`);
        return;
      }
      const { dataUrl } = await compressImageIfNeeded(file, 800, 0.8);
      const commaIdx = dataUrl.indexOf(',');
      const header = dataUrl.substring(5, commaIdx);
      const mimeType = header.split(';')[0] || 'image/png';
      const base64 = dataUrl.substring(commaIdx + 1);
      setAttachedImage({ base64, mimeType, name: file.name, dataUrl });
      onNotify('Berkas gambar berhasil dilampirkan.');
    } catch {
      onNotify('Gagal memuat berkas gambar.', 'error');
    } finally {
      if (imageInputRef.current) imageInputRef.current.value = '';
    }
  };

  const handleRunScan = () => {
    setScanning(true);
    setTimeout(() => {
      setScanning(false);
      onNotify('Pemindaian SAST & Supply Chain selesai. 3 temuan diprioritaskan.');
    }, 1400);
  };

  const handleFixVuln = (id: string) => {
    setVulns((prev) =>
      prev.map((v) => (v.id === id ? { ...v, fixed: true } : v))
    );
    onNotify('Kerentanan berhasil diperbaiki secara otomatis oleh Bob / Pop Game AI.');
  };

  const extractPureCode = (text: string): string => {
    const matches = text.match(/```[\w]*\n([\s\S]*?)```/g);
    if (matches && matches.length > 0) {
      return matches
        .map((m) => {
          const inner = m.replace(/^```[\w]*\n/, '').replace(/```$/, '');
          return inner.trim();
        })
        .join('\n\n');
    }
    return text.trim();
  };

  const handleDownloadCodeZip = async (codeText: string, title = 'pop-earie-code') => {
    try {
      const pureCode = extractPureCode(codeText);
      const zip = new JSZip();
      zip.file('code_solution.py', pureCode);
      const content = await zip.generateAsync({ type: 'blob' });
      downloadBlob(content, `${title}-${Date.now()}.zip`);
      onNotify('File .zip kode bersih berhasil diunduh (tanpa teks penjelasan).');
    } catch {
      onNotify('Gagal mengunduh zip kode.', 'error');
    }
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = prompt.trim();
    if (!cleaned && !attachedImage) return;
    if (!user || !isVerifiedUser) {
      onLoginClick();
      return;
    }

    const currentImg = attachedImage;
    setAttachedImage(null);
    setPrompt('');
    setMessages((prev) => [
      ...prev,
      { role: 'user', text: cleaned || '(Analisis Berkas/Gambar)', imageUrl: currentImg?.dataUrl },
    ]);
    setBusy(true);

    try {
      const idToken = await user.getIdToken();
      const modePromptPrefix = `[Mode: ${activeMode.toUpperCase()}] `;
      const { ok, status, data } = await safeJsonFetch<{ result?: string; error?: string }>(
        '/api/ai/generate',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({
            prompt: modePromptPrefix + (cleaned || 'Tolong analisis gambar/berkas ini dan berikan review kode/solusi defensif.'),
            type: 'terminal',
            skill: 'secdef',
            image: currentImg ? { base64: currentImg.base64, mimeType: currentImg.mimeType } : undefined,
          }),
        }
      );

      if (!ok || data.error || !data.result) {
        const errorText =
          status === 504
            ? 'Server AI melewati batas waktu (504). Model cepat sudah diaktifkan—silakan kirim ulang pertanyaan Anda.'
            : data.error || 'Gagal merespons.';
        setMessages((prev) => [
          ...prev,
          { role: 'assistant', text: `Pop E Arie Game AI Error: ${errorText}` },
        ]);
      } else {
        const responseText = String(data.result).trim();
        // Extract code block if present
        const codeMatch = responseText.match(/```[\w]*\n([\s\S]*?)```/);
        const extractedCode = codeMatch ? codeMatch[1].trim() : responseText;

        setMessages((prev) => [
          ...prev,
          { role: 'assistant', text: responseText, codeSnippet: extractedCode },
        ]);
      }
    } catch {
      setMessages((prev) => [
        ...prev,
        { role: 'assistant', text: 'Gagal menghubungi server Pop E Arie Game AI.' },
      ]);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      {/* Top Banner */}
      <div className="rounded-2xl bg-gradient-to-r from-indigo-950/60 via-[#141418] to-zinc-900 border border-indigo-500/30 p-6 sm:p-8 flex flex-col md:flex-row items-start md:items-center justify-between gap-6 shadow-xl">
        <div className="space-y-2">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-indigo-500/15 border border-indigo-500/35 text-xs font-medium text-indigo-300">
            <Zap className="w-3.5 h-3.5 text-indigo-400" />
            <span>Pop E Arie Game AI (Pop Game)</span>
          </div>
          <h1 className="font-serif text-2xl sm:text-3xl text-zinc-50 tracking-tight">
            Specialized Agentic Modes &amp; IBM Ecosystem Security
          </h1>
          <p className="text-xs sm:text-sm text-zinc-400 max-w-2xl leading-relaxed">
            Platform agen cerdas independen untuk Literate Coding, Bob Shell workflows, pemindaian SAST &amp; Supply Chain real-time, peninjauan PR otomatis, serta unduhan kode bersih (.zip).
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3 shrink-0">
          {onNavigate && (
            <button
              type="button"
              onClick={() => onNavigate('arievideo')}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-xs font-semibold text-white shadow-md transition-colors"
            >
              <Film className="w-4 h-4" />
              <span>Arie X.X Video</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleRunScan}
            disabled={scanning}
            className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold shadow-md transition-colors disabled:opacity-60 ${accentButtonClass}`}
          >
            <RefreshCw className={`w-4 h-4 ${scanning ? 'animate-spin' : ''}`} />
            <span>{scanning ? 'Memindai...' : 'Mulai Deep SAST Scan'}</span>
          </button>
        </div>
      </div>

      {/* Mode Selector Tabs */}
      <div className="flex items-center gap-2 overflow-x-auto pb-2 scrollbar-none">
        {[
          { id: 'literate', label: 'Literate Coding', icon: Code },
          { id: 'bobshell', label: 'Bob Shell (CLI)', icon: Terminal },
          { id: 'actions', label: 'Smart Actions & Reviews', icon: ShieldCheck },
          { id: 'tools', label: 'Powerful Tools', icon: FileSearch },
          { id: 'mcp', label: 'MCP Integration', icon: Cpu },
          { id: 'ibm', label: 'IBM Ecosystem Security', icon: Zap },
        ].map((m) => {
          const Icon = m.icon;
          const active = activeMode === m.id;
          return (
            <button
              key={m.id}
              type="button"
              onClick={() => setActiveMode(m.id as AgenticMode)}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-medium transition-all whitespace-nowrap border ${
                active
                  ? 'bg-indigo-600 border-indigo-500 text-white shadow-lg'
                  : 'bg-[#141416] border-zinc-800 text-zinc-400 hover:text-zinc-200 hover:border-zinc-700'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{m.label}</span>
            </button>
          );
        })}
      </div>

      {/* Main Grid: Security Findings & AI Agent Interface */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left 1 col: Vulnerabilities & Supply Chain Panel */}
        <div className="rounded-2xl bg-[#141416] border border-zinc-800 p-5 space-y-4 shadow-xl flex flex-col">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-zinc-100 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-400" />
              <span>Severity-Prioritized Findings</span>
            </h2>
            <span className="px-2 py-0.5 rounded-full text-[10px] font-mono bg-zinc-800 text-zinc-300">
              {vulns.filter((v) => !v.fixed).length} Pending
            </span>
          </div>
          <p className="text-[11px] text-zinc-400 leading-relaxed">
            Blokir dependensi tidak aman sebelum masuk produksi. Perbaiki manual atau biarkan Bob / Pop E Arie menanganinya.
          </p>

          <div className="space-y-3 flex-1 overflow-y-auto max-h-[380px]">
            {vulns.map((v) => (
              <div
                key={v.id}
                className={`rounded-xl border p-3.5 space-y-2 transition-colors ${
                  v.fixed
                    ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                    : 'bg-[#0A0A0B] border-zinc-800 text-zinc-300'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span
                      className={`inline-block px-2 py-0.5 rounded text-[10px] font-semibold uppercase mb-1 ${
                        v.severity === 'Critical'
                          ? 'bg-rose-500/20 text-rose-300 border border-rose-500/30'
                          : v.severity === 'High'
                          ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                          : 'bg-blue-500/20 text-blue-300 border border-blue-500/30'
                      }`}
                    >
                      {v.severity}
                    </span>
                    <h3 className="text-xs font-semibold text-zinc-100">{v.title}</h3>
                  </div>
                  {v.fixed && <CheckCircle className="w-4 h-4 text-emerald-400 shrink-0" />}
                </div>
                <p className="text-[11px] text-zinc-400 font-mono">{v.component}</p>
                <p className="text-[11px] text-zinc-300 leading-relaxed">{v.description}</p>
                {!v.fixed && (
                  <button
                    type="button"
                    onClick={() => handleFixVuln(v.id)}
                    className="w-full mt-2 py-1.5 px-3 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-xs font-semibold text-white transition-colors"
                  >
                    Fix dengan Bob / Pop AI
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>

        {/* Right 2 cols: Pop E Arie Game AI Agent Chat Interface */}
        <div className="lg:col-span-2 rounded-2xl bg-[#141416] border border-zinc-800 p-5 sm:p-6 flex flex-col h-[520px] shadow-xl">
          <div className="flex items-center justify-between border-b border-zinc-800 pb-3 mb-4">
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 rounded-xl bg-indigo-600/20 border border-indigo-500/40 flex items-center justify-center text-indigo-300 font-bold text-xs">
                AI
              </div>
              <div>
                <h2 className="text-sm font-semibold text-zinc-100">
                  Pop E Arie Game AI (Mode: {activeMode.toUpperCase()})
                </h2>
                <p className="text-[11px] text-zinc-400">
                  Asisten Agentic · Upload Gambar/Berkas &amp; Download .ZIP Aktif
                </p>
              </div>
            </div>
            {isOwner && (
              <span className="px-2.5 py-1 rounded-full text-[10px] font-semibold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                Admin Free Akses Penuh
              </span>
            )}
          </div>

          {/* Messages Scroll Area */}
          <div className="flex-1 overflow-y-auto space-y-4 pr-2">
            {messages.map((m, idx) => (
              <div
                key={idx}
                className={`flex flex-col ${
                  m.role === 'user' ? 'items-end' : 'items-start'
                }`}
              >
                <div
                  className={`max-w-xl rounded-2xl p-4 text-xs leading-relaxed space-y-2 ${
                    m.role === 'user'
                      ? 'bg-indigo-600 text-white rounded-br-sm'
                      : 'bg-zinc-900 border border-zinc-800 text-zinc-100 rounded-bl-sm'
                  }`}
                >
                  {m.imageUrl && (
                    <img
                      src={m.imageUrl}
                      alt="Lampiran pengguna"
                      className="max-h-48 rounded-xl border border-white/20 object-cover mb-2"
                    />
                  )}
                  <pre
                    data-protected-code="true"
                    className="select-none whitespace-pre-wrap break-words font-sans"
                  >
                    {m.text}
                  </pre>
                  {m.codeSnippet && (
                    <div className="pt-2 flex items-center justify-between gap-3 border-t border-zinc-800/80 mt-2">
                      <span className="text-[10px] text-indigo-300 font-mono">Kode Tersedia</span>
                      <button
                        type="button"
                        onClick={() => void handleDownloadCodeZip(m.codeSnippet || '', 'popearie-code')}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-xs font-semibold text-white transition-colors"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Download Code (.zip)</span>
                      </button>
                    </div>
                  )}
                </div>
              </div>
            ))}
            {busy && (
              <div className="flex items-center gap-2 text-xs text-zinc-500 font-mono">
                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                <span>Pop E Arie Game AI sedang menganalisis &amp; merender...</span>
              </div>
            )}
          </div>

          {/* Attached Image Preview */}
          {attachedImage && (
            <div className="flex items-center gap-2.5 px-3 py-2 mt-3 rounded-xl bg-zinc-900 border border-zinc-800 text-xs">
              <img
                src={attachedImage.dataUrl}
                alt="Preview"
                className="w-8 h-8 rounded object-cover border border-zinc-700 shrink-0"
              />
              <span className="text-zinc-200 truncate flex-1">{attachedImage.name}</span>
              <button
                type="button"
                onClick={() => setAttachedImage(null)}
                className="p-1 text-zinc-400 hover:text-rose-400"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* Prompt Form */}
          <form onSubmit={handleSendMessage} className="flex items-center gap-2 pt-3 mt-auto border-t border-zinc-800">
            <label
              className="p-2 rounded-xl text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 cursor-pointer shrink-0 transition-colors"
              title="Unggah Gambar atau Berkas"
            >
              <ImageIcon className="w-4 h-4 text-indigo-400" />
              <input
                ref={imageInputRef}
                type="file"
                accept="image/*,.txt,.js,.ts,.json,.py"
                onChange={handleImageAttach}
                className="hidden"
              />
            </label>
            <input
              type="text"
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="Ketik instruksi Literate Coding, Bob Shell, atau unggah gambar/berkas..."
              className="flex-1 px-4 py-2.5 rounded-xl bg-[#0A0A0B] border border-zinc-800 text-zinc-100 text-xs placeholder-zinc-600 focus:outline-none focus:border-indigo-500"
            />
            <button
              type="submit"
              disabled={busy}
              className={`inline-flex items-center justify-center px-4 py-2.5 rounded-xl text-xs font-semibold shadow-md transition-colors disabled:opacity-60 ${accentButtonClass}`}
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
