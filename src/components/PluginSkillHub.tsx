/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo, useRef, useState } from 'react';
import {
  Check,
  ClipboardPaste,
  Code2,
  Copy,
  Download,
  FileCode2,
  GitBranch,
  Layers,
  Plus,
  Search,
  Send,
  Sparkles,
  TerminalSquare,
  Trash2,
  Upload,
  AlertTriangle,
} from 'lucide-react';
import { PluginCategory, PluginSkillEntry, ReleaseItem, TabId } from '../types';
import {
  AutoUpdateProjectKind,
  DEFAULT_PLUGINS,
  PLUGIN_PASTE_TEMPLATES,
  generateGitHubAutoUpdateArtifacts,
  parsePluginOrSkillInput,
} from '../utils/pluginSkillHub';
import {
  STORAGE_KEYS,
  downloadTextFile,
  loadFromStorage,
  saveToStorage,
} from '../utils/storage';

interface PluginSkillHubProps {
  accentButtonClass: string;
  isOwner: boolean;
  onNotify: (message: string, kind?: 'success' | 'error') => void;
  onOpenInTerminal: (skillId: 'plugins' | 'stokfris' | 'kimi' | 'copilot', prompt: string) => void;
  onNavigate?: (tab: TabId) => void;
}

const CATEGORY_LABELS: Record<PluginCategory, string> = {
  'game-update': 'Game Auto-Update',
  'skill-ai': 'Skill AI',
  'plugin-app': 'Plugin App',
  'github-action': 'GitHub Action',
  'blender-addon': 'Blender Add-on',
};

const PROJECT_KIND_OPTIONS: { id: AutoUpdateProjectKind; label: string; assetDefault: string }[] = [
  { id: 'game', label: 'Game PC / Web / Mobile', assetDefault: '*.zip' },
  { id: 'blender-addon', label: 'Blender GTA SA Add-on', assetDefault: '*.zip' },
  { id: 'android-apk', label: 'Android APK & Web Aridop', assetDefault: '*.apk' },
  { id: 'web-app', label: 'Web App / Tooling', assetDefault: '*.zip' },
];

type HubSubTab = 'drop' | 'github' | 'library';

