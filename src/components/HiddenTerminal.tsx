import React, { useEffect, useRef, useState } from 'react';
import { User } from 'firebase/auth';
import { QueryDocumentSnapshot } from 'firebase/firestore';
import {
  Bookmark,
  Check,
  Copy,
  Download,
  Image as ImageIcon,
  Lock,
  LogOut,
  RefreshCw,
  Send,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import JSZip from 'jszip';
import {
  BlogPost,
  ContactMessage,
  Project,
  TabId,
  ThemeAccent,
  UploadedFile,
  UserProfile,
} from '../types';
import {
  compressImageIfNeeded,
  downloadBlob,
  estimateStorageBytes,
  formatBytes,
} from '../utils/storage';
import {
  COBY_ALIAS_MAP,
  COBY_SKILL_MAP,
  COBY_SKILLS,
  CobySkillId,
  FREE_TRIAL_COST_PER_QUESTION,
  FREE_TRIAL_INITIAL_CREDITS,
  FREE_USER_SKILLS,
  FULL_ACCESS_MONTHLY_PRICE,
  PurchasableItemId,
  canAccessAppFeature,
  hasUnlimitedSkillAccess,
  isSkillUnlockedForUser,
} from '../data/cobySkills';
import {
  OWNER_EMAIL,
  SavedCobySnippet,
  deleteCobySnippet,
  isVerifiedOwner,
  listCobySnippetsPage,
  saveCobySnippet,
} from '../lib/firebase';
import { safeJsonFetch } from '../lib/api';
import { OwnerLoginForm } from './OwnerLoginForm';

type SnippetFilter = 'all' | CobySkillId;

interface SnippetCacheEntry {
  items: SavedCobySnippet[];
  lastDoc: QueryDocumentSnapshot | null;
  hasMore: boolean;
  loaded: boolean;
}

interface TerminalLine {
  id: number;
  kind: 'input' | 'output' | 'ai' | 'error';
  text: string;
  skill?: CobySkillId;
  prompt?: string;
  imageUrl?: string;
}

interface HiddenTerminalProps {
  open: boolean;
  onClose: () => void;
  initialSkill?: CobySkillId;
  initialPrompt?: string;
  user: User | null;
  authReady: boolean;
  isOwner: boolean;
  purchasedSkills: PurchasableItemId[];
  hasFullAccess: boolean;
  hasFreeTime?: boolean;
  freeTimeLabel?: string;
  trialCredits: number;
  onConsumeTrialCredits: (amount: number) => Promise<number>;
  onBuySkill?: (skillId: PurchasableItemId, priceLabel?: string) => void;
  onActivateFullAccess?: () => void;
  onOpenCatalog?: () => void;
  onSignIn: () => Promise<void>;
  onSignOut: () => Promise<void>;
  profile: UserProfile;
  projects: Project[];
  blogs: BlogPost[];
  files: UploadedFile[];
  messages: ContactMessage[];
  theme: ThemeAccent;
  onNavigate: (tab: TabId) => void;
  onChangeTheme: (theme: ThemeAccent) => void;
  onExportBackup: () => void;
  onNotify: (message: string, kind?: 'success' | 'error') => void;
}

const VALID_TABS: Record<string, TabId> = {
  tentang: 'about',
  about: 'about',
  portofolio: 'portfolio',
  portfolio: 'portfolio',
  blog: 'blog',
  studio: 'studio',
  game: 'studio',
  '3d': 'studio',
  berkas: 'files',
  files: 'files',
  upload: 'files',
  gmail: 'gmail',
  email: 'gmail',
  kontak: 'contact',
  contact: 'contact',
  video: 'arievideo',
  anime: 'arievideo',
  arievideo: 'arievideo',
  arie: 'arievideo',
  popgame: 'popgame',
  pop: 'popgame',
  releases: 'releases',
  release: 'releases',
  rilis: 'releases',
  plugins: 'plugins',
  plugin: 'plugins',
  github: 'plugins',
};

const VALID_THEMES: ThemeAccent[] = ['cobalt', 'emerald', 'amber', 'rose'];

export function HiddenTerminal({
  open,
  onClose,
  initialSkill,
  initialPrompt,
  user,
  authReady,
  isOwner,
  purchasedSkills,
  hasFullAccess,
  hasFreeTime = false,
  freeTimeLabel,
  trialCredits,
  onConsumeTrialCredits,
  onBuySkill,
  onActivateFullAccess,
  onOpenCatalog,
  onSignIn,
  onSignOut,
  profile,
  projects,
  blogs,
  files,
  messages,
  theme,
  onNavigate,
  onChangeTheme,
  onExportBackup,
  onNotify,
}: HiddenTerminalProps) {
  const isVerifiedUser = Boolean(user && user.emailVerified);
  const [activeSkill, setActiveSkill] = useState<CobySkillId>('python');
  const [lines, setLines] = useState<TerminalLine[]>([
    {
      id: 1,
      kind: 'output',
      text: `${profile.siteName} Terminal — Mode Gratis memberi ${FREE_TRIAL_INITIAL_CREDITS} token khusus tes Skill 1 Python (${FREE_TRIAL_COST_PER_QUESTION} kredit/pertanyaan). Semua fitur & skill lain terkunci kecuali dibeli atau memakai Full Akses (${FULL_ACCESS_MONTHLY_PRICE}). Admin gratis penuh.`,
    },
  ]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [history, setHistory] = useState<string[]>([]);
  const [historyIndex, setHistoryIndex] = useState<number>(-1);

  const [showSnippets, setShowSnippets] = useState(false);
  const [snippetFilter, setSnippetFilter] = useState<SnippetFilter>('all');
  const [snippets, setSnippets] = useState<SavedCobySnippet[]>([]);
  const [snippetHasMore, setSnippetHasMore] = useState(false);
  const [loadingSnippets, setLoadingSnippets] = useState(false);
  const [loadingMoreSnippets, setLoadingMoreSnippets] = useState(false);
  const [copiedId, setCopiedId] = useState<number | null>(null);
  const [savingId, setSavingId] = useState<number | null>(null);

  const inputRef = useRef<HTMLInputElement | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const snippetCacheRef = useRef<Partial<Record<SnippetFilter, SnippetCacheEntry>>>({});
  const nextId = useRef(2);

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
    if (!file.type.startsWith('image/')) {
      onNotify('Pilih berkas gambar yang valid (JPG, PNG, WebP, GIF).', 'error');
      return;
    }
    try {
      const { dataUrl } = await compressImageIfNeeded(file, 800, 0.8);
      const commaIdx = dataUrl.indexOf(',');
      const header = dataUrl.substring(5, commaIdx);
      const mimeType = header.split(';')[0] || 'image/png';
      const base64 = dataUrl.substring(commaIdx + 1);
      setAttachedImage({
        base64,
        mimeType,
        name: file.name,
        dataUrl,
      });
      onNotify('Gambar berhasil dilampirkan ke Arie Agen.');
    } catch {
      onNotify('Gagal memuat gambar.', 'error');
    } finally {
      if (imageInputRef.current) imageInputRef.current.value = '';
    }
  };

  useEffect(() => {
    snippetCacheRef.current = {};
    setSnippets([]);
    setSnippetHasMore(false);
    setSnippetFilter('all');
  }, [user?.uid]);

  useEffect(() => {
    if (open && initialSkill) {
      if (isSkillUnlockedForUser(initialSkill, isOwner, purchasedSkills, hasFullAccess, hasFreeTime)) {
        setActiveSkill(initialSkill);
      } else {
        setActiveSkill('python');
      }
      setShowSnippets(false);
    }
    if (open && initialPrompt) {
      setInput(initialPrompt);
      setShowSnippets(false);
    }
  }, [open, initialSkill, initialPrompt, isOwner, purchasedSkills, hasFullAccess, hasFreeTime]);

  useEffect(() => {
    if (!isSkillUnlockedForUser(activeSkill, isOwner, purchasedSkills, hasFullAccess, hasFreeTime)) {
      setActiveSkill('python');
    }
  }, [activeSkill, isOwner, purchasedSkills, hasFullAccess, hasFreeTime]);

  useEffect(() => {
    if (open && isVerifiedUser && !showSnippets) {
      setTimeout(() => inputRef.current?.focus(), 40);
    }
  }, [open, isVerifiedUser, showSnippets]);

  useEffect(() => {
    if (scrollRef.current && !showSnippets) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [lines, busy, open, showSnippets]);

  const loadSnippets = async (options?: {
    reset?: boolean;
    filter?: SnippetFilter;
    force?: boolean;
  }) => {
    if (!user || !isOwner) return;
    const reset = options?.reset ?? true;
    const targetFilter = options?.filter ?? snippetFilter;
    const force = options?.force ?? false;
    const cached = snippetCacheRef.current[targetFilter];

    if (reset) {
      if (!force && cached?.loaded) {
        setSnippets(cached.items);
        setSnippetHasMore(cached.hasMore);
        return;
      }
      setLoadingSnippets(true);
      try {
        const page = await listCobySnippetsPage(user, {
          skillFilter: targetFilter,
          cursor: null,
        });
        snippetCacheRef.current[targetFilter] = {
          items: page.items,
          lastDoc: page.lastDoc,
          hasMore: page.hasMore,
          loaded: true,
        };
        setSnippets(page.items);
        setSnippetHasMore(page.hasMore);
      } catch {
        onNotify('Gagal memuat snippet tersimpan.', 'error');
      } finally {
        setLoadingSnippets(false);
      }
      return;
    }

    if (!cached?.hasMore || !cached.lastDoc || loadingMoreSnippets) return;
    setLoadingMoreSnippets(true);
    try {
      const page = await listCobySnippetsPage(user, {
        skillFilter: targetFilter,
        cursor: cached.lastDoc,
      });
      const existingIds = new Set(cached.items.map((item) => item.id));
      const merged = [
        ...cached.items,
        ...page.items.filter((item) => !existingIds.has(item.id)),
      ];
      snippetCacheRef.current[targetFilter] = {
        items: merged,
        lastDoc: page.lastDoc ?? cached.lastDoc,
        hasMore: page.hasMore,
        loaded: true,
      };
      setSnippets(merged);
      setSnippetHasMore(page.hasMore);
    } catch {
      onNotify('Gagal memuat halaman snippet berikutnya.', 'error');
    } finally {
      setLoadingMoreSnippets(false);
    }
  };

  useEffect(() => {
    if (open && isOwner && showSnippets) {
      void loadSnippets({ reset: true, filter: snippetFilter });
    }
  }, [open, isOwner, showSnippets, snippetFilter, user?.uid]);

  if (!open) return null;

  const pushLines = (entries: Omit<TerminalLine, 'id'>[]) => {
    setLines((prev) => [
      ...prev,
      ...entries.map((entry) => ({ ...entry, id: nextId.current++ })),
    ]);
  };

  const buildWorkspaceContext = (targetFile?: UploadedFile) => {
    const canSeeFiles = canAccessAppFeature('files', isOwner, purchasedSkills, hasFullAccess, hasFreeTime);
    const fileNames = canSeeFiles
      ? files.map((f) => `${f.name} (${f.kind}, ${formatBytes(f.size)})`)
      : [];
    const parts = [
      `Nama website: ${profile.siteName}`,
      `Profil: ${profile.name} — ${profile.title} (${profile.location})`,
      `Proyek (${projects.length}): ${projects.map((p) => p.title).join('; ') || 'belum ada'}`,
      `Artikel (${blogs.length}): ${blogs.map((b) => b.title).join('; ') || 'belum ada'}`,
      canSeeFiles
        ? `Berkas (${files.length}): ${fileNames.join('; ') || 'belum ada'}`
        : 'Berkas: terkunci di Mode Gratis',
      `Pesan kontak masuk: ${messages.length}`,
    ];

    if (canSeeFiles && targetFile?.textPreview) {
      parts.push(`Isi berkas "${targetFile.name}":\n${targetFile.textPreview.slice(0, 12000)}`);
    }

    return parts.join('\n');
  };

  const askCoby = async (
    question: string,
    skill: CobySkillId,
    targetFile?: UploadedFile,
    options?: { skipEcho?: boolean }
  ) => {
    const cleaned = question.trim() || (attachedImage ? 'Tolong analisis gambar ini dan berikan solusi yang jelas.' : '');
    if (!cleaned || !user || !isVerifiedUser) return;

    if (!options?.skipEcho) {
      pushLines([
        {
          kind: 'input',
          text: `${COBY_SKILL_MAP[skill].alias} $ ${cleaned}`,
          imageUrl: attachedImage?.dataUrl,
        },
      ]);
    }
    const currentAttachedImage = attachedImage;
    setAttachedImage(null);

    if (!isSkillUnlockedForUser(skill, isOwner, purchasedSkills, hasFullAccess, hasFreeTime)) {
      const skillMeta = COBY_SKILL_MAP[skill];
      pushLines([
        {
          kind: 'error',
          text: `Skill "${skillMeta.label}" terkunci (${skillMeta.price ?? 'Berbayar'}). Aktifkan Free Time 15 menit untuk mencoba semua fitur, beli item "${skillMeta.label}", atau Full Akses (${FULL_ACCESS_MONTHLY_PRICE}).`,
        },
      ]);
      return;
    }

    const unlimited = hasUnlimitedSkillAccess(skill, isOwner, purchasedSkills, hasFullAccess) || hasFreeTime;
    if (!unlimited && trialCredits < FREE_TRIAL_COST_PER_QUESTION) {
      pushLines([
        {
          kind: 'error',
          text: `Token gratis habis (sisa ${trialCredits} token; butuh ${FREE_TRIAL_COST_PER_QUESTION} token per pertanyaan Python). Beli "Skill Python Tanpa Batas" (${COBY_SKILL_MAP.python.price ?? 'Rp 75.000'}) atau aktifkan Full Akses (${FULL_ACCESS_MONTHLY_PRICE}).`,
        },
      ]);
      return;
    }

    setBusy(true);
    try {
      const idToken = await user.getIdToken();
      const chatHistory = lines
        .filter((l) => l.kind === 'input' || l.kind === 'ai')
        .slice(-8)
        .map((l) => ({
          role: l.kind === 'ai' ? 'assistant' : 'user',
          text: l.kind === 'input' ? l.text.replace(/^[a-z0-9_]*\s*\$\s*/i, '') : l.text,
        }));

      const { ok, unreachableBackend, data } = await safeJsonFetch<{
        result?: string;
        error?: string;
      }>('/api/ai/generate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          prompt: cleaned,
          type: 'terminal',
          skill,
          context: buildWorkspaceContext(targetFile),
          history: chatHistory,
          image: currentAttachedImage
            ? { base64: currentAttachedImage.base64, mimeType: currentAttachedImage.mimeType }
            : undefined,
        }),
      });
      if (!ok || data.error || !data.result) {
        if (unreachableBackend) {
          pushLines([
            {
              kind: 'error',
              text: 'Server Arie Agen belum terhubung dari perangkat ini. Periksa koneksi atau URL Server APK tanpa mengurangi token Anda.',
            },
          ]);
        } else {
          pushLines([
            {
              kind: 'error',
              text: `Arie Agen error: ${data.error || 'Gagal mendapatkan jawaban.'}`,
            },
          ]);
        }
      } else {
        let creditNote = '';
        if (!unlimited) {
          try {
            const remaining = await onConsumeTrialCredits(FREE_TRIAL_COST_PER_QUESTION);
            creditNote = `\n\n[Mode Gratis: -${FREE_TRIAL_COST_PER_QUESTION} token · Sisa token: ${remaining}]`;
          } catch (creditErr) {
            pushLines([
              {
                kind: 'error',
                text:
                  creditErr instanceof Error
                    ? creditErr.message
                    : 'Gagal memotong token uji coba Python.',
              },
            ]);
            return;
          }
        }
        pushLines([
          {
            kind: 'ai',
            skill,
            prompt: cleaned,
            text: `${String(data.result).trim()}${creditNote}`,
          },
        ]);
      }
    } catch {
      pushLines([
        {
          kind: 'error',
          text: 'Gagal menghubungi server Arie Agen. Token Anda tidak dipotong.',
        },
      ]);
    } finally {
      setBusy(false);
      setTimeout(() => inputRef.current?.focus(), 20);
    }
  };

  const handleCopy = async (line: TerminalLine) => {
    try {
      await navigator.clipboard.writeText(line.text);
      setCopiedId(line.id);
      setTimeout(() => setCopiedId(null), 1600);
    } catch {
      onNotify('Tidak dapat menyalin teks.', 'error');
    }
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

  const handleDownloadPureZip = async (line: TerminalLine) => {
    try {
      const pureCode = extractPureCode(line.text);
      const zip = new JSZip();
      const skill = line.skill ?? activeSkill;
      const langMatch = line.text.match(/```(\w+)\n/);
      const fencedLang = langMatch?.[1]?.toLowerCase() ?? '';
      const langExtMap: Record<string, string> = {
        py: 'py',
        python: 'py',
        ts: 'ts',
        typescript: 'ts',
        js: 'js',
        javascript: 'js',
        cpp: 'cpp',
        'c++': 'cpp',
        c: 'c',
        cs: 'cs',
        csharp: 'cs',
        gd: 'gd',
        gdscript: 'gd',
        java: 'java',
        go: 'go',
        php: 'php',
        sql: 'sql',
        html: 'html',
        kt: 'kt',
        kotlin: 'kt',
        swift: 'swift',
      };
      const ext =
        langExtMap[fencedLang] ||
        (skill === 'python' || skill === 'kimi' || skill === 'stokfris'
          ? 'py'
          : skill === 'java'
          ? 'java'
          : skill === 'cpp'
          ? 'cpp'
          : skill === 'javascript'
          ? 'js'
          : skill === 'go'
          ? 'go'
          : skill === 'php'
          ? 'php'
          : skill === 'sql'
          ? 'sql'
          : skill === 'web'
          ? 'html'
          : skill === 'kotlin' || skill === 'android'
          ? 'kt'
          : skill === 'ios'
          ? 'swift'
          : 'txt');
      zip.file(`code_solution.${ext}`, pureCode);
      const blob = await zip.generateAsync({ type: 'blob' });
      downloadBlob(blob, `aridop-code-${Date.now()}.zip`);
      onNotify('File .zip kode bersih berhasil diunduh (tanpa teks penjelasan).');
    } catch {
      onNotify('Gagal mengunduh zip kode.', 'error');
    }
  };

  const handleSaveLine = async (line: TerminalLine) => {
    if (!user || !isOwner || !line.prompt) return;
    setSavingId(line.id);
    try {
      const saved = await saveCobySnippet(user, {
        skill: line.skill ?? activeSkill,
        title: line.prompt.slice(0, 80),
        prompt: line.prompt,
        output: line.text,
      });

      const cacheKeysToUpdate: SnippetFilter[] = ['all', saved.skill];
      for (const key of cacheKeysToUpdate) {
        const entry = snippetCacheRef.current[key];
        if (entry?.loaded) {
          snippetCacheRef.current[key] = {
            ...entry,
            items: [saved, ...entry.items.filter((item) => item.id !== saved.id)],
          };
        }
      }

      if (snippetFilter === 'all' || snippetFilter === saved.skill) {
        setSnippets((prev) => [saved, ...prev.filter((item) => item.id !== saved.id)]);
      }

      onNotify('Snippet tersimpan khusus di akun Anda.');
    } catch {
      onNotify('Gagal menyimpan snippet ke cloud.', 'error');
    } finally {
      setSavingId(null);
    }
  };

  const handleDeleteSnippet = async (id: string) => {
    if (!user || !isOwner) return;
    try {
      await deleteCobySnippet(user, id);
      const cache = snippetCacheRef.current;
      (Object.keys(cache) as SnippetFilter[]).forEach((key) => {
        const entry = cache[key];
        if (entry) {
          cache[key] = {
            ...entry,
            items: entry.items.filter((item) => item.id !== id),
          };
        }
      });
      setSnippets((prev) => prev.filter((item) => item.id !== id));
      onNotify('Snippet dihapus.');
    } catch {
      onNotify('Gagal menghapus snippet.', 'error');
    }
  };

  const runCommand = (raw: string) => {
    const trimmed = raw.trim();
    if ((!trimmed && !attachedImage) || busy || !isVerifiedUser) return;

    setShowSnippets(false);
    if (!trimmed && attachedImage) {
      void askCoby('', activeSkill);
      return;
    }

    setHistory((prev) => [trimmed, ...prev.slice(0, 29)]);
    setHistoryIndex(-1);

    const [cmdRaw, ...args] = trimmed.split(/\s+/);
    const cmd = cmdRaw.toLowerCase();
    const argText = args.join(' ');

    // Direct skill shortcut commands: py <tanya>, heck <tanya>, copilot <tanya>, etc.
    const shortcutSkill = COBY_ALIAS_MAP[cmd];
    if (shortcutSkill && argText) {
      const effectiveSkill = cmd === 'ai' ? activeSkill : shortcutSkill;
      if (!isSkillUnlockedForUser(effectiveSkill, isOwner, purchasedSkills, hasFullAccess, hasFreeTime)) {
        pushLines([
          { kind: 'input', text: `$ ${trimmed}` },
          {
            kind: 'error',
            text: `Skill "${COBY_SKILL_MAP[effectiveSkill].label}" terkunci (${COBY_SKILL_MAP[effectiveSkill].price ?? 'Berbayar'}). Aktifkan Free Time 15 menit untuk mencoba semua fitur, beli item ini, atau Full Akses (${FULL_ACCESS_MONTHLY_PRICE}).`,
          },
        ]);
        return;
      }
      setActiveSkill(effectiveSkill);
      void askCoby(argText, effectiveSkill);
      return;
    }

    const aiCommands = new Set(['ask', 'arie', 'coby', 'ai']);
    const isKnownLocalCommand = new Set([
      'help',
      'skills',
      'skill',
      'snippets',
      'status',
      'ls',
      'files',
      'cat',
      'profile',
      'projects',
      'blogs',
      'messages',
      'open',
      'theme',
      'export',
      'whoami',
      'date',
      'clear',
      'logout',
      'exit',
    ]).has(cmd);

    if (isKnownLocalCommand || aiCommands.has(cmd)) {
      if (!aiCommands.has(cmd)) {
        pushLines([{ kind: 'input', text: `$ ${trimmed}` }]);
      }
    }

    switch (cmd) {
      case 'help':
        pushLines([
          {
            kind: 'output',
            text: [
              `Arie Agen (${
                isOwner
                  ? 'Admin — Semua Fitur & Skill Gratis'
                  : hasFullAccess
                  ? 'Full Akses Aktif'
                  : hasFreeTime
                  ? `Free Time Aktif (${freeTimeLabel ?? '15 mnt'} tersisa)`
                  : `Mode Gratis — Sisa ${trialCredits}/${FREE_TRIAL_INITIAL_CREDITS} Token (Uji Coba Python, ${FREE_TRIAL_COST_PER_QUESTION}/tanya)`
              }):`,
              '  py <tugas>             Uji coba Skill Python (90 token/tanya; unlimited jika dibeli)',
              '  sf <tugas>             Skill GOD / ULTIMATE: Stokfris Game AI & Bot Engine',
              '  skills                 Daftar seluruh skill & status kunci akun Anda',
              '  skill <nama>           Pilih skill yang sudah terbuka di akun Anda',
              '  arie <tugas>           Tanya Arie Agen dengan skill yang sedang aktif',
              isOwner ? '  snippets               Lihat snippet yang tersimpan di cloud Admin' : '',
              '',
              'Perintah workspace:',
              '  status                 Ringkasan token, akses & workspace',
              '  ls | files | cat       Akses File Vault (Terkunci di Mode Gratis)',
              '  open <menu>            Buka halaman (tentang|portofolio|blog|studio|berkas|gmail|popgame|arievideo|kontak)',
              '  clear | logout | exit',
            ]
              .filter(Boolean)
              .join('\n'),
          },
        ]);
        break;

      case 'skills':
        pushLines([
          {
            kind: 'output',
            text: COBY_SKILLS.map((s) => {
              const unlocked = isSkillUnlockedForUser(
                s.id,
                isOwner,
                purchasedSkills,
                hasFullAccess,
                hasFreeTime
              );
              const unlimited = hasUnlimitedSkillAccess(
                s.id,
                isOwner,
                purchasedSkills,
                hasFullAccess
              );
              const badge = isOwner
                ? '[ADMIN GRATIS]'
                : hasFullAccess
                ? '[FULL AKSES]'
                : unlimited
                ? '[DIBELI · UNLIMITED]'
                : hasFreeTime
                ? `[FREE TIME${freeTimeLabel ? ` · ${freeTimeLabel}` : ''}]`
                : FREE_USER_SKILLS.has(s.id)
                ? `[TES GRATIS · ${trialCredits} TOKEN]`
                : `[TERKUNCI · ${s.price ?? 'Beli'}]`;
              return `${s.id === activeSkill ? '*' : ' '} ${s.alias.padEnd(7)} ${s.label.padEnd(
                18
              )} ${unlocked ? badge : `[TERKUNCI · ${s.price ?? 'Beli'}]`}`;
            }).join('\n'),
          },
        ]);
        break;

      case 'skill': {
        const mapped = COBY_ALIAS_MAP[argText.toLowerCase()];
        if (!mapped) {
          pushLines([
            {
              kind: 'error',
              text: 'Skill tidak dikenal. Gunakan: python, umum, heck, java, js, sql, go, php, cpp, web, mobile, kt, android, ios, game, debug, review, gta, sf, copilot, releases, plugin, free',
            },
          ]);
          break;
        }
        if (!isSkillUnlockedForUser(mapped, isOwner, purchasedSkills, hasFullAccess, hasFreeTime)) {
          const meta = COBY_SKILL_MAP[mapped];
          pushLines([
            {
              kind: 'error',
              text: `Skill "${meta.label}" (${meta.price ?? 'Berbayar'}) terkunci. Aktifkan Free Time 15 menit, beli item ini, atau Full Akses (${FULL_ACCESS_MONTHLY_PRICE}).`,
            },
          ]);
          break;
        }
        setActiveSkill(mapped);
        pushLines([
          {
            kind: 'output',
            text: `Skill aktif diubah ke ${COBY_SKILL_MAP[mapped].label}. Contoh: ${COBY_SKILL_MAP[mapped].samplePrompt}`,
          },
        ]);
        break;
      }

      case 'snippets':
        if (!isOwner) {
          pushLines([
            {
              kind: 'error',
              text: 'Penyimpanan cloud snippet khusus akun Admin. Gunakan tombol Salin pada balasan Arie Agen.',
            },
          ]);
          break;
        }
        setShowSnippets(true);
        break;

      case 'status': {
        const bytes = estimateStorageBytes();
        const cv = files.find((f) => f.id === profile.cvFileId);
        pushLines([
          {
            kind: 'output',
            text: [
              `Website       : ${profile.siteName}`,
              `Akun          : ${user?.email ?? OWNER_EMAIL}`,
              `Paket Akses   : ${
                isOwner
                  ? 'Admin (Semua Gratis Tanpa Batas)'
                  : hasFullAccess
                  ? `Full Akses (${FULL_ACCESS_MONTHLY_PRICE})`
                  : hasFreeTime
                  ? `Free Time Aktif (${freeTimeLabel ?? '15 mnt'} tersisa · Semua Fitur Terbuka)`
                  : `Mode Gratis (${trialCredits}/${FREE_TRIAL_INITIAL_CREDITS} token · Tes Python ${FREE_TRIAL_COST_PER_QUESTION}/tanya)`
              }`,
              `Skill Aktif   : ${COBY_SKILL_MAP[activeSkill].label}`,
              `Item Dibeli   : ${purchasedSkills.length} item`,
              `Tema Aksen    : ${theme}`,
              `Proyek        : ${projects.length}`,
              `Artikel       : ${blogs.length}`,
              `Berkas        : ${
                canAccessAppFeature('files', isOwner, purchasedSkills, hasFullAccess, hasFreeTime)
                  ? files.length
                  : 'Terkunci (Mode Gratis)'
              }`,
              `CV Utama      : ${cv ? cv.name : '(belum dipilih)'}`,
              `Penyimpanan   : ${formatBytes(bytes)}`,
            ].join('\n'),
          },
        ]);
        break;
      }

      case 'ls':
      case 'files':
        if (!canAccessAppFeature('files', isOwner, purchasedSkills, hasFullAccess, hasFreeTime)) {
          pushLines([
            {
              kind: 'error',
              text: `Fitur Berkas terkunci di Mode Gratis. Beli "Paket Upload & File Vault" atau Full Akses (${FULL_ACCESS_MONTHLY_PRICE}).`,
            },
          ]);
          break;
        }
        if (files.length === 0) {
          pushLines([{ kind: 'output', text: '(tidak ada berkas di vault)' }]);
        } else {
          pushLines([
            {
              kind: 'output',
              text: files
                .map(
                  (f, idx) =>
                    `${String(idx + 1).padStart(2, '0')}  ${f.kind.padEnd(9)} ${formatBytes(
                      f.size
                    ).padStart(9)}  ${f.name}${f.id === profile.cvFileId ? '  [CV]' : ''}`
                )
                .join('\n'),
            },
          ]);
        }
        break;

      case 'cat': {
        if (!canAccessAppFeature('files', isOwner, purchasedSkills, hasFullAccess, hasFreeTime)) {
          pushLines([
            {
              kind: 'error',
              text: `Fitur Berkas terkunci di Mode Gratis. Beli "Paket Upload & File Vault" atau Full Akses (${FULL_ACCESS_MONTHLY_PRICE}).`,
            },
          ]);
          break;
        }
        if (!argText) {
          pushLines([{ kind: 'error', text: 'Gunakan: cat <nama-berkas>' }]);
          break;
        }
        const match = files.find((f) =>
          f.name.toLowerCase().includes(argText.toLowerCase())
        );
        if (!match) {
          pushLines([{ kind: 'error', text: `Berkas "${argText}" tidak ditemukan.` }]);
          break;
        }
        if (match.textPreview !== undefined) {
          pushLines([
            {
              kind: 'output',
              text: `--- ${match.name} (${formatBytes(match.size)}) ---\n${match.textPreview.slice(
                0,
                1600
              )}`,
            },
          ]);
        } else {
          pushLines([
            {
              kind: 'output',
              text: `${match.name} bertipe ${match.mimeType} (${formatBytes(
                match.size
              )}). Buka tab Berkas untuk pratinjau visual atau unduh.`,
            },
          ]);
        }
        break;
      }

      case 'ask': {
        if (!canAccessAppFeature('files', isOwner, purchasedSkills, hasFullAccess, hasFreeTime)) {
          pushLines([
            {
              kind: 'error',
              text: `Fitur analisis Berkas terkunci di Mode Gratis. Beli "Paket Upload & File Vault" atau Full Akses (${FULL_ACCESS_MONTHLY_PRICE}).`,
            },
          ]);
          break;
        }
        if (args.length < 2) {
          pushLines([{ kind: 'error', text: 'Gunakan: ask <nama-berkas> <pertanyaan>' }]);
          break;
        }
        const fileQuery = args[0].toLowerCase();
        const question = args.slice(1).join(' ');
        const match = files.find((f) => f.name.toLowerCase().includes(fileQuery));
        if (!match) {
          pushLines([
            { kind: 'input', text: `$ ${trimmed}` },
            { kind: 'error', text: `Berkas "${args[0]}" tidak ditemukan.` },
          ]);
          break;
        }
        void askCoby(question, activeSkill, match);
        break;
      }

      case 'arie':
      case 'coby':
      case 'ai':
        if (!argText) {
          pushLines([
            { kind: 'input', text: `$ ${trimmed}` },
            { kind: 'error', text: 'Gunakan: arie <pertanyaan>' },
          ]);
          break;
        }
        void askCoby(argText, activeSkill);
        break;

      case 'profile':
        pushLines([
          {
            kind: 'output',
            text: [
              `Nama     : ${profile.name}`,
              `Peran    : ${profile.profession}`,
              `Jabatan  : ${profile.title}`,
              `Lokasi   : ${profile.location}`,
              `Email    : ${profile.email}`,
              `Bio      : ${profile.bio}`,
            ].join('\n'),
          },
        ]);
        break;

      case 'projects':
        pushLines([
          {
            kind: 'output',
            text:
              projects.length === 0
                ? '(belum ada proyek)'
                : projects
                    .map((p, i) => `${i + 1}. ${p.title} (${p.category} · ${p.year})`)
                    .join('\n'),
          },
        ]);
        break;

      case 'blogs':
        pushLines([
          {
            kind: 'output',
            text:
              blogs.length === 0
                ? '(belum ada artikel)'
                : blogs
                    .map((b, i) => `${i + 1}. ${b.title} — ${b.date}`)
                    .join('\n'),
          },
        ]);
        break;

      case 'messages':
        pushLines([
          {
            kind: 'output',
            text:
              messages.length === 0
                ? '(kotak masuk kosong)'
                : messages
                    .map(
                      (m, i) =>
                        `${i + 1}. [${m.sentAt}] ${m.name} <${m.email}>\n    ${m.message}`
                    )
                    .join('\n'),
          },
        ]);
        break;

      case 'open': {
        const target = VALID_TABS[argText.toLowerCase()];
        if (!target) {
          pushLines([
            {
              kind: 'error',
              text: 'Menu tidak dikenal. Pilih: tentang, portofolio, blog, studio, berkas, gmail, popgame, arievideo, kontak',
            },
          ]);
          break;
        }
        onNavigate(target);
        pushLines([{ kind: 'output', text: `Membuka halaman "${argText.toLowerCase()}".` }]);
        break;
      }

      case 'theme': {
        const nextTheme = argText.toLowerCase() as ThemeAccent;
        if (!VALID_THEMES.includes(nextTheme)) {
          pushLines([
            {
              kind: 'error',
              text: `Tema tidak valid. Pilih: ${VALID_THEMES.join(', ')}`,
            },
          ]);
          break;
        }
        onChangeTheme(nextTheme);
        pushLines([{ kind: 'output', text: `Aksen warna diubah ke "${nextTheme}".` }]);
        break;
      }

      case 'export':
        onExportBackup();
        pushLines([{ kind: 'output', text: 'Backup JSON berhasil disiapkan untuk diunduh.' }]);
        break;

      case 'whoami':
        pushLines([
          {
            kind: 'output',
            text: `${user?.email ?? OWNER_EMAIL} (${isOwner ? 'Admin — Semua Gratis' : 'Pengguna'})`,
          },
        ]);
        break;

      case 'date':
        pushLines([{ kind: 'output', text: new Date().toLocaleString('id-ID') }]);
        break;

      case 'clear':
        setLines([]);
        break;

      case 'logout':
        void onSignOut();
        break;

      case 'exit':
        onClose();
        break;

      default: {
        const matchedFile = files.find(
          (f) => f.textPreview && trimmed.toLowerCase().includes(f.name.toLowerCase())
        );
        void askCoby(trimmed, activeSkill, matchedFile);
      }
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      runCommand(input);
      setInput('');
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (history.length === 0) return;
      const next = Math.min(history.length - 1, historyIndex + 1);
      setHistoryIndex(next);
      setInput(history[next]);
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (historyIndex <= 0) {
        setHistoryIndex(-1);
        setInput('');
        return;
      }
      const next = historyIndex - 1;
      setHistoryIndex(next);
      setInput(history[next]);
    } else if (e.key === 'Escape') {
      onClose();
    }
  };

  const handleSignInClick = async () => {
    setSigningIn(true);
    try {
      await onSignIn();
    } finally {
      setSigningIn(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-6"
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl h-[78vh] sm:h-[580px] flex flex-col rounded-t-2xl sm:rounded-2xl bg-[#0D0D10] border border-zinc-800 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 px-3.5 sm:px-4 py-2.5 sm:py-3 border-b border-zinc-800 bg-[#141416]">
          <div className="flex items-center justify-between gap-2 min-w-0">
            <div className="flex items-center gap-2 text-xs font-mono text-zinc-200 min-w-0">
              <Sparkles className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
              <span className="truncate font-semibold">Terminal &amp; Arie Agen</span>
              <span className="hidden md:inline text-zinc-500 truncate">— {profile.siteName}</span>
              <span
                className={`hidden sm:inline-block px-2 py-0.5 rounded border text-[10px] font-sans font-medium shrink-0 ${
                  isOwner || hasFullAccess
                    ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300'
                    : trialCredits >= FREE_TRIAL_COST_PER_QUESTION
                    ? 'bg-blue-500/15 border-blue-500/30 text-blue-300'
                    : 'bg-rose-500/15 border-rose-500/30 text-rose-300'
                }`}
              >
                {isOwner
                  ? 'Admin Gratis Penuh'
                  : hasFullAccess
                  ? 'Full Akses Aktif'
                  : `Token: ${trialCredits}/${FREE_TRIAL_INITIAL_CREDITS} (90/tanya)`}
              </span>
            </div>
            <div className="flex items-center gap-1 sm:hidden shrink-0">
              {isVerifiedUser && (
                <button
                  type="button"
                  onClick={() => void onSignOut()}
                  className="p-1.5 rounded-md text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800"
                  title="Keluar akun"
                  aria-label="Keluar akun"
                >
                  <LogOut className="w-3.5 h-3.5" />
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                className="p-1.5 rounded-md text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800"
                aria-label="Tutup terminal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 sm:pb-0 shrink-0">
            <button
              type="button"
              onClick={() => {
                onNavigate('arievideo');
                onClose();
              }}
              className="px-2.5 py-1 rounded-md text-[11px] font-medium bg-blue-600/20 hover:bg-blue-600/30 border border-blue-500/40 text-blue-200 transition-colors whitespace-nowrap shrink-0"
            >
              Arie Video
            </button>
            <button
              type="button"
              onClick={() => {
                onNavigate('popgame');
                onClose();
              }}
              className="px-2.5 py-1 rounded-md text-[11px] font-medium bg-indigo-600/20 hover:bg-indigo-600/30 border border-indigo-500/40 text-indigo-200 transition-colors whitespace-nowrap shrink-0"
            >
              Pop Game
            </button>
            {isVerifiedUser && isOwner && (
              <button
                type="button"
                onClick={() => setShowSnippets((prev) => !prev)}
                className={`px-2.5 py-1 rounded-md text-[11px] font-medium border transition-colors whitespace-nowrap shrink-0 ${
                  showSnippets
                    ? 'bg-zinc-800 border-zinc-600 text-zinc-100'
                    : 'bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-zinc-100'
                }`}
              >
                Snippet ({snippets.length}{snippetHasMore ? '+' : ''})
              </button>
            )}
            <div className="hidden sm:flex items-center gap-1 shrink-0">
              {isVerifiedUser && (
                <button
                  type="button"
                  onClick={() => void onSignOut()}
                  className="p-1.5 rounded-md text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800"
                  title="Keluar akun"
                  aria-label="Keluar akun"
                >
                  <LogOut className="w-3.5 h-3.5" />
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                className="p-1 rounded-md text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800"
                aria-label="Tutup terminal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>

        {/* Auth Gate */}
        {!authReady ? (
          <div className="flex-1 flex items-center justify-center p-6 text-xs text-zinc-400">
            Memeriksa akses akun...
          </div>
        ) : !isVerifiedUser ? (
          <div className="flex-1 flex flex-col items-center justify-center p-6 sm:p-8 text-center overflow-y-auto">
            <div className="w-full max-w-sm space-y-5">
              <div className="flex flex-col items-center space-y-3">
                <div className="w-11 h-11 rounded-2xl bg-zinc-900 border border-zinc-800 flex items-center justify-center">
                  <Lock className={`w-5 h-5 ${user ? 'text-amber-400' : 'text-zinc-200'}`} />
                </div>
                <div className="space-y-1.5">
                  <h2 className="font-serif text-xl text-zinc-50">
                    {user ? 'Verifikasi Email Akun Anda' : 'Masuk untuk Arie Agen'}
                  </h2>
                  <p className="text-xs text-zinc-400 leading-relaxed">
                    Mode gratis memberi {FREE_TRIAL_INITIAL_CREDITS} token khusus tes Skill 1 Python ({FREE_TRIAL_COST_PER_QUESTION} kredit/pertanyaan). Fitur &amp; skill lain terbuka dengan membeli item atau Full Akses ({FULL_ACCESS_MONTHLY_PRICE}).
                  </p>
                </div>
              </div>

              <OwnerLoginForm
                user={user}
                isOwner={isOwner}
                signingIn={signingIn}
                authReady={authReady}
                onGoogleSignIn={handleSignInClick}
                onSignOut={onSignOut}
                onViewCatalog={onOpenCatalog}
                onEmailSuccess={(signedUser) => {
                  if (isVerifiedOwner(signedUser)) {
                    onNotify('Berhasil masuk sebagai Admin Web Aridop. Semua skill & token gratis penuh.');
                  } else if (signedUser.emailVerified) {
                    onNotify(`Berhasil masuk sebagai ${signedUser.email}. Mode Gratis: 200 token tes Python aktif.`);
                  }
                }}
                onNotify={onNotify}
              />
            </div>
          </div>
        ) : (
          <>
            {/* Trial / Entitlement Strip for non-admin users */}
            {!isOwner && !hasFullAccess && (
              <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 border-b border-zinc-800/80 bg-[#101014] text-[11px]">
                <span className="text-zinc-300">
                  Mode Gratis:{' '}
                  <strong
                    className={
                      trialCredits >= FREE_TRIAL_COST_PER_QUESTION
                        ? 'text-blue-300'
                        : 'text-rose-400'
                    }
                  >
                    {trialCredits} / {FREE_TRIAL_INITIAL_CREDITS} token
                  </strong>{' '}
                  · Tes Skill 1 Python ({FREE_TRIAL_COST_PER_QUESTION} token/tanya)
                </span>
                <div className="flex items-center gap-2">
                  {!purchasedSkills.includes('python') && onBuySkill && (
                    <button
                      type="button"
                      onClick={() => onBuySkill('python', COBY_SKILL_MAP.python.price)}
                      className="px-2.5 py-1 rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-100 font-medium transition-colors"
                    >
                      Beli Python Unlimited
                    </button>
                  )}
                  {onActivateFullAccess && (
                    <button
                      type="button"
                      onClick={onActivateFullAccess}
                      className="px-2.5 py-1 rounded bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 text-amber-200 font-medium transition-colors"
                    >
                      Pesan Full Akses ({FULL_ACCESS_MONTHLY_PRICE})
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* Interactive Skill Selector */}
            <div className="flex items-center gap-1.5 px-4 py-2 border-b border-zinc-800/80 bg-[#111114] overflow-x-auto">
              {COBY_SKILLS.map((skill) => {
                const active = activeSkill === skill.id;
                const unlocked = isSkillUnlockedForUser(
                  skill.id,
                  isOwner,
                  purchasedSkills,
                  hasFullAccess,
                  hasFreeTime
                );
                return (
                  <button
                    key={skill.id}
                    type="button"
                    onClick={() => {
                      if (!unlocked) {
                        if (onBuySkill) {
                          onBuySkill(skill.id, skill.price);
                        } else {
                          onNotify(
                            `Skill ${skill.label} (${skill.price ?? 'Berbayar'}) terkunci. Hubungi Admin via Gmail, IG, atau Telegram untuk membeli.`,
                            'error'
                          );
                        }
                        return;
                      }
                      setActiveSkill(skill.id);
                      setShowSnippets(false);
                    }}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 border ${
                      active
                        ? skill.tier === 'ultimate'
                          ? 'bg-amber-400 text-zinc-950 border-amber-300 font-semibold'
                          : 'bg-zinc-100 text-zinc-950 border-zinc-100'
                        : skill.tier === 'ultimate'
                        ? unlocked
                          ? 'bg-amber-500/15 text-amber-200 border-amber-500/45 hover:bg-amber-500/25'
                          : 'bg-amber-950/30 text-amber-300/80 border-amber-500/35 hover:text-amber-200'
                        : unlocked
                        ? 'bg-zinc-900 text-zinc-300 border-zinc-800 hover:text-zinc-100 hover:border-zinc-700'
                        : 'bg-zinc-950 text-zinc-500 border-zinc-800/70 hover:text-zinc-300 hover:border-zinc-700'
                    }`}
                    title={
                      unlocked
                        ? skill.description
                        : `Terkunci (${skill.price ?? 'Berbayar'}) — Beli item ${skill.label} atau Full Akses ${FULL_ACCESS_MONTHLY_PRICE}`
                    }
                  >
                    {!unlocked && <Lock className="w-2.5 h-2.5 text-amber-400 shrink-0" />}
                    <span>{skill.label}</span>
                    {skill.tier === 'ultimate' && (
                      <span className="px-1 rounded bg-amber-500/25 text-[9px] font-bold uppercase tracking-wide text-amber-200">
                        GOD
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {showSnippets ? (
              <div className="flex-1 overflow-y-auto p-4 space-y-3">
                <div className="flex items-center justify-between gap-3 flex-wrap">
                  <p className="text-xs text-zinc-400">
                    Snippet tersimpan pribadi di akun {user?.email ?? OWNER_EMAIL}
                  </p>
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      disabled={loadingSnippets}
                      onClick={() =>
                        void loadSnippets({ reset: true, filter: snippetFilter, force: true })
                      }
                      className="inline-flex items-center gap-1.5 text-xs text-zinc-400 hover:text-zinc-100 disabled:opacity-50"
                      title="Muat ulang dari server"
                    >
                      <RefreshCw
                        className={`w-3.5 h-3.5 ${loadingSnippets ? 'animate-spin' : ''}`}
                      />
                      <span>Muat ulang</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowSnippets(false)}
                      className="text-xs text-zinc-300 hover:text-white underline underline-offset-4"
                    >
                      Kembali ke terminal
                    </button>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                  <button
                    type="button"
                    onClick={() => setSnippetFilter('all')}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-medium border whitespace-nowrap shrink-0 transition-colors ${
                      snippetFilter === 'all'
                        ? 'bg-zinc-100 text-zinc-950 border-zinc-100'
                        : 'bg-zinc-900 text-zinc-400 border-zinc-800 hover:text-zinc-100'
                    }`}
                  >
                    Semua
                  </button>
                  {COBY_SKILLS.map((skill) => {
                    const active = snippetFilter === skill.id;
                    return (
                      <button
                        key={skill.id}
                        type="button"
                        onClick={() => setSnippetFilter(skill.id)}
                        className={`px-2.5 py-1 rounded-md text-[11px] font-medium border whitespace-nowrap shrink-0 transition-colors ${
                          active
                            ? 'bg-zinc-100 text-zinc-950 border-zinc-100'
                            : 'bg-zinc-900 text-zinc-400 border-zinc-800 hover:text-zinc-100'
                        }`}
                      >
                        {skill.label}
                      </button>
                    );
                  })}
                </div>

                {loadingSnippets ? (
                  <p className="text-xs text-zinc-500 py-8 text-center">Memuat snippet...</p>
                ) : snippets.length === 0 ? (
                  <p className="text-xs text-zinc-500 py-12 text-center">
                    {snippetFilter === 'all'
                      ? 'Belum ada snippet tersimpan. Klik ikon Simpan pada balasan Arie Agen untuk menyimpannya di cloud akun Anda.'
                      : `Belum ada snippet untuk skill ${COBY_SKILL_MAP[snippetFilter]?.label ?? snippetFilter}.`}
                  </p>
                ) : (
                  <>
                    {snippets.map((item) => (
                      <div
                        key={item.id}
                        className="rounded-xl bg-[#141416] border border-zinc-800 p-4 space-y-2.5"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <p className="text-[11px] text-zinc-400">
                              {COBY_SKILL_MAP[item.skill]?.label ?? item.skill} · {item.createdAtText}
                            </p>
                            <h3 className="text-xs font-semibold text-zinc-100 mt-0.5 truncate">
                              {item.title}
                            </h3>
                          </div>
                          <button
                            type="button"
                            onClick={() => void handleDeleteSnippet(item.id)}
                            className="p-1.5 rounded text-zinc-500 hover:text-rose-400 hover:bg-zinc-800 shrink-0"
                            aria-label="Hapus snippet"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                        <pre
                          data-protected-code="true"
                          className="select-none text-xs font-mono text-zinc-300 whitespace-pre-wrap break-words bg-[#0A0A0B] border border-zinc-800/80 rounded-lg p-3 max-h-60 overflow-y-auto"
                        >
                          {item.output}
                        </pre>
                      </div>
                    ))}

                    {snippetHasMore && (
                      <div className="flex justify-center pt-2">
                        <button
                          type="button"
                          disabled={loadingMoreSnippets}
                          onClick={() =>
                            void loadSnippets({ reset: false, filter: snippetFilter })
                          }
                          className="px-4 py-2 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-xs font-medium text-zinc-200 transition-colors disabled:opacity-60"
                        >
                          {loadingMoreSnippets ? 'Memuat...' : 'Muat lebih banyak'}
                        </button>
                      </div>
                    )}
                  </>
                )}
              </div>
            ) : (
              <>
                <div
                  ref={scrollRef}
                  onClick={() => inputRef.current?.focus()}
                  className="flex-1 overflow-y-auto p-4 font-mono text-xs leading-relaxed space-y-3"
                >
                  {lines.map((line) => (
                    <div key={line.id}>
                      {line.kind === 'ai' ? (
                        <div className="bg-zinc-900/70 border border-zinc-800/80 rounded-xl p-3 space-y-2">
                          <div className="flex items-center justify-between gap-3 border-b border-zinc-800/80 pb-2">
                            <span className="text-[11px] text-zinc-400">
                              Arie Agen · {COBY_SKILL_MAP[line.skill ?? 'general'].label}
                            </span>
                             <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  void handleDownloadPureZip(line);
                                }}
                                className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded text-[11px] bg-indigo-600/20 text-indigo-300 hover:bg-indigo-600/30 border border-indigo-500/30"
                                title="Download .zip (Hanya kode bersih, tanpa teks lain)"
                              >
                                <Download className="w-3 h-3" />
                                <span>Download .zip</span>
                              </button>
                              {isOwner && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    void handleCopy(line);
                                  }}
                                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800"
                                >
                                  {copiedId === line.id ? (
                                    <>
                                      <Check className="w-3 h-3" />
                                      <span>Disalin</span>
                                    </>
                                  ) : (
                                    <>
                                      <Copy className="w-3 h-3" />
                                      <span>Salin</span>
                                    </>
                                  )}
                                </button>
                              )}
                              {isOwner && (
                                <button
                                  type="button"
                                  disabled={savingId === line.id}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    void handleSaveLine(line);
                                  }}
                                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 disabled:opacity-50"
                                >
                                  <Bookmark className="w-3 h-3" />
                                  <span>{savingId === line.id ? 'Menyimpan...' : 'Simpan'}</span>
                                </button>
                              )}
                            </div>
                          </div>
                          <pre
                            data-protected-code="true"
                            className="select-none whitespace-pre-wrap break-words text-zinc-200"
                          >
                            {line.text}
                          </pre>
                        </div>
                      ) : (
                        <div>
                          <pre
                            className={`whitespace-pre-wrap break-words ${
                              line.kind === 'input'
                                ? 'text-zinc-100 font-medium'
                                : line.kind === 'error'
                                ? 'text-rose-400'
                                : 'text-zinc-400'
                            }`}
                          >
                            {line.text}
                          </pre>
                          {line.imageUrl && (
                            <div className="mt-2">
                              <img
                                src={line.imageUrl}
                                alt="Lampiran"
                                className="max-h-48 rounded-xl border border-zinc-800 object-cover shadow-md"
                              />
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  ))}
                  {busy && (
                    <p className="text-zinc-500 font-mono text-xs">
                      Arie Agen ({COBY_SKILL_MAP[activeSkill].label}) sedang menyusun jawaban...
                    </p>
                  )}
                </div>

                {attachedImage && (
                  <div className="flex items-center gap-2.5 px-4 py-2 border-t border-zinc-800/80 bg-[#141418] text-xs">
                    <img
                      src={attachedImage.dataUrl}
                      alt="Preview"
                      className="w-9 h-9 rounded-lg object-cover border border-zinc-700 shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-zinc-200 font-medium truncate text-[11px]">
                        {attachedImage.name}
                      </p>
                      <p className="text-[10px] text-zinc-500">Gambar siap dikirim ke Arie Agen</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setAttachedImage(null)}
                      className="p-1 rounded text-zinc-400 hover:text-rose-400 hover:bg-zinc-800 shrink-0"
                      aria-label="Batalkan lampiran gambar"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                )}
                <div className="flex items-center gap-2 px-3 sm:px-4 py-2.5 sm:py-3 border-t border-zinc-800 bg-[#111114] font-mono text-xs">
                  <label
                    className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 cursor-pointer shrink-0 transition-colors"
                    title="Lampirkan Gambar"
                  >
                    <ImageIcon className="w-4 h-4 text-blue-400" />
                    <input
                      ref={imageInputRef}
                      type="file"
                      accept="image/*"
                      onChange={handleImageAttach}
                      className="hidden"
                    />
                  </label>
                  <span className="text-zinc-500 select-none whitespace-nowrap shrink-0">
                    {COBY_SKILL_MAP[activeSkill].alias} $
                  </span>
                  <input
                    ref={inputRef}
                    type="text"
                    disabled={busy}
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                    onKeyDown={handleKeyDown}
                    placeholder={
                      attachedImage
                        ? 'Tulis pertanyaan untuk gambar ini...'
                        : COBY_SKILL_MAP[activeSkill].samplePrompt
                    }
                    autoComplete="off"
                    spellCheck={false}
                    className="flex-1 min-w-0 bg-transparent text-zinc-100 placeholder-zinc-600 focus:outline-none disabled:opacity-60"
                  />
                  <button
                    type="button"
                    disabled={busy || (!input.trim() && !attachedImage)}
                    onClick={() => {
                      runCommand(input);
                      setInput('');
                    }}
                    className="inline-flex items-center justify-center p-2 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-40 text-white shrink-0 transition-colors"
                    aria-label="Kirim perintah"
                    title="Kirim"
                  >
                    <Send className="w-3.5 h-3.5" />
                  </button>
                </div>
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
}