export function PluginSkillHub({
  accentButtonClass,
  onNotify,
  onOpenInTerminal,
  onNavigate,
}: PluginSkillHubProps) {
  const [subTab, setSubTab] = useState<HubSubTab>('drop');
  const [plugins, setPlugins] = useState<PluginSkillEntry[]>(() => {
    const saved = loadFromStorage<PluginSkillEntry[]>(STORAGE_KEYS.plugins, []);
    return Array.isArray(saved) && saved.length > 0 ? saved : DEFAULT_PLUGINS;
  });

  // Drop & Copy-Paste state
  const [isDragging, setIsDragging] = useState(false);
  const [rawInput, setRawInput] = useState(PLUGIN_PASTE_TEMPLATES['skill-json'].content);
  const [fileName, setFileName] = useState(PLUGIN_PASTE_TEMPLATES['skill-json'].fileName);
  const [overrideName, setOverrideName] = useState('');
  const [overrideCategory, setOverrideCategory] = useState<PluginCategory | 'auto'>('auto');
  const [overrideRepo, setOverrideRepo] = useState('');
  const [parseWarnings, setParseWarnings] = useState<string[]>([]);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Library state
  const [searchQuery, setSearchQuery] = useState('');
  const [filterCategory, setFilterCategory] = useState<PluginCategory | 'all'>('all');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // GitHub Auto-Update Generator state
  const [repo, setRepo] = useState('arie-aridop/my-game-project');
  const [branch, setBranch] = useState('main');
  const [projectName, setProjectName] = useState('Web Aridop Game');
  const [version, setVersion] = useState('v1.0.0');
  const [projectKind, setProjectKind] = useState<AutoUpdateProjectKind>('game');
  const [assetPattern, setAssetPattern] = useState('*.zip');
  const [minAppVersion, setMinAppVersion] = useState('1.0.0');
  const [scheduleDaily, setScheduleDaily] = useState(true);
  const [changelog, setChangelog] = useState(
    'Auto-update plugin & patch gameplay terbaru\nPerbaikan bug performa & sinkronisasi aset\nPembaruan manifest rilis GitHub otomatis'
  );
  const [activeArtifact, setActiveArtifact] = useState<'workflow' | 'manifest' | 'updater'>('workflow');

  const persistPlugins = (next: PluginSkillEntry[]) => {
    setPlugins(next);
    saveToStorage(STORAGE_KEYS.plugins, next);
  };

  const artifacts = useMemo(
    () =>
      generateGitHubAutoUpdateArtifacts({
        repo,
        branch,
        projectName,
        version,
        projectKind,
        assetPattern,
        changelog,
        scheduleDaily,
        minAppVersion,
      }),
    [repo, branch, projectName, version, projectKind, assetPattern, changelog, scheduleDaily, minAppVersion]
  );

  const filteredPlugins = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return plugins.filter((item) => {
      if (filterCategory !== 'all' && item.category !== filterCategory) return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        item.sourceFileName.toLowerCase().includes(q) ||
        item.content.toLowerCase().includes(q)
      );
    });
  }, [plugins, searchQuery, filterCategory]);

  const copyText = async (text: string, id: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1500);
      onNotify(`${label} berhasil disalin.`);
    } catch {
      onNotify('Tidak dapat mengakses clipboard browser. Gunakan unduh file.', 'error');
    }
  };

  const handlePasteClipboard = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (!text.trim()) {
        onNotify('Clipboard kosong.', 'error');
        return;
      }
      setRawInput(text);
      setParseWarnings([]);
      onNotify('Teks berhasil ditempel dari clipboard.');
    } catch {
      onNotify('Izin clipboard ditolak browser. Silakan tempel manual (Ctrl+V).', 'error');
    }
  };

  const handleDroppedFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const filesArray = Array.from(fileList);
    let addedCount = 0;
    const collectedWarnings: string[] = [];
    const created: PluginSkillEntry[] = [];

    for (const file of filesArray) {
      if (file.size > 512 * 1024) {
        collectedWarnings.push(`${file.name} terlalu besar (>512 KB) dan dilewati.`);
        continue;
      }
      const lower = file.name.toLowerCase();
      if (
        !lower.endsWith('.json') &&
        !lower.endsWith('.yml') &&
        !lower.endsWith('.yaml') &&
        !lower.endsWith('.md') &&
        !lower.endsWith('.txt') &&
        !lower.endsWith('.js') &&
        !lower.endsWith('.ts') &&
        !lower.endsWith('.tsx') &&
        !lower.endsWith('.py')
      ) {
        collectedWarnings.push(`${file.name} bukan format teks/plugin yang didukung (.json/.yml/.md/.txt/.js/.ts/.py).`);
        continue;
      }
      try {
        const text = await file.text();
        setRawInput(text);
        setFileName(file.name);
        const result = parsePluginOrSkillInput(
          text,
          file.name,
          filesArray.length === 1 ? overrideName : undefined,
          overrideCategory === 'auto' ? undefined : overrideCategory,
          overrideRepo || undefined
        );
        created.push(result.entry);
        collectedWarnings.push(...result.warnings);
        addedCount += 1;
      } catch {
        collectedWarnings.push(`Gagal membaca ${file.name}.`);
      }
    }

    setParseWarnings(collectedWarnings);
    if (created.length > 0) {
      persistPlugins([...created, ...plugins]);
      onNotify(`${addedCount} plugin/skill berhasil di-drop & disimpan aman.`);
      setSubTab('library');
    } else if (collectedWarnings.length > 0) {
      onNotify(collectedWarnings[0], 'error');
    }
  };

  const handleSavePasted = () => {
    try {
      const result = parsePluginOrSkillInput(
        rawInput,
        fileName.trim() || 'custom-skill.json',
        overrideName || undefined,
        overrideCategory === 'auto' ? undefined : overrideCategory,
        overrideRepo || undefined
      );
      setParseWarnings(result.warnings);
      persistPlugins([result.entry, ...plugins]);
      onNotify(`"${result.entry.name}" disimpan ke koleksi Plugin & Skill.`);
      setOverrideName('');
      setSubTab('library');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal memproses plugin/skill.';
      onNotify(msg, 'error');
    }
  };

  const handleToggleEnabled = (id: string) => {
    const next = plugins.map((p) =>
      p.id === id ? { ...p, enabled: !p.enabled, updatedAt: new Date().toISOString() } : p
    );
    persistPlugins(next);
  };

  const handleDeletePlugin = (id: string) => {
    const next = plugins.filter((p) => p.id !== id);
    persistPlugins(next);
    onNotify('Plugin / skill dihapus dari koleksi.');
  };

  const handleSaveWorkflowToLibrary = () => {
    try {
      const content =
        activeArtifact === 'workflow'
          ? artifacts.workflowYaml
          : activeArtifact === 'manifest'
          ? artifacts.manifestJson
          : artifacts.updaterSnippet;
      const fname =
        activeArtifact === 'workflow'
          ? 'auto-release-update.yml'
          : activeArtifact === 'manifest'
          ? 'update-manifest.json'
          : projectKind === 'blender-addon'
          ? 'auto_updater.py'
          : 'autoUpdater.ts';
      const result = parsePluginOrSkillInput(
        content,
        fname,
        `${projectName} (${fname})`,
        activeArtifact === 'workflow' ? 'github-action' : 'game-update',
        artifacts.validRepo
      );
      persistPlugins([result.entry, ...plugins]);
      onNotify(`${fname} disimpan ke Koleksi Plugin & Skill.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menyimpan artefak.', 'error');
    }
  };

  const handlePushToReleasesPanel = () => {
    const existing = loadFromStorage<ReleaseItem[]>(STORAGE_KEYS.releases, []);
    const cleanVersion = version.trim().startsWith('v') ? version.trim() : `v${version.trim() || '1.0.0'}`;
    const lines = changelog
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    const newItem: ReleaseItem = {
      id: `rel-gh-${Date.now()}`,
      version: cleanVersion,
      title: `${projectName} · GitHub Auto-Update`,
      changelog:
        lines.length > 0
          ? lines
          : [`Konfigurasi auto-update GitHub untuk ${artifacts.validRepo}.`],
      apkUrl: '/web-aridop.apk',
      zipUrl: '/app.zip',
      date: new Date().toLocaleDateString('id-ID', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      }),
      author: `GitHub (${artifacts.validRepo})`,
      isStable: true,
      downloadsCount: 1,
    };
    saveToStorage(STORAGE_KEYS.releases, [newItem, ...(Array.isArray(existing) ? existing : [])]);
    onNotify(`Rilis ${cleanVersion} ditambahkan ke Pusat Rilis Otomatis.`);
    onNavigate?.('releases');
  };

  const currentArtifactText =
    activeArtifact === 'workflow'
      ? artifacts.workflowYaml
      : activeArtifact === 'manifest'
      ? artifacts.manifestJson
      : artifacts.updaterSnippet;

  const currentArtifactFile =
    activeArtifact === 'workflow'
      ? 'auto-release-update.yml'
      : activeArtifact === 'manifest'
      ? 'update-manifest.json'
      : projectKind === 'blender-addon'
      ? 'auto_updater.py'
      : 'autoUpdater.ts';

  const enabledCount = plugins.filter((p) => p.enabled).length;

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      {/* Header */}
      <div className="rounded-2xl bg-[#141416] border border-zinc-800/80 p-6 md:p-8 flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div className="space-y-2 max-w-2xl">
          <div className="inline-flex items-center gap-2 text-[11px] font-mono uppercase tracking-wider text-emerald-400">
            <Layers className="w-3.5 h-3.5" />
            <span>Plugin · Skill Drop · GitHub Auto-Update</span>
          </div>
          <h1 className="font-serif text-3xl md:text-4xl font-medium tracking-tight text-zinc-50">
            Plugin &amp; Skill Drop Hub
          </h1>
          <p className="text-xs md:text-sm text-zinc-400 leading-relaxed">
            Drag &amp; drop atau copy-paste plugin dan skill kustom secara aman, lalu hasilkan konfigurasi auto-update GitHub Actions &amp; manifest rilis otomatis untuk game, add-on Blender, Web, maupun APK Android.
          </p>
        </div>
        <div className="flex items-center gap-4 bg-[#0A0A0B] border border-zinc-800/80 rounded-xl px-5 py-4 shrink-0">
          <div>
            <p className="text-[11px] text-zinc-400">Plugin / Skill</p>
            <p className="text-2xl font-semibold text-zinc-50 tabular-nums">{plugins.length}</p>
          </div>
          <div className="w-px h-8 bg-zinc-800" />
          <div>
            <p className="text-[11px] text-zinc-400">Aktif</p>
            <p className="text-2xl font-semibold text-emerald-400 tabular-nums">{enabledCount}</p>
          </div>
        </div>
      </div>

      {/* Sub-navigation */}
      <div className="flex flex-wrap items-center gap-2 border-b border-zinc-800/80 pb-3">
        {(
          [
            { id: 'drop', label: 'Drop & Copy-Paste Skill', icon: Upload },
            { id: 'github', label: 'GitHub Auto-Update Game & App', icon: GitBranch },
            { id: 'library', label: `Koleksi Tersimpan (${plugins.length})`, icon: FileCode2 },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = subTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSubTab(tab.id)}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold transition-colors ${
                active
                  ? accentButtonClass
                  : 'bg-[#141416] text-zinc-300 border border-zinc-800 hover:border-zinc-600'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* SUBTAB 1: DROP & COPY-PASTE */}
      {subTab === 'drop' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Drag & Drop Zone */}
          <div className="lg:col-span-5 space-y-4">
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDragging(false);
                void handleDroppedFiles(e.dataTransfer.files);
              }}
              onClick={() => fileInputRef.current?.click()}
              className={`cursor-pointer rounded-2xl border-2 border-dashed p-8 text-center transition-colors space-y-3 ${
                isDragging
                  ? 'border-emerald-400 bg-emerald-500/10'
                  : 'border-zinc-700 bg-[#141416] hover:border-zinc-500'
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept=".json,.yml,.yaml,.md,.txt,.js,.ts,.tsx,.py"
                className="hidden"
                onChange={(e) => {
                  void handleDroppedFiles(e.target.files);
                  e.target.value = '';
                }}
              />
              <div className="mx-auto w-12 h-12 rounded-2xl bg-zinc-900 border border-zinc-800 flex items-center justify-center">
                <Upload className="w-5 h-5 text-zinc-200" />
              </div>
              <div className="space-y-1">
                <p className="text-sm font-semibold text-zinc-100">
                  Drag &amp; drop file plugin atau skill di sini
                </p>
                <p className="text-xs text-zinc-400">
                  Mendukung .json, .yml, .yaml, .md, .txt, .js, .ts, .py (maks. 512 KB/file)
                </p>
              </div>
              <p className="text-[11px] font-mono text-zinc-500">
                File disimpan aman sebagai konfigurasi/kode — tidak dieksekusi di browser.
              </p>
            </div>

            <div className="rounded-2xl bg-[#141416] border border-zinc-800/80 p-5 space-y-3">
              <p className="text-xs font-semibold text-zinc-200">Muat Template Cepat (Copy-Paste)</p>
              <div className="grid grid-cols-1 gap-2">
                {(Object.keys(PLUGIN_PASTE_TEMPLATES) as Array<keyof typeof PLUGIN_PASTE_TEMPLATES>).map((key) => {
                  const tpl = PLUGIN_PASTE_TEMPLATES[key];
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => {
                        setRawInput(tpl.content);
                        setFileName(tpl.fileName);
                        setOverrideCategory(tpl.category);
                        setParseWarnings([]);
                        onNotify(`Template "${tpl.label}" dimuat.`);
                      }}
                      className="text-left px-3.5 py-2.5 rounded-xl bg-[#0A0A0B] border border-zinc-800 hover:border-zinc-600 text-xs text-zinc-200 flex items-center justify-between transition-colors"
                    >
                      <span>{tpl.label}</span>
                      <span className="font-mono text-[10px] text-zinc-500">{tpl.fileName}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Direct Copy-Paste Editor */}
          <div className="lg:col-span-7 rounded-2xl bg-[#141416] border border-zinc-800/80 p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-semibold text-zinc-100">
                <Code2 className="w-4 h-4 text-emerald-400" />
                <span>Editor Copy-Paste Plugin &amp; Skill</span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handlePasteClipboard()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-[11px] font-medium text-zinc-200"
                >
                  <ClipboardPaste className="w-3.5 h-3.5" />
                  <span>Paste</span>
                </button>
                <button
                  type="button"
                  onClick={() => void copyText(rawInput, 'editor', 'Isi editor')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-[11px] font-medium text-zinc-200"
                >
                  {copiedId === 'editor' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>Salin</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-[11px] font-mono text-zinc-400">Nama Skill / Plugin (opsional)</label>
                <input
                  type="text"
                  value={overrideName}
                  onChange={(e) => setOverrideName(e.target.value)}
                  placeholder="Otomatis dari isi file jika kosong"
                  className="w-full rounded-lg bg-[#0A0A0B] border border-zinc-800 px-3 py-2 text-xs text-zinc-100 focus:outline-none focus:border-zinc-500"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-mono text-zinc-400">Nama File</label>
                <input
                  type="text"
                  value={fileName}
                  onChange={(e) => setFileName(e.target.value)}
                  placeholder="custom-skill.json"
                  className="w-full rounded-lg bg-[#0A0A0B] border border-zinc-800 px-3 py-2 text-xs font-mono text-zinc-100 focus:outline-none focus:border-zinc-500"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-mono text-zinc-400">Kategori</label>
                <select
                  value={overrideCategory}
                  onChange={(e) => setOverrideCategory(e.target.value as PluginCategory | 'auto')}
                  className="w-full rounded-lg bg-[#0A0A0B] border border-zinc-800 px-3 py-2 text-xs text-zinc-100 focus:outline-none focus:border-zinc-500"
                >
                  <option value="auto">Deteksi Otomatis</option>
                  {(Object.keys(CATEGORY_LABELS) as PluginCategory[]).map((cat) => (
                    <option key={cat} value={cat}>
                      {CATEGORY_LABELS[cat]}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-mono text-zinc-400">Repo GitHub (opsional)</label>
                <input
                  type="text"
                  value={overrideRepo}
                  onChange={(e) => setOverrideRepo(e.target.value)}
                  placeholder="owner/nama-repo"
                  className="w-full rounded-lg bg-[#0A0A0B] border border-zinc-800 px-3 py-2 text-xs font-mono text-zinc-100 focus:outline-none focus:border-zinc-500"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-[11px] font-mono text-zinc-400">
                Isi Plugin / Skill (JSON, YAML, Markdown, Python, JS/TS)
              </label>
              <textarea
                rows={10}
                value={rawInput}
                onChange={(e) => setRawInput(e.target.value)}
                spellCheck={false}
                placeholder="Tempel kode plugin, definisi skill JSON, atau workflow GitHub YAML..."
                className="w-full rounded-xl bg-[#0A0A0B] border border-zinc-800 px-3.5 py-3 text-xs font-mono text-zinc-100 leading-relaxed focus:outline-none focus:border-zinc-500"
              />
            </div>

            {parseWarnings.length > 0 && (
              <div className="rounded-xl bg-amber-500/10 border border-amber-500/30 p-3 space-y-1">
                {parseWarnings.map((w, i) => (
                  <p key={i} className="text-[11px] text-amber-200 flex items-start gap-2">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                    <span>{w}</span>
                  </p>
                ))}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() =>
                  onOpenInTerminal(
                    'plugins',
                    `Tinjau dan rapikan plugin/skill berikut (${fileName}):\n\n${rawInput.slice(0, 2500)}`
                  )
                }
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-xs font-medium text-zinc-200"
              >
                <TerminalSquare className="w-3.5 h-3.5" />
                <span>Review di Arie Agen</span>
              </button>
              <button
                type="button"
                onClick={handleSavePasted}
                className={`inline-flex items-center gap-1.5 px-5 py-2 rounded-lg text-xs font-semibold transition-colors ${accentButtonClass}`}
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Simpan Plugin &amp; Skill</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* SUBTAB 2: GITHUB AUTO-UPDATE GENERATOR */}
      {subTab === 'github' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5 rounded-2xl bg-[#141416] border border-zinc-800/80 p-6 space-y-4">
            <div className="flex items-center gap-2 text-sm font-semibold text-zinc-100">
              <GitBranch className="w-4 h-4 text-emerald-400" />
              <span>Konfigurasi Auto-Update GitHub</span>
            </div>

            <div className="space-y-3 text-xs">
              <div className="space-y-1">
                <label className="text-[11px] font-mono text-zinc-400">Repository GitHub (owner/repo)</label>
                <input
                  type="text"
                  value={repo}
                  onChange={(e) => setRepo(e.target.value)}
                  placeholder="username/nama-game"
                  className="w-full rounded-lg bg-[#0A0A0B] border border-zinc-800 px-3 py-2 font-mono text-zinc-100 focus:outline-none focus:border-zinc-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-[11px] font-mono text-zinc-400">Nama Proyek</label>
                  <input
                    type="text"
                    value={projectName}
                    onChange={(e) => setProjectName(e.target.value)}
                    className="w-full rounded-lg bg-[#0A0A0B] border border-zinc-800 px-3 py-2 text-zinc-100 focus:outline-none focus:border-zinc-500"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-mono text-zinc-400">Versi Target</label>
                  <input
                    type="text"
                    value={version}
                    onChange={(e) => setVersion(e.target.value)}
                    placeholder="v1.0.0"
                    className="w-full rounded-lg bg-[#0A0A0B] border border-zinc-800 px-3 py-2 font-mono text-zinc-100 focus:outline-none focus:border-zinc-500"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-mono text-zinc-400">Jenis Proyek</label>
                <select
                  value={projectKind}
                  onChange={(e) => {
                    const kind = e.target.value as AutoUpdateProjectKind;
                    setProjectKind(kind);
                    const preset = PROJECT_KIND_OPTIONS.find((o) => o.id === kind);
                    if (preset) setAssetPattern(preset.assetDefault);
                  }}
                  className="w-full rounded-lg bg-[#0A0A0B] border border-zinc-800 px-3 py-2 text-zinc-100 focus:outline-none focus:border-zinc-500"
                >
                  {PROJECT_KIND_OPTIONS.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div className="space-y-1">
                  <label className="text-[11px] font-mono text-zinc-400">Branch</label>
                  <input
                    type="text"
                    value={branch}
                    onChange={(e) => setBranch(e.target.value)}
                    className="w-full rounded-lg bg-[#0A0A0B] border border-zinc-800 px-3 py-2 font-mono text-zinc-100 focus:outline-none focus:border-zinc-500"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-mono text-zinc-400">Asset Pattern</label>
                  <input
                    type="text"
                    value={assetPattern}
                    onChange={(e) => setAssetPattern(e.target.value)}
                    className="w-full rounded-lg bg-[#0A0A0B] border border-zinc-800 px-3 py-2 font-mono text-zinc-100 focus:outline-none focus:border-zinc-500"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-mono text-zinc-400">Min Versi</label>
                  <input
                    type="text"
                    value={minAppVersion}
                    onChange={(e) => setMinAppVersion(e.target.value)}
                    className="w-full rounded-lg bg-[#0A0A0B] border border-zinc-800 px-3 py-2 font-mono text-zinc-100 focus:outline-none focus:border-zinc-500"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-mono text-zinc-400">Changelog (1 baris = 1 poin)</label>
                <textarea
                  rows={3}
                  value={changelog}
                  onChange={(e) => setChangelog(e.target.value)}
                  className="w-full rounded-lg bg-[#0A0A0B] border border-zinc-800 px-3 py-2 font-mono text-zinc-100 focus:outline-none focus:border-zinc-500"
                />
              </div>

              <label className="flex items-center gap-2 text-xs text-zinc-300 cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={scheduleDaily}
                  onChange={(e) => setScheduleDaily(e.target.checked)}
                  className="rounded border-zinc-600 bg-zinc-900"
                />
                <span>Aktifkan pengecekan &amp; build otomatis harian (cron 02:00 UTC)</span>
              </label>

              <button
                type="button"
                onClick={handlePushToReleasesPanel}
                className={`w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold transition-colors ${accentButtonClass}`}
              >
                <Send className="w-3.5 h-3.5" />
                <span>Kirim Versi Ini ke Pusat Rilis Otomatis</span>
              </button>
            </div>
          </div>

          <div className="lg:col-span-7 rounded-2xl bg-[#141416] border border-zinc-800/80 p-6 flex flex-col gap-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    { id: 'workflow', label: 'Workflow YAML' },
                    { id: 'manifest', label: 'update-manifest.json' },
                    {
                      id: 'updater',
                      label: projectKind === 'blender-addon' ? 'auto_updater.py' : 'autoUpdater.ts',
                    },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setActiveArtifact(t.id)}
                    className={`px-3 py-1.5 rounded-lg text-[11px] font-mono transition-colors ${
                      activeArtifact === t.id
                        ? 'bg-zinc-100 text-zinc-950 font-semibold'
                        : 'bg-[#0A0A0B] text-zinc-400 border border-zinc-800 hover:text-zinc-100'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void copyText(currentArtifactText, activeArtifact, currentArtifactFile)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-[11px] font-medium text-zinc-200"
                >
                  {copiedId === activeArtifact ? (
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  <span>Salin</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    downloadTextFile(
                      currentArtifactText,
                      currentArtifactFile,
                      activeArtifact === 'manifest'
                        ? 'application/json;charset=utf-8'
                        : 'text/plain;charset=utf-8'
                    );
                    onNotify(`${currentArtifactFile} berhasil diunduh.`);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-[11px] font-medium text-zinc-200"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Unduh</span>
                </button>
              </div>
            </div>

            <pre className="flex-1 min-h-[320px] max-h-[460px] overflow-auto rounded-xl bg-[#0A0A0B] border border-zinc-800 p-4 text-[11px] font-mono text-zinc-200 leading-relaxed whitespace-pre">
              {currentArtifactText}
            </pre>

            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-400">
              <span>
                Target repo: <code className="text-emerald-400">{artifacts.validRepo}</code>
              </span>
              <button
                type="button"
                onClick={handleSaveWorkflowToLibrary}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-200 font-medium"
              >
                <Sparkles className="w-3.5 h-3.5 text-emerald-400" />
                <span>Simpan ke Koleksi Plugin</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* SUBTAB 3: SAVED LIBRARY */}
      {subTab === 'library' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari plugin, skill, nama file, atau isi..."
                className="w-full rounded-xl bg-[#141416] border border-zinc-800 pl-9 pr-3 py-2.5 text-xs text-zinc-100 focus:outline-none focus:border-zinc-500"
              />
            </div>
            <select
              value={filterCategory}
              onChange={(e) => setFilterCategory(e.target.value as PluginCategory | 'all')}
              className="rounded-xl bg-[#141416] border border-zinc-800 px-3 py-2.5 text-xs text-zinc-100 focus:outline-none focus:border-zinc-500"
            >
              <option value="all">Semua Kategori</option>
              {(Object.keys(CATEGORY_LABELS) as PluginCategory[]).map((cat) => (
                <option key={cat} value={cat}>
                  {CATEGORY_LABELS[cat]}
                </option>
              ))}
            </select>
          </div>

          {filteredPlugins.length === 0 ? (
            <div className="rounded-2xl bg-[#141416] border border-zinc-800/80 p-10 text-center space-y-2">
              <p className="text-sm font-medium text-zinc-200">Belum ada plugin atau skill yang cocok.</p>
              <p className="text-xs text-zinc-400">
                Gunakan tab Drop &amp; Copy-Paste Skill untuk menambahkan file atau menempel kode baru.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {filteredPlugins.map((item) => (
                <div
                  key={item.id}
                  className="rounded-2xl bg-[#141416] border border-zinc-800/80 p-5 flex flex-col justify-between gap-4"
                >
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-3">
                      <div className="space-y-0.5 min-w-0">
                        <h3 className="text-sm font-semibold text-zinc-50 truncate">{item.name}</h3>
                        <p className="text-[11px] font-mono text-zinc-400">
                          {CATEGORY_LABELS[item.category]} · v{item.version} · {item.format.toUpperCase()}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleToggleEnabled(item.id)}
                        className={`px-2.5 py-1 rounded-lg text-[10px] font-semibold border shrink-0 transition-colors ${
                          item.enabled
                            ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
                            : 'bg-zinc-900 border-zinc-700 text-zinc-400'
                        }`}
                      >
                        {item.enabled ? 'Aktif' : 'Nonaktif'}
                      </button>
                    </div>
                    <p className="text-xs text-zinc-400 leading-relaxed">{item.description}</p>
                    {item.githubRepo && (
                      <p className="text-[11px] font-mono text-zinc-500">
                        Repo: <span className="text-zinc-300">{item.githubRepo}</span>
                      </p>
                    )}
                    <pre className="max-h-28 overflow-auto rounded-lg bg-[#0A0A0B] border border-zinc-800/80 p-2.5 text-[10px] font-mono text-zinc-300 whitespace-pre-wrap">
                      {item.content.slice(0, 420)}
                      {item.content.length > 420 ? '\n...' : ''}
                    </pre>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-zinc-800/80">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => void copyText(item.content, item.id, item.name)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-[11px] text-zinc-200"
                      >
                        {copiedId === item.id ? (
                          <Check className="w-3 h-3 text-emerald-400" />
                        ) : (
                          <Copy className="w-3 h-3" />
                        )}
                        <span>Salin</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          downloadTextFile(item.content, item.sourceFileName);
                          onNotify(`${item.sourceFileName} diunduh.`);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-[11px] text-zinc-200"
                      >
                        <Download className="w-3 h-3" />
                        <span>Unduh</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const targetSkill =
                            item.category === 'blender-addon'
                              ? 'kimi'
                              : item.category === 'skill-ai'
                              ? 'stokfris'
                              : 'plugins';
                          onOpenInTerminal(
                            targetSkill,
                            `Gunakan plugin/skill "${item.name}" (${item.sourceFileName}) ini untuk membantu saya mengembangkan fitur atau auto-update:\n\n${item.content.slice(0, 2200)}`
                          );
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-[11px] text-zinc-200"
                      >
                        <TerminalSquare className="w-3 h-3" />
                        <span>Pakai di Arie Agen</span>
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDeletePlugin(item.id)}
                      className="p-1.5 rounded-lg text-rose-400 hover:bg-rose-500/10"
                      title="Hapus plugin/skill"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
