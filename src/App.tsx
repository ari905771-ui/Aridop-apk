/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useRef, useState } from 'react';
import { User, onAuthStateChanged } from 'firebase/auth';
import {
  ArrowRight,
  ChevronRight,
  Copy,
  Download,
  ExternalLink,
  FileArchive,
  Film,
  Globe,
  Instagram,
  KeyRound,
  Lock,
  LogOut,
  Mail,
  Menu,
  Palette,
  Plus,
  Send,
  ShieldCheck,
  Smartphone,
  Sparkles,
  TerminalSquare,
  Trash2,
  Upload,
  UserCheck,
  X,
} from 'lucide-react';
import {
  BackgroundSettings,
  BlogPost,
  ContactMessage,
  FreeTimeState,
  Project,
  TabId,
  ThemeAccent,
  UploadedFile,
  UserProfile,
} from './types';
import {
  DEFAULT_BACKGROUND,
  DEFAULT_BLOGS,
  DEFAULT_PROFILE,
  DEFAULT_PROJECTS,
  STORE_CATALOG,
  THEME_MAP,
} from './data/defaults';
import {
  STORAGE_KEYS,
  compressImageIfNeeded,
  downloadJson,
  loadFromStorage,
  saveToStorage,
  triggerDownload,
} from './utils/storage';
import { FileVault } from './components/FileVault';
import { ProfileEditor } from './components/ProfileEditor';
import { HiddenTerminal } from './components/HiddenTerminal';
import { OwnerLoginForm } from './components/OwnerLoginForm';
import { GameStudio3D } from './components/GameStudio3D';
import { EarthBackground } from './components/EarthBackground';
import { BackgroundSettingsModal } from './components/BackgroundSettingsModal';
import { GmailPanel } from './components/GmailPanel';
import { PopGamePanel } from './components/PopGamePanel';
import { ArieVideoPanel } from './components/ArieVideoPanel';
import ReleasesPanel from './components/ReleasesPanel';
import { PluginSkillHub } from './components/PluginSkillHub';
import {
  PendingPurchaseRequest,
  PurchaseContactModal,
} from './components/PurchaseContactModal';
import {
  buildGmailComposeUrl,
  buildInstagramChatUrl,
  buildTelegramChatUrl,
  sanitizeHttpUrl,
} from './utils/purchaseOrder';
import { installSecurityShield } from './utils/securityShield';
import {
  COBY_SKILL_MAP,
  COBY_SKILLS,
  CobySkillId,
  FEATURE_PRICES,
  FREE_TIME_DURATION_MINUTES,
  FREE_TIME_DURATION_MS,
  FREE_TIME_MAX_ACTIVATIONS_PER_DAY,
  FREE_TRIAL_COST_PER_QUESTION,
  FREE_TRIAL_INITIAL_CREDITS,
  FULL_ACCESS_MONTHLY_PRICE,
  GOD_ULTIMATE_MONTHLY_PRICE,
  PurchasableItemId,
  canAccessAppFeature,
  formatFreeTimeCountdown,
  getPurchasableItemLabel,
  hasUnlimitedSkillAccess,
  isAppFeatureItemId,
  isSkillUnlockedForUser,
} from './data/cobySkills';
import {
  OWNER_EMAIL,
  auth,
  connectGmailWithGoogle,
  consumeGoogleRedirectResult,
  deductFreeTrialCredits,
  ensureOwnerMeta,
  ensureUserAccount,
  extractGoogleBridgeCode,
  getAuthErrorMessage,
  getCachedGmailAccessToken,
  isVerifiedOwner,
  listUnlockedSkills,
  openApkAuthBridgeInBrowser,
  signInWithApkBridgeCode,
  signInWithGoogle,
  signOutOwner,
} from './lib/firebase';
import { getHostedWebAppUrl, isApkRuntime, resolveDownloadUrl, safeJsonFetch } from './lib/api';

const NAV_ITEMS: { id: TabId; label: string }[] = [
  { id: 'about', label: 'Tentang' },
  { id: 'portfolio', label: 'Portofolio' },
  { id: 'blog', label: 'Blog' },
  { id: 'studio', label: 'Studio 3D' },
  { id: 'files', label: 'Berkas' },
  { id: 'gmail', label: 'Gmail' },
  { id: 'popgame', label: 'Pop Game' },
  { id: 'arievideo', label: 'Arie Video' },
  { id: 'releases', label: 'Rilis' },
  { id: 'plugins', label: 'Plugin & GH' },
  { id: 'contact', label: 'Kontak' },
];

function getTodayIsoDay(): string {
  return new Date().toISOString().slice(0, 10);
}

export default function App() {
  const [activeTab, setActiveTab] = useState<TabId>('about');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Firebase Auth gate (All verified Google users + Admin owner)
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [gmailToken, setGmailToken] = useState<string | null>(() => getCachedGmailAccessToken());
  const isOwner = isVerifiedOwner(user);
  const isVerifiedUser = Boolean(user && user.emailVerified);
  const [purchasedSkills, setPurchasedSkills] = useState<PurchasableItemId[]>([]);
  const [purchaseRequest, setPurchaseRequest] = useState<PendingPurchaseRequest | null>(null);
  const [trialCredits, setTrialCredits] = useState<number>(FREE_TRIAL_INITIAL_CREDITS);
  const [fullAccessExpiresAtMs, setFullAccessExpiresAtMs] = useState<number>(0);

  // Free Time Trial (15 min/day across ALL features & skills for verified users)
  const [freeTimeMap, setFreeTimeMap] = useState<Record<string, FreeTimeState>>(() =>
    loadFromStorage<Record<string, FreeTimeState>>(STORAGE_KEYS.freeTime, {})
  );
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const freeTimeKey = user?.uid ?? 'guest';
  const currentFreeTime = freeTimeMap[freeTimeKey];
  const freeTimeRemainingMs = currentFreeTime ? Math.max(0, currentFreeTime.expiresAtMs - nowMs) : 0;
  const hasFreeTime = isVerifiedUser && !isOwner && freeTimeRemainingMs > 0;
  const freeTimeLabel = formatFreeTimeCountdown(freeTimeRemainingMs);
  const todayIsoDay = getTodayIsoDay();
  const freeTimeUsedToday =
    currentFreeTime?.lastActivatedDay === todayIsoDay
      ? currentFreeTime.activationsUsed
      : 0;
  const canActivateFreeTime =
    isVerifiedUser &&
    !isOwner &&
    !(fullAccessExpiresAtMs > nowMs) &&
    !hasFreeTime &&
    freeTimeUsedToday < FREE_TIME_MAX_ACTIVATIONS_PER_DAY;

  useEffect(() => {
    if (!hasFreeTime) return;
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(timer);
  }, [hasFreeTime]);

  const hasFullAccess = isOwner || (isVerifiedUser && fullAccessExpiresAtMs > nowMs);
  const canUseStudio = isVerifiedUser && canAccessAppFeature('studio', isOwner, purchasedSkills, hasFullAccess, hasFreeTime);
  const canUseFiles = isVerifiedUser && canAccessAppFeature('files', isOwner, purchasedSkills, hasFullAccess, hasFreeTime);
  const canUseGmail = isVerifiedUser && canAccessAppFeature('gmail', isOwner, purchasedSkills, hasFullAccess, hasFreeTime);
  const canUsePopGame = isVerifiedUser && canAccessAppFeature('popgame', isOwner, purchasedSkills, hasFullAccess, hasFreeTime);
  const canUseArieVideo = isVerifiedUser && canAccessAppFeature('arievideo', isOwner, purchasedSkills, hasFullAccess, hasFreeTime);
  const canUseReleases = isVerifiedUser && canAccessAppFeature('releases', isOwner, purchasedSkills, hasFullAccess, hasFreeTime);
  const canUsePlugins = isVerifiedUser && canAccessAppFeature('plugins', isOwner, purchasedSkills, hasFullAccess, hasFreeTime);

  const [profile, setProfile] = useState<UserProfile>(() => {
    const loaded = loadFromStorage(STORAGE_KEYS.profile, DEFAULT_PROFILE);
    const nextSiteName =
      !loaded.siteName || loaded.siteName === 'PenaKarya'
        ? 'Web Aridop'
        : loaded.siteName;
    const nextName =
      !loaded.name || loaded.name === 'Ari Pratama' ? "arie'x_x" : loaded.name;
    const nextTitle =
      !loaded.title || loaded.title.includes('Dicoding')
        ? 'Junior Content Writer & Web Developer'
        : loaded.title;
    const nextAvatar =
      !loaded.avatar ||
      loaded.avatar === '/src/assets/images/avatar_writer_1797733230742.jpg'
        ? '/assets/aistudio/arie_avatar_7ff38d16.jpg'
        : loaded.avatar;
    const loadedSocials = loaded.socials as Partial<UserProfile['socials']> | undefined;
    const rawInstagram = loadedSocials?.instagram?.trim();
    const rawTelegram = loadedSocials?.telegram?.trim();
    const nextInstagram =
      !rawInstagram || rawInstagram === 'https://instagram.com/dicoding'
        ? DEFAULT_PROFILE.socials.instagram
        : rawInstagram;
    const nextTelegram =
      !rawTelegram || rawTelegram === 'https://t.me/dicoding'
        ? DEFAULT_PROFILE.socials.telegram
        : /^https?:\/\//i.test(rawTelegram)
          ? rawTelegram
          : `https://${rawTelegram}`;
    return {
      ...loaded,
      siteName: nextSiteName,
      name: nextName,
      title: nextTitle,
      avatar: nextAvatar,
      socials: {
        instagram: nextInstagram,
        telegram: nextTelegram,
      },
    };
  });
  const [projects, setProjects] = useState<Project[]>(() => {
    const loaded = loadFromStorage(STORAGE_KEYS.projects, DEFAULT_PROJECTS);
    return loaded.map((p) => ({
      ...p,
      link: p.link && /dicoding\.com/i.test(p.link) ? '' : p.link,
    }));
  });
  const [blogs, setBlogs] = useState<BlogPost[]>(() =>
    loadFromStorage(STORAGE_KEYS.blogs, DEFAULT_BLOGS)
  );
  const [files, setFiles] = useState<UploadedFile[]>(() =>
    loadFromStorage(STORAGE_KEYS.files, [])
  );
  const [messages, setMessages] = useState<ContactMessage[]>(() =>
    loadFromStorage(STORAGE_KEYS.messages, [])
  );
  const [theme, setTheme] = useState<ThemeAccent>(() =>
    loadFromStorage(STORAGE_KEYS.theme, 'cobalt')
  );
  const [background, setBackground] = useState<BackgroundSettings>(() =>
    loadFromStorage(STORAGE_KEYS.background, DEFAULT_BACKGROUND)
  );

  // Overlays & modals
  const [editorOpen, setEditorOpen] = useState(false);
  const [bgModalOpen, setBgModalOpen] = useState(false);
  const [terminalOpen, setTerminalOpen] = useState(false);
  const [terminalInitialSkill, setTerminalInitialSkill] = useState<CobySkillId | undefined>(
    undefined
  );
  const [terminalInitialPrompt, setTerminalInitialPrompt] = useState<string | undefined>(
    undefined
  );
  const [loginModalOpen, setLoginModalOpen] = useState(false);
  const [apkAuthMode, setApkAuthMode] = useState<'login' | 'gmail'>(() => {
    if (typeof window === 'undefined') return 'login';
    return new URLSearchParams(window.location.search).get('apk_auth') === 'gmail'
      ? 'gmail'
      : 'login';
  });
  const [apkAuthOverlayOpen, setApkAuthOverlayOpen] = useState(() => {
    if (typeof window === 'undefined') return false;
    const mode = new URLSearchParams(window.location.search).get('apk_auth');
    return mode === '1' || mode === 'gmail';
  });
  const [apkBridgeCode, setApkBridgeCode] = useState<string | null>(null);
  const [ownerMenuOpen, setOwnerMenuOpen] = useState(false);
  const ownerMenuRef = useRef<HTMLDivElement | null>(null);
  const [selectedProject, setSelectedProject] = useState<Project | null>(null);
  const [selectedBlog, setSelectedBlog] = useState<BlogPost | null>(null);
  const [newProjectOpen, setNewProjectOpen] = useState(false);
  const [newBlogOpen, setNewBlogOpen] = useState(false);

  // New project form
  const projectImgRef = useRef<HTMLInputElement | null>(null);
  const [projectForm, setProjectForm] = useState({
    title: '',
    category: 'Penulisan Teknis',
    year: String(new Date().getFullYear()),
    description: '',
    tags: '',
    link: '',
    image: DEFAULT_PROJECTS[0].image,
  });

  // New blog form
  const [blogForm, setBlogForm] = useState({
    title: '',
    category: 'Penulisan Teknis',
    content: '',
  });
  const [generatingBlog, setGeneratingBlog] = useState(false);

  // Contact form
  const [contactForm, setContactForm] = useState({ name: '', email: '', message: '' });
  const [contactSent, setContactSent] = useState(false);

  // Toast notification
  const [toast, setToast] = useState<{ message: string; kind: 'success' | 'error' } | null>(
    null
  );

  const accent = THEME_MAP[theme];
  const cvFile = files.find((f) => f.id === profile.cvFileId) ?? null;

  const notify = (message: string, kind: 'success' | 'error' = 'success') => {
    setToast({ message, kind });
  };

  useEffect(() => {
    saveToStorage(STORAGE_KEYS.background, background);
  }, [background]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 3200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  // Anti copy-paste & DevTools inspection protection for web & WebView APK visitors
  useEffect(() => {
    return installSecurityShield(isOwner);
  }, [isOwner]);

  // Subscribe to Firebase Auth state & sync member trial credits, Full Access & purchased items
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setAuthReady(true);
      setGmailToken(currentUser ? getCachedGmailAccessToken() : null);
      if (!currentUser || !currentUser.emailVerified) {
        setPurchasedSkills([]);
        setTrialCredits(FREE_TRIAL_INITIAL_CREDITS);
        setFullAccessExpiresAtMs(0);
        return;
      }
      if (isVerifiedOwner(currentUser)) {
        setPurchasedSkills([]);
        setTrialCredits(FREE_TRIAL_INITIAL_CREDITS);
        setFullAccessExpiresAtMs(0);
        void ensureOwnerMeta(currentUser).catch(() => {
          // Handled inside helper via structured logging
        });
      } else {
        void (async () => {
          try {
            const [entitlement, skills] = await Promise.all([
              ensureUserAccount(currentUser),
              listUnlockedSkills(currentUser),
            ]);
            setTrialCredits(entitlement.credits);
            setFullAccessExpiresAtMs(entitlement.fullAccessExpiresAtMs);
            setPurchasedSkills(skills);
          } catch {
            setPurchasedSkills([]);
            setTrialCredits(FREE_TRIAL_INITIAL_CREDITS);
            setFullAccessExpiresAtMs(0);
          }
        })();
      }
    });
    return unsubscribe;
  }, []);

  useEffect(() => {
    if (!ownerMenuOpen) return;
    const handleClickOutside = (event: MouseEvent) => {
      if (
        ownerMenuRef.current &&
        !ownerMenuRef.current.contains(event.target as Node)
      ) {
        setOwnerMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [ownerMenuOpen]);

  // Handle Google Redirect fallback & APK auth token (com.apk.heckking://auth?token=...)
  useEffect(() => {
    const returnTokenToApkIfOverlay = (bridge: string | null) => {
      if (!bridge) return;
      const params = new URLSearchParams(window.location.search);
      const isBridgeOverlay = params.get('apk_auth') === '1' || params.get('apk_auth') === 'gmail';
      if (!isBridgeOverlay || isApkRuntime()) return;
      window.setTimeout(() => {
        window.location.assign(`com.apk.heckking://auth?token=${encodeURIComponent(bridge)}`);
      }, 250);
    };

    void consumeGoogleRedirectResult().then((cred) => {
      if (!cred) return;
      const includeGmail =
        new URLSearchParams(window.location.search).get('apk_auth') === 'gmail';
      const bridge = extractGoogleBridgeCode(cred, includeGmail);
      if (bridge) {
        setApkBridgeCode(bridge);
        returnTokenToApkIfOverlay(bridge);
      }
      setGmailToken(getCachedGmailAccessToken());
      if (isVerifiedOwner(cred.user)) {
        if (!apkAuthOverlayOpen) setLoginModalOpen(false);
        notify('Berhasil masuk sebagai Admin Web Aridop. Semua fitur & skill gratis!');
      } else if (cred.user.emailVerified) {
        if (!apkAuthOverlayOpen) setLoginModalOpen(false);
        notify(
          `Berhasil masuk sebagai ${cred.user.email ?? 'Pengguna'}. Mode Gratis: 200 token tes Python aktif.`
        );
      }
    });

    let lastConsumedBridgeToken = '';
    const consumeBridgeToken = async (rawToken: string) => {
      const cleaned = rawToken.trim();
      if (!cleaned || cleaned === lastConsumedBridgeToken) return;
      lastConsumedBridgeToken = cleaned;
      try {
        const cred = await signInWithApkBridgeCode(cleaned);
        setGmailToken(getCachedGmailAccessToken());
        if (isVerifiedOwner(cred.user)) {
          setLoginModalOpen(false);
          setApkAuthOverlayOpen(false);
          notify('Login APK berhasil! Akses Admin Web Aridop aktif (semua skill gratis).');
        } else if (cred.user.emailVerified) {
          setLoginModalOpen(false);
          setApkAuthOverlayOpen(false);
          notify(
            `Login APK berhasil sebagai ${cred.user.email ?? 'Pengguna'}. Mode Gratis: 200 token tes Python aktif.`
          );
        } else {
          notify('Email akun Anda belum terverifikasi.', 'error');
        }
      } catch (err) {
        lastConsumedBridgeToken = '';
        notify(getAuthErrorMessage(err), 'error');
      }
    };

    const params = new URLSearchParams(window.location.search);
    const queryToken = params.get('token');
    if (queryToken) {
      void consumeBridgeToken(queryToken);
      params.delete('token');
      const nextUrl =
        window.location.pathname +
        (params.toString() ? `?${params.toString()}` : '') +
        window.location.hash;
      window.history.replaceState({}, '', nextUrl);
    }

    const win = window as unknown as {
      __ARIDOP_PENDING_APK_AUTH_TOKEN__?: string;
      AndroidBridge?: { consumePendingAuthToken?: () => string };
    };
    const bridgeNativeToken = win.AndroidBridge?.consumePendingAuthToken?.();
    if (bridgeNativeToken && bridgeNativeToken.trim()) {
      delete win.__ARIDOP_PENDING_APK_AUTH_TOKEN__;
      void consumeBridgeToken(bridgeNativeToken);
    } else if (
      typeof win.__ARIDOP_PENDING_APK_AUTH_TOKEN__ === 'string' &&
      win.__ARIDOP_PENDING_APK_AUTH_TOKEN__.trim()
    ) {
      const pendingToken = win.__ARIDOP_PENDING_APK_AUTH_TOKEN__;
      delete win.__ARIDOP_PENDING_APK_AUTH_TOKEN__;
      void consumeBridgeToken(pendingToken);
    }

    const onBridgeEvent = (event: Event) => {
      const detail = (event as CustomEvent<string>).detail;
      if (typeof detail === 'string' && detail.trim()) {
        delete win.__ARIDOP_PENDING_APK_AUTH_TOKEN__;
        win.AndroidBridge?.consumePendingAuthToken?.();
        void consumeBridgeToken(detail);
      }
    };
    window.addEventListener('aridop-apk-auth', onBridgeEvent);
    return () => window.removeEventListener('aridop-apk-auth', onBridgeEvent);
  }, []);

  const handleSignIn = async () => {
    setSigningIn(true);
    try {
      const cred = await signInWithGoogle();
      const bridge = extractGoogleBridgeCode(cred, false);
      if (bridge) {
        setApkBridgeCode(bridge);
        if (apkAuthOverlayOpen && !isApkRuntime()) {
          window.setTimeout(() => {
            window.location.assign(`com.apk.heckking://auth?token=${encodeURIComponent(bridge)}`);
          }, 250);
        }
      }
      setGmailToken(getCachedGmailAccessToken());
      if (isVerifiedOwner(cred.user)) {
        if (!apkAuthOverlayOpen) {
          setLoginModalOpen(false);
        }
        notify('Berhasil masuk sebagai Admin Web Aridop. Semua fitur & skill terbuka gratis.');
      } else if (cred.user.emailVerified) {
        if (!apkAuthOverlayOpen) {
          setLoginModalOpen(false);
        }
        notify(
          `Berhasil masuk sebagai ${cred.user.email ?? 'Pengguna'}. Mode Gratis: 200 token tes Python aktif.`
        );
      } else {
        notify('Verifikasi email akun Anda untuk mengaktifkan akses penuh.', 'error');
      }
    } catch (err) {
      const code =
        err && typeof err === 'object' && 'code' in err
          ? String((err as { code?: unknown }).code)
          : '';
      if (code === 'auth/redirect-pending') {
        notify('Mengalihkan ke login Google...');
      } else {
        notify(getAuthErrorMessage(err), 'error');
      }
    } finally {
      setSigningIn(false);
    }
  };

  const handleConnectGmail = async () => {
    if (isApkRuntime()) {
      setApkAuthMode('gmail');
      openApkAuthBridgeInBrowser('gmail');
      notify('Membuka tab izin Gmail di dalam APK...');
      return;
    }
    setSigningIn(true);
    try {
      const cred = await connectGmailWithGoogle();
      const bridge = extractGoogleBridgeCode(cred, true);
      if (bridge) {
        setApkBridgeCode(bridge);
        if (apkAuthOverlayOpen) {
          window.setTimeout(() => {
            window.location.assign(`com.apk.heckking://auth?token=${encodeURIComponent(bridge)}`);
          }, 250);
        }
      }
      const nextToken = getCachedGmailAccessToken();
      setGmailToken(nextToken);
      if (nextToken) {
        notify(`Gmail terhubung untuk ${cred.user.email ?? 'akun Google Anda'}.`);
      } else {
        notify('Masuk berhasil. Izinkan akses Gmail saat diminta oleh Google.', 'error');
      }
    } catch (err) {
      const code =
        err && typeof err === 'object' && 'code' in err
          ? String((err as { code?: unknown }).code)
          : '';
      if (code === 'auth/redirect-pending') {
        notify('Mengalihkan ke izin Gmail Google...');
      } else {
        notify(getAuthErrorMessage(err), 'error');
      }
    } finally {
      setSigningIn(false);
    }
  };

  const handleConsumeTrialCredits = async (amount: number): Promise<number> => {
    if (isOwner || hasFullAccess) return trialCredits;
    if (!user || !user.emailVerified) {
      throw new Error('Masuk terlebih dahulu.');
    }
    const nextCredits = await deductFreeTrialCredits(user, amount);
    setTrialCredits(nextCredits);
    return nextCredits;
  };

  const openPurchaseContact = (itemLabel: string, priceLabel: string) => {
    setPurchaseRequest({ itemLabel, priceLabel });
  };

  const handleActivateFreeTime = () => {
    if (!isVerifiedUser) {
      setLoginModalOpen(true);
      notify('Login Google terlebih dahulu untuk mengaktifkan Free Time 15 menit.');
      return;
    }
    if (isOwner || hasFullAccess) {
      notify('Akun Anda sudah memiliki akses penuh tanpa batas waktu.');
      return;
    }
    if (hasFreeTime) {
      notify(`Free Time sudah aktif (${freeTimeLabel} tersisa).`);
      return;
    }
    const today = getTodayIsoDay();
    if (currentFreeTime?.lastActivatedDay === today && currentFreeTime.activationsUsed >= FREE_TIME_MAX_ACTIVATIONS_PER_DAY) {
      notify('Kuota Free Time hari ini sudah digunakan. Beli item sesuai skill atau coba lagi besok.', 'error');
      return;
    }
    const now = Date.now();
    const nextState: FreeTimeState = {
      expiresAtMs: now + FREE_TIME_DURATION_MS,
      lastActivatedDay: today,
      activationsUsed: 1,
    };
    const nextMap = { ...freeTimeMap, [freeTimeKey]: nextState };
    setNowMs(now);
    setFreeTimeMap(nextMap);
    saveToStorage(STORAGE_KEYS.freeTime, nextMap);
    notify(`Free Time ${FREE_TIME_DURATION_MINUTES} menit aktif! Semua fitur & skill terbuka sementara.`);
  };

  const handleBuySkill = (itemId: PurchasableItemId, customPrice?: string) => {
    if (itemId === 'freetime') {
      handleActivateFreeTime();
      return;
    }
    const itemLabel = getPurchasableItemLabel(itemId);
    const isFeatureItem = isAppFeatureItemId(itemId);

    if (isOwner) {
      if (isFeatureItem) {
        handleNavigate(itemId);
      } else {
        setTerminalInitialSkill(itemId);
        setTerminalInitialPrompt(undefined);
        setTerminalOpen(true);
      }
      notify(`Anda adalah Admin — ${itemLabel} sudah aktif gratis.`);
      return;
    }

    const alreadyUnlimited =
      isVerifiedUser &&
      (isFeatureItem
        ? hasFullAccess || purchasedSkills.includes(itemId)
        : hasUnlimitedSkillAccess(itemId, isOwner, purchasedSkills, hasFullAccess));

    if (alreadyUnlimited) {
      if (isFeatureItem) {
        handleNavigate(itemId);
      } else {
        setTerminalInitialSkill(itemId);
        setTerminalInitialPrompt(undefined);
        setTerminalOpen(true);
      }
      return;
    }

    const defaultPrice = isFeatureItem
      ? FEATURE_PRICES[itemId]
      : COBY_SKILL_MAP[itemId]?.price || 'Berbayar';
    const priceLabel = customPrice || defaultPrice;

    openPurchaseContact(itemLabel, priceLabel);
  };

  const handleActivateFullAccess = () => {
    if (isOwner) {
      notify('Admin Web Aridop sudah memiliki Full Akses gratis tanpa batas.');
      return;
    }
    if (isVerifiedUser && hasFullAccess) {
      notify('Paket Full Akses bulanan Anda saat ini sudah aktif.');
      return;
    }
    openPurchaseContact('Paket Full Akses Bulanan (Semua Fitur & Skill)', FULL_ACCESS_MONTHLY_PRICE);
  };

  const handleSignOut = async () => {
    try {
      await signOutOwner();
      setGmailToken(null);
      setPurchasedSkills([]);
      setTrialCredits(FREE_TRIAL_INITIAL_CREDITS);
      setFullAccessExpiresAtMs(0);
      setOwnerMenuOpen(false);
      setLoginModalOpen(false);
      setEditorOpen(false);
      setNewProjectOpen(false);
      setNewBlogOpen(false);
      notify('Anda sudah keluar dari akun.');
    } catch {
      notify('Gagal keluar akun.', 'error');
    }
  };

  const getAuthToken = async (): Promise<string | null> => {
    if (!user || !isOwner) return null;
    try {
      return await user.getIdToken();
    } catch {
      return null;
    }
  };

  const requireOwner = (action: () => void) => {
    if (!isOwner) {
      setLoginModalOpen(true);
      notify('Masuk dengan akun pemilik untuk membuka fitur ini.', 'error');
      return;
    }
    action();
  };

  // Keep document title synced with siteName
  useEffect(() => {
    document.title = `${profile.siteName} — Portofolio & Berkas`;
  }, [profile.siteName]);

  // Register Android back-button handler so back gesture closes overlays/tabs instead of exiting APK
  useEffect(() => {
    const win = window as unknown as { __ARIDOP_HANDLE_BACK__?: () => boolean };
    win.__ARIDOP_HANDLE_BACK__ = () => {
      if (apkAuthOverlayOpen) {
        setApkAuthOverlayOpen(false);
        return true;
      }
      if (loginModalOpen) {
        setLoginModalOpen(false);
        return true;
      }
      if (terminalOpen) {
        setTerminalOpen(false);
        return true;
      }
      if (editorOpen) {
        setEditorOpen(false);
        return true;
      }
      if (bgModalOpen) {
        setBgModalOpen(false);
        return true;
      }
      if (newProjectOpen) {
        setNewProjectOpen(false);
        return true;
      }
      if (newBlogOpen) {
        setNewBlogOpen(false);
        return true;
      }
      if (selectedProject) {
        setSelectedProject(null);
        return true;
      }
      if (selectedBlog) {
        setSelectedBlog(null);
        return true;
      }
      if (mobileMenuOpen) {
        setMobileMenuOpen(false);
        return true;
      }
      if (ownerMenuOpen) {
        setOwnerMenuOpen(false);
        return true;
      }
      if (activeTab !== 'about') {
        setActiveTab('about');
        return true;
      }
      return false;
    };
    return () => {
      delete win.__ARIDOP_HANDLE_BACK__;
    };
  }, [
    activeTab,
    apkAuthOverlayOpen,
    bgModalOpen,
    editorOpen,
    loginModalOpen,
    mobileMenuOpen,
    newBlogOpen,
    newProjectOpen,
    ownerMenuOpen,
    selectedBlog,
    selectedProject,
    terminalOpen,
  ]);

  // Hidden terminal keyboard shortcut: Ctrl+` or Ctrl+Shift+K
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey && e.key === '`') {
        e.preventDefault();
        setTerminalOpen((prev) => !prev);
      } else if (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setTerminalOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Persist lightweight state updates automatically
  useEffect(() => {
    saveToStorage(STORAGE_KEYS.profile, profile);
  }, [profile]);

  useEffect(() => {
    saveToStorage(STORAGE_KEYS.projects, projects);
  }, [projects]);

  useEffect(() => {
    saveToStorage(STORAGE_KEYS.blogs, blogs);
  }, [blogs]);

  useEffect(() => {
    saveToStorage(STORAGE_KEYS.messages, messages);
  }, [messages]);

  useEffect(() => {
    saveToStorage(STORAGE_KEYS.theme, theme);
  }, [theme]);

  const handleAddFiles = (incoming: UploadedFile[]): boolean => {
    const next = [...incoming, ...files];
    const persistable = next.filter((f) => !f.dataUrl.startsWith('blob:'));
    const hasPersistableChange = incoming.some((f) => !f.dataUrl.startsWith('blob:'));
    setFiles(next);
    if (!hasPersistableChange) {
      return true;
    }
    return saveToStorage(STORAGE_KEYS.files, persistable);
  };

  const handleDeleteFile = (id: string) => {
    const target = files.find((f) => f.id === id);
    if (target?.dataUrl.startsWith('blob:')) {
      URL.revokeObjectURL(target.dataUrl);
    }
    const next = files.filter((f) => f.id !== id);
    saveToStorage(
      STORAGE_KEYS.files,
      next.filter((f) => !f.dataUrl.startsWith('blob:'))
    );
    setFiles(next);
    if (profile.cvFileId === id) {
      setProfile((prev) => ({ ...prev, cvFileId: null }));
    }
    if (target) notify(`"${target.name}" dihapus.`);
  };

  const handleSetCvFile = (id: string | null) => {
    setProfile((prev) => ({ ...prev, cvFileId: id }));
    notify(id ? 'CV utama berhasil dipasang pada halaman utama.' : 'Tautan CV dilepas.');
  };

  const handlePromoteFileToProject = (file: UploadedFile) => {
    const title = file.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ');
    const nextProject: Project = {
      id: `p-${Date.now()}`,
      title: title || file.name,
      category: file.kind === 'image' ? 'Visual & Karya' : 'Dokumen Publikasi',
      year: String(new Date().getFullYear()),
      description:
        file.textPreview?.slice(0, 180) ||
        `Berkas "${file.name}" yang diunggah langsung ke portofolio.`,
      image: file.kind === 'image' ? file.dataUrl : DEFAULT_PROJECTS[2].image,
      tags: [file.kind === 'image' ? 'Gambar' : file.kind.toUpperCase(), 'Unggahan'],
      link: '#',
      attachedFileId: file.id,
    };
    setProjects((prev) => [nextProject, ...prev]);
    setActiveTab('portfolio');
    notify(`"${nextProject.title}" ditambahkan ke Portofolio.`);
  };

  const handleSaveProfile = (nextProfile: UserProfile, nextTheme: ThemeAccent) => {
    setProfile(nextProfile);
    setTheme(nextTheme);
    notify('Profil dan nama website berhasil disimpan.');
  };

  const handleExportBackup = () => {
    downloadJson(
      {
        exportedAt: new Date().toISOString(),
        profile,
        theme,
        projects,
        blogs,
        messages,
        files: files.map(({ dataUrl: _dataUrl, ...meta }) => meta),
      },
      `${profile.siteName.toLowerCase().replace(/\s+/g, '-')}-backup.json`
    );
    notify('Backup JSON berhasil diunduh.');
  };

  const handleResetDefaults = () => {
    setProfile(DEFAULT_PROFILE);
    setProjects(DEFAULT_PROJECTS);
    setBlogs(DEFAULT_BLOGS);
    setFiles([]);
    setMessages([]);
    setTheme('cobalt');
    saveToStorage(STORAGE_KEYS.files, []);
    setEditorOpen(false);
    notify('Seluruh data dikembalikan ke pengaturan awal.');
  };

  const handleProjectImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const isImage =
      file.type.startsWith('image/') ||
      /\.(png|jpe?g|webp|gif|bmp|avif)$/i.test(file.name);
    if (!isImage) {
      notify('Pilih file gambar (JPG, PNG, atau WebP).', 'error');
      return;
    }
    try {
      const { dataUrl } = await compressImageIfNeeded(file, 1080, 0.82);
      setProjectForm((prev) => ({ ...prev, image: dataUrl }));
      notify('Gambar proyek siap disimpan.');
    } catch {
      notify('Gagal membaca gambar proyek.', 'error');
    }
  };

  const handleCreateProject = (e: React.FormEvent) => {
    e.preventDefault();
    if (!projectForm.title.trim()) return;
    const nextProject: Project = {
      id: `p-${Date.now()}`,
      title: projectForm.title.trim(),
      category: projectForm.category.trim() || 'Karya',
      year: projectForm.year.trim() || String(new Date().getFullYear()),
      description: projectForm.description.trim() || 'Proyek baru yang ditambahkan langsung.',
      image: projectForm.image,
      tags: projectForm.tags
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean),
      link: projectForm.link.trim() || '#',
    };
    setProjects((prev) => [nextProject, ...prev]);
    setNewProjectOpen(false);
    setProjectForm({
      title: '',
      category: 'Penulisan Teknis',
      year: String(new Date().getFullYear()),
      description: '',
      tags: '',
      link: '',
      image: DEFAULT_PROJECTS[0].image,
    });
    notify('Proyek baru berhasil ditambahkan.');
  };

  const handleGenerateBlogDraft = async () => {
    if (!blogForm.title.trim()) {
      notify('Tulis judul atau topik artikel terlebih dahulu.', 'error');
      return;
    }
    const token = await getAuthToken();
    if (!token) {
      notify('Masuk sebagai pemilik terlebih dahulu untuk memakai Arie Agen.', 'error');
      return;
    }
    setGeneratingBlog(true);
    try {
      const { ok, data } = await safeJsonFetch<{ result?: string; error?: string }>(
        '/api/ai/generate',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            prompt: `Tulis artikel blog singkat dan rapi dalam Bahasa Indonesia tanpa simbol markdown berlebihan tentang: ${blogForm.title}`,
            type: 'blog',
          }),
        }
      );
      if (ok && data.result) {
        setBlogForm((prev) => ({ ...prev, content: String(data.result).trim() }));
        notify('Draf artikel selesai dibuat oleh Arie Agen.');
      } else {
        notify(data.error || 'Arie Agen belum dapat merespons.', 'error');
      }
    } catch {
      notify('Tidak dapat menghubungi Arie Agen di server.', 'error');
    } finally {
      setGeneratingBlog(false);
    }
  };

  const handleCreateBlog = (e: React.FormEvent) => {
    e.preventDefault();
    if (!blogForm.title.trim() || !blogForm.content.trim()) return;
    const words = blogForm.content.trim().split(/\s+/).length;
    const readMin = Math.max(1, Math.round(words / 180));
    const nextBlog: BlogPost = {
      id: `b-${Date.now()}`,
      title: blogForm.title.trim(),
      category: blogForm.category.trim() || 'Tulisan',
      date: new Date().toLocaleDateString('id-ID', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      }),
      readTime: `${readMin} mnt baca`,
      excerpt: blogForm.content.trim().slice(0, 150) + (blogForm.content.length > 150 ? '…' : ''),
      content: blogForm.content.trim(),
    };
    setBlogs((prev) => [nextBlog, ...prev]);
    setNewBlogOpen(false);
    setBlogForm({ title: '', category: 'Penulisan Teknis', content: '' });
    notify('Artikel berhasil diterbitkan.');
  };

  const handleContactSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!contactForm.name.trim() || !contactForm.email.trim() || !contactForm.message.trim()) {
      return;
    }
    const entry: ContactMessage = {
      id: `m-${Date.now()}`,
      name: contactForm.name.trim(),
      email: contactForm.email.trim(),
      message: contactForm.message.trim(),
      sentAt: new Date().toLocaleString('id-ID', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      }),
    };
    setMessages((prev) => [entry, ...prev]);
    setContactForm({ name: '', email: '', message: '' });
    setContactSent(true);
    notify('Pesan Anda telah tersimpan.');
  };

  const handleNavigate = (tab: TabId) => {
    setActiveTab(tab);
    setSelectedBlog(null);
    setMobileMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleViewCatalog = () => {
    setLoginModalOpen(false);
    setOwnerMenuOpen(false);
    setMobileMenuOpen(false);
    setSelectedBlog(null);
    setActiveTab('about');
    window.setTimeout(() => {
      document.getElementById('katalog-bahan')?.scrollIntoView({ behavior: 'smooth' });
    }, 80);
  };

  const handleOrderCatalogItem = (title: string, price: string) => {
    openPurchaseContact(title, price);
  };

  const hostedAppUrl = getHostedWebAppUrl();
  const apkDownloadUrl = `${hostedAppUrl}/web-aridop.apk`;
  const zipDownloadUrl = `${hostedAppUrl}/app.zip`;

  return (
    <div className="min-h-screen bg-[#0A0A0B] text-zinc-100 flex flex-col relative">
      <EarthBackground settings={background} paused={activeTab === 'studio'} />
      <div className="relative z-10 flex flex-col min-h-screen">
      {/* Top Bar — strict 3-zone contract */}
      <header className="sticky top-0 z-40 border-b border-zinc-800/80 bg-[#0A0A0B]/90 backdrop-blur-md">
        <div className="max-w-6xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single wordmark */}
          <button
            type="button"
            onClick={() => handleNavigate('about')}
            className="font-serif text-xl font-semibold tracking-tight text-zinc-50 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-500 rounded"
          >
            {profile.siteName}
          </button>

          {/* Zone 2: Concise single-line nav links */}
          <nav className="hidden md:flex items-center gap-4 text-[13px] font-medium text-zinc-400 overflow-x-auto max-w-full">
            {NAV_ITEMS.map((item) => {
              const active = activeTab === item.id;
              const lockedFeature =
                (item.id === 'studio' && !canUseStudio) ||
                (item.id === 'files' && !canUseFiles) ||
                (item.id === 'gmail' && !canUseGmail) ||
                (item.id === 'popgame' && !canUsePopGame) ||
                (item.id === 'arievideo' && !canUseArieVideo) ||
                (item.id === 'releases' && !canUseReleases) ||
                (item.id === 'plugins' && !canUsePlugins);
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNavigate(item.id)}
                  className={`relative py-1 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 hover:text-zinc-100 ${
                    active ? 'text-zinc-50' : ''
                  }`}
                >
                  {lockedFeature && <Lock className="w-3 h-3 text-amber-400/80 shrink-0" />}
                  <span>{item.label}</span>
                  {active && (
                    <span
                      className={`absolute left-0 right-0 -bottom-[21px] h-[2px] ${accent.underline}`}
                    />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: 1 primary login/account menu (+ mobile menu toggle) */}
          <div className="flex items-center gap-3 shrink-0">
            {isVerifiedUser && user ? (
              <div className="relative hidden sm:block" ref={ownerMenuRef}>
                <button
                  type="button"
                  onClick={() => setOwnerMenuOpen((prev) => !prev)}
                  className="inline-flex items-center gap-2 pl-1.5 pr-3 py-1.5 rounded-lg bg-[#141416] hover:bg-zinc-800 border border-zinc-800 text-xs font-medium text-zinc-100 transition-colors whitespace-nowrap shrink-0"
                >
                  <img
                    src={isOwner ? profile.avatar : user.photoURL || profile.avatar}
                    alt={isOwner ? profile.name : user.displayName || 'Pengguna'}
                    referrerPolicy="no-referrer"
                    className="w-5 h-5 rounded-md object-cover object-center"
                  />
                  <span className="max-w-[120px] truncate">
                    {isOwner ? profile.name : user.displayName || user.email?.split('@')[0] || 'Pengguna'}
                  </span>
                  <span
                    className={`text-[10px] font-semibold ${
                      isOwner || hasFullAccess ? 'text-emerald-400' : 'text-blue-400'
                    }`}
                  >
                    {isOwner ? 'Admin' : hasFullAccess ? 'Full' : `${trialCredits}t`}
                  </span>
                </button>

                {ownerMenuOpen && (
                  <div className="absolute right-0 mt-2 w-64 rounded-xl bg-[#141416] border border-zinc-800 shadow-2xl overflow-hidden z-50">
                    <div className="px-4 py-3 border-b border-zinc-800/80 space-y-1">
                      <p
                        className={`inline-flex items-center gap-1.5 text-[10px] font-semibold ${
                          isOwner || hasFullAccess ? 'text-emerald-400' : 'text-blue-400'
                        }`}
                      >
                        {isOwner ? (
                          <ShieldCheck className="w-3.5 h-3.5" />
                        ) : (
                          <UserCheck className="w-3.5 h-3.5" />
                        )}
                        <span>
                          {isOwner
                            ? 'Admin (Semua Skill & Fitur Gratis)'
                            : hasFullAccess
                            ? 'Full Akses Aktif'
                            : `Mode Gratis · ${trialCredits}/${FREE_TRIAL_INITIAL_CREDITS} Token`}
                        </span>
                      </p>
                      <p className="text-xs font-semibold text-zinc-100 truncate">
                        {isOwner ? profile.name : user.displayName || 'Member Web Aridop'}
                      </p>
                      <p className="text-[11px] text-zinc-400 truncate">
                        {user.email ?? OWNER_EMAIL}
                      </p>
                    </div>
                    <div className="p-1.5 space-y-0.5">
                      {isOwner ? (
                        <button
                          type="button"
                          onClick={() => {
                            setOwnerMenuOpen(false);
                            setEditorOpen(true);
                          }}
                          className="w-full text-left px-3 py-2 rounded-lg text-xs text-zinc-200 hover:bg-zinc-800 transition-colors"
                        >
                          Edit Profil &amp; Tampilan
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={handleViewCatalog}
                          className="w-full text-left px-3 py-2 rounded-lg text-xs text-blue-300 hover:bg-zinc-800 transition-colors"
                        >
                          Beli Item / Full Akses ({purchasedSkills.length} item)
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setOwnerMenuOpen(false);
                          setBgModalOpen(true);
                        }}
                        className="w-full text-left px-3 py-2 rounded-lg text-xs text-zinc-200 hover:bg-zinc-800 transition-colors flex items-center gap-2"
                      >
                        <Palette className="w-3.5 h-3.5 text-zinc-400" />
                        <span>Background &amp; Bumi 3D</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setOwnerMenuOpen(false);
                          handleNavigate('files');
                        }}
                        className="w-full text-left px-3 py-2 rounded-lg text-xs text-zinc-200 hover:bg-zinc-800 transition-colors flex items-center justify-between gap-2"
                      >
                        <span className="inline-flex items-center gap-2">
                          <Upload className="w-3.5 h-3.5 text-zinc-400" />
                          <span>Upload &amp; Berkas</span>
                        </span>
                        {!canUseFiles && <Lock className="w-3 h-3 text-amber-400 shrink-0" />}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setOwnerMenuOpen(false);
                          handleNavigate('arievideo');
                        }}
                        className="w-full text-left px-3 py-2 rounded-lg text-xs text-blue-300 hover:bg-zinc-800 transition-colors flex items-center gap-2"
                      >
                        <Film className="w-3.5 h-3.5 text-blue-400" />
                        <span>Arie X.X Video (Anime)</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setOwnerMenuOpen(false);
                          setTerminalOpen(true);
                        }}
                        className="w-full text-left px-3 py-2 rounded-lg text-xs text-zinc-200 hover:bg-zinc-800 transition-colors flex items-center gap-2"
                      >
                        <TerminalSquare className="w-3.5 h-3.5 text-zinc-400" />
                        <span>Terminal &amp; Arie Agen</span>
                      </button>
                      {!isApkRuntime() && (
                        <button
                          type="button"
                          onClick={() => {
                            setOwnerMenuOpen(false);
                            setApkAuthOverlayOpen(true);
                          }}
                          className="w-full text-left px-3 py-2 rounded-lg text-xs text-zinc-200 hover:bg-zinc-800 transition-colors flex items-center gap-2"
                        >
                          <KeyRound className="w-3.5 h-3.5 text-blue-400" />
                          <span>Hubungkan APK Android</span>
                        </button>
                      )}
                    </div>
                    <div className="p-1.5 border-t border-zinc-800/80">
                      <button
                        type="button"
                        onClick={() => void handleSignOut()}
                        className="w-full text-left px-3 py-2 rounded-lg text-xs text-rose-400 hover:bg-zinc-800 transition-colors flex items-center gap-2"
                      >
                        <LogOut className="w-3.5 h-3.5" />
                        <span>Keluar Akun</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ) : user ? (
              <button
                type="button"
                onClick={() => setLoginModalOpen(true)}
                className="hidden sm:inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-200 transition-colors whitespace-nowrap shrink-0"
              >
                <Lock className="w-3.5 h-3.5" />
                <span>Verifikasi Email</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setLoginModalOpen(true)}
                className={`hidden sm:inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${accent.button}`}
              >
                <Lock className="w-3.5 h-3.5" />
                <span>Login</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              className="md:hidden p-2 rounded-lg text-zinc-300 hover:text-white hover:bg-zinc-900"
              aria-label="Menu navigasi"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {/* Mobile navigation drawer */}
        {mobileMenuOpen && (
          <div className="md:hidden border-t border-zinc-800 bg-[#0A0A0B] px-6 py-4 space-y-1">
            {NAV_ITEMS.map((item) => {
              const lockedFeature =
                (item.id === 'studio' && !canUseStudio) ||
                (item.id === 'files' && !canUseFiles) ||
                (item.id === 'gmail' && !canUseGmail) ||
                (item.id === 'popgame' && !canUsePopGame) ||
                (item.id === 'arievideo' && !canUseArieVideo) ||
                (item.id === 'releases' && !canUseReleases) ||
                (item.id === 'plugins' && !canUsePlugins);
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNavigate(item.id)}
                  className={`w-full text-left py-2.5 text-sm font-medium inline-flex items-center justify-between transition-colors ${
                    activeTab === item.id ? 'text-zinc-50' : 'text-zinc-400 hover:text-zinc-100'
                  }`}
                >
                  <span>{item.label}</span>
                  {lockedFeature && <Lock className="w-3.5 h-3.5 text-amber-400 shrink-0" />}
                </button>
              );
            })}

            <div className="pt-3 mt-2 border-t border-zinc-800/80 space-y-2">
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  setBgModalOpen(true);
                }}
                className="w-full text-left py-2 text-sm text-zinc-300 hover:text-white inline-flex items-center gap-2"
              >
                <Palette className="w-4 h-4 text-zinc-400" />
                <span>Tampilan &amp; Bumi 3D</span>
              </button>

              {isVerifiedUser && user ? (
                <>
                  <p
                    className={`inline-flex items-center gap-1.5 text-[11px] font-semibold ${
                      isOwner || hasFullAccess ? 'text-emerald-400' : 'text-blue-400'
                    }`}
                  >
                    {isOwner ? (
                      <ShieldCheck className="w-3.5 h-3.5" />
                    ) : (
                      <UserCheck className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {isOwner
                        ? `Admin: ${user.email}`
                        : hasFullAccess
                        ? `Full Akses: ${user.email}`
                        : `Mode Gratis (${trialCredits} Token): ${user.email}`}
                    </span>
                  </p>
                  {isOwner ? (
                    <button
                      type="button"
                      onClick={() => {
                        setMobileMenuOpen(false);
                        setEditorOpen(true);
                      }}
                      className="block w-full text-left py-2 text-sm text-zinc-200 hover:text-white"
                    >
                      Edit Profil &amp; Tampilan
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={handleViewCatalog}
                      className="block w-full text-left py-2 text-sm text-blue-300 hover:text-blue-200"
                    >
                      Beli Item / Full Akses ({purchasedSkills.length} item)
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      setTerminalOpen(true);
                    }}
                    className="block w-full text-left py-2 text-sm text-zinc-200 hover:text-white"
                  >
                    Terminal &amp; Arie Agen
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      void handleSignOut();
                    }}
                    className="block w-full text-left py-2 text-sm text-rose-400 hover:text-rose-300"
                  >
                    Keluar Akun
                  </button>
                </>
              ) : user ? (
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    setLoginModalOpen(true);
                  }}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-xs font-medium bg-amber-500/15 border border-amber-500/40 text-amber-200"
                >
                  <Lock className="w-3.5 h-3.5" />
                  <span>Verifikasi Email Akun</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    setLoginModalOpen(true);
                  }}
                  className={`w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-xs font-medium ${accent.button}`}
                >
                  <Lock className="w-3.5 h-3.5" />
                  <span>Login</span>
                </button>
              )}
            </div>
          </div>
        )}
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-6 py-12 md:py-16">
        {/* TENTANG / HERO */}
        {activeTab === 'about' && (
          <div className="space-y-16">
            <section className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
              <div className="lg:col-span-7 flex flex-col justify-between gap-8">
                <div className="space-y-5">
                  <p className="text-xs font-medium text-zinc-400 tracking-wide">
                    {profile.profession} · {profile.location}
                  </p>
                  <h1 className="font-serif text-4xl sm:text-5xl lg:text-6xl font-medium tracking-tight text-zinc-50 leading-[1.08]">
                    {profile.name}
                  </h1>
                  <p className={`text-lg font-medium ${accent.text}`}>{profile.title}</p>
                  <p className="text-base text-zinc-300 leading-relaxed max-w-xl">
                    {profile.bio}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-4 pt-2">
                  <button
                    type="button"
                    onClick={() => handleNavigate('portfolio')}
                    className={`inline-flex items-center gap-2 px-5 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${accent.button}`}
                  >
                    <span>Lihat Portofolio</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>

                  {cvFile && (
                    <button
                      type="button"
                      onClick={() => triggerDownload(cvFile.dataUrl, cvFile.name)}
                      className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg text-sm font-medium bg-[#141416] hover:bg-zinc-800 border border-zinc-800 text-zinc-100 transition-colors whitespace-nowrap shrink-0"
                    >
                      <Download className="w-4 h-4" />
                      <span>Unduh CV</span>
                    </button>
                  )}

                  {isOwner && (
                    <button
                      type="button"
                      onClick={() => setEditorOpen(true)}
                      className="px-2 py-2 text-sm font-medium text-zinc-400 hover:text-zinc-100 underline underline-offset-4 decoration-zinc-700 hover:decoration-zinc-400 transition-colors whitespace-nowrap shrink-0"
                    >
                      Edit Profil
                    </button>
                  )}
                </div>
              </div>

              <div className="lg:col-span-5">
                <div className="relative h-full min-h-[320px] lg:min-h-[420px] rounded-2xl overflow-hidden bg-[#141416] border border-zinc-800/80">
                  <img
                    src={profile.avatar}
                    alt={profile.name}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover object-center"
                  />
                </div>
              </div>
            </section>

            {/* Full-width quiet summary metrics */}
            <section className="grid grid-cols-2 md:grid-cols-4 gap-8 py-8 border-y border-zinc-800/80">
              <div>
                <p className="text-2xl font-semibold text-zinc-50 tabular-nums">
                  {projects.length}
                </p>
                <p className="text-xs text-zinc-400 mt-1">Karya Portofolio</p>
              </div>
              <div>
                <p className="text-2xl font-semibold text-zinc-50 tabular-nums">
                  {blogs.length}
                </p>
                <p className="text-xs text-zinc-400 mt-1">Artikel Terbit</p>
              </div>
              <div>
                <p className="text-2xl font-semibold text-zinc-50 tabular-nums">
                  {files.length}
                </p>
                <p className="text-xs text-zinc-400 mt-1">Berkas Tersimpan</p>
              </div>
              <div>
                <p className="text-2xl font-semibold text-zinc-50">
                  {cvFile ? 'Siap' : 'Belum'}
                </p>
                <p className="text-xs text-zinc-400 mt-1">Dokumen CV Utama</p>
              </div>
            </section>

            {/* Ringkasan Fitur Utama Web Aridop */}
            <section id="fitur-utama" className="space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 border-b border-zinc-800/80 pb-4">
                <div className="space-y-1">
                  <p className="text-xs font-medium text-blue-400">Fitur Utama</p>
                  <h2 className="font-serif text-2xl md:text-3xl font-medium text-zinc-50">
                    Semua Fitur di {profile.siteName}
                  </h2>
                </div>
                <p className="text-xs text-zinc-400 max-w-md">
                  Dari portofolio &amp; manajemen berkas hingga coding AI, game 3D, dan animasi video — semua berjalan dalam satu web &amp; APK.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {[
                  {
                    id: 'terminal',
                    icon: TerminalSquare,
                    badge: 'Gratis Uji Coba',
                    badgeTone: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35',
                    title: `Terminal & ${COBY_SKILLS.length} Skill AI`,
                    desc: 'Asisten coding multi-bahasa (Python, JS/TS, Kotlin, Android, iOS, Keamanan) hingga skill tertinggi Stokfris Game AI (bot & taktik game).',
                    action: 'Buka Terminal',
                    onClick: () => {
                      setTerminalInitialSkill('python');
                      setTerminalOpen(true);
                    },
                  },
                  {
                    id: 'studio',
                    icon: Globe,
                    badge: 'Premium',
                    badgeTone: 'bg-indigo-500/15 text-indigo-200 border-indigo-500/35',
                    title: 'Studio Game 3D',
                    desc: 'Rancang arena & level game 3D langsung di browser dengan preset siap pakai dan dukungan impor model FBX, XPS & GLB.',
                    action: canUseStudio ? 'Buka Studio' : 'Lihat Akses',
                    onClick: () => handleNavigate('studio'),
                  },
                  {
                    id: 'popgame',
                    icon: Sparkles,
                    badge: 'Premium',
                    badgeTone: 'bg-indigo-500/15 text-indigo-200 border-indigo-500/35',
                    title: 'Pop Game AI',
                    desc: 'Workspace agentic untuk Literate Coding, Bob Shell (CLI), audit keamanan SAST, analisis file/gambar & unduh proyek bersih (.zip).',
                    action: canUsePopGame ? 'Buka Pop Game' : 'Lihat Akses',
                    onClick: () => handleNavigate('popgame'),
                  },
                  {
                    id: 'arievideo',
                    icon: Film,
                    badge: 'Premium',
                    badgeTone: 'bg-indigo-500/15 text-indigo-200 border-indigo-500/35',
                    title: 'Arie X.X Video Studio',
                    desc: 'Ubah foto menjadi video animasi aksi 3-scene lengkap dengan efek sesuai prompt, musik & SFX nyata, serta naskah dubbing.',
                    action: canUseArieVideo ? 'Buka Studio' : 'Lihat Akses',
                    onClick: () => handleNavigate('arievideo'),
                  },
                  {
                    id: 'files',
                    icon: Upload,
                    badge: 'Standar',
                    badgeTone: 'bg-zinc-800 text-zinc-300 border-zinc-700',
                    title: 'Upload & File Vault',
                    desc: 'Simpan dokumen PDF, gambar & teks, pratinjau cepat, pasang CV utama di beranda, dan jadikan berkas langsung jadi karya portofolio.',
                    action: canUseFiles ? 'Buka Berkas' : 'Lihat Akses',
                    onClick: () => handleNavigate('files'),
                  },
                  {
                    id: 'gmail',
                    icon: Mail,
                    badge: 'Premium',
                    badgeTone: 'bg-indigo-500/15 text-indigo-200 border-indigo-500/35',
                    title: 'Gmail Workspace',
                    desc: 'Hubungkan akun Google untuk membaca, mencari, membalas, dan mengirim email langsung dari Web Aridop maupun APK Android.',
                    action: canUseGmail ? 'Buka Gmail' : 'Lihat Akses',
                    onClick: () => handleNavigate('gmail'),
                  },
                ].map((feature) => {
                  const Icon = feature.icon;
                  return (
                    <div
                      key={feature.id}
                      className="rounded-xl bg-[#141416]/90 border border-zinc-800/80 p-5 flex flex-col justify-between gap-4"
                    >
                      <div className="space-y-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-zinc-900 border border-zinc-800 text-zinc-200">
                            <Icon className="w-4 h-4" />
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-semibold border ${feature.badgeTone}`}
                          >
                            {feature.badge}
                          </span>
                        </div>
                        <h3 className="text-sm font-semibold text-zinc-50">{feature.title}</h3>
                        <p className="text-xs text-zinc-400 leading-relaxed">{feature.desc}</p>
                      </div>
                      <button
                        type="button"
                        onClick={feature.onClick}
                        className="inline-flex items-center gap-1 text-xs font-medium text-zinc-200 hover:text-white transition-colors w-fit"
                      >
                        <span>{feature.action}</span>
                        <ChevronRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* Role-Aware Skills & User Skill Catalog */}
            <section className="space-y-6 rounded-2xl bg-[#141416]/95 border border-zinc-800/80 p-6 md:p-8">
              <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-zinc-800/80 pb-5">
                <div className="space-y-2 max-w-2xl">
                  <p className="inline-flex items-center gap-2 text-xs font-medium">
                    {isOwner ? (
                      <>
                        <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                        <span className="text-emerald-300">
                          Akun Admin — Semua {COBY_SKILLS.length} Skill &amp; Fitur Aktif Tanpa Batas
                        </span>
                      </>
                    ) : isVerifiedUser && hasFullAccess ? (
                      <>
                        <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                        <span className="text-emerald-300">
                          Full Akses Aktif s/d{' '}
                          {new Date(fullAccessExpiresAtMs).toLocaleDateString('id-ID', {
                            day: '2-digit',
                            month: 'short',
                            year: 'numeric',
                          })}
                        </span>
                      </>
                    ) : isVerifiedUser ? (
                      <>
                        <UserCheck className="w-3.5 h-3.5 text-blue-400" />
                        <span className="text-blue-300">
                          Sisa Token Uji Coba Python: {trialCredits}/{FREE_TRIAL_INITIAL_CREDITS}
                        </span>
                      </>
                    ) : (
                      <>
                        <Globe className="w-3.5 h-3.5 text-zinc-400" />
                        <span className="text-zinc-400">
                          Tersedia Uji Coba Gratis Python (200 Token)
                        </span>
                      </>
                    )}
                  </p>
                  <h2 className="font-serif text-2xl md:text-3xl font-medium text-zinc-50">
                    {COBY_SKILLS.length} Skill AI &amp; Paket Akses
                  </h2>
                  <p className="text-sm text-zinc-400 leading-relaxed">
                    {isOwner
                      ? `Seluruh ${COBY_SKILLS.length} skill AI, Berkas, Gmail, Pop Game, Arie Video, dan Studio 3D aktif penuh untuk akun Admin (${OWNER_EMAIL}).`
                      : `Coba gratis skill Python (${FREE_TRIAL_INITIAL_CREDITS} token · ${FREE_TRIAL_COST_PER_QUESTION} kredit/tanya), atau pilih akses satuan, Premium (${FULL_ACCESS_MONTHLY_PRICE}), hingga GOD / Ultimate + Stokfris AI (${GOD_ULTIMATE_MONTHLY_PRICE}).`}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {hasFreeTime ? (
                    <span className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-mono font-semibold bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 whitespace-nowrap">
                      Free Time: {freeTimeLabel}
                    </span>
                  ) : (
                    !isOwner &&
                    !hasFullAccess && (
                      <button
                        type="button"
                        onClick={handleActivateFreeTime}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white transition-colors whitespace-nowrap"
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>
                          {!isVerifiedUser
                            ? 'Login & Free Time (15 mnt)'
                            : canActivateFreeTime
                            ? `Aktifkan Free Time (${FREE_TIME_DURATION_MINUTES} mnt)`
                            : 'Free Time Terpakai'}
                        </span>
                      </button>
                    )
                  )}
                  <button
                    type="button"
                    onClick={() => handleNavigate('plugins')}
                    className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-medium bg-zinc-800 hover:bg-zinc-700 text-zinc-100 border border-zinc-700 transition-colors whitespace-nowrap"
                  >
                    {!canUsePlugins && <Lock className="w-3 h-3 text-amber-400" />}
                    <span>Plugin &amp; GitHub</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleNavigate('studio')}
                    className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-medium bg-zinc-800 hover:bg-zinc-700 text-zinc-100 border border-zinc-700 transition-colors whitespace-nowrap"
                  >
                    {!canUseStudio && <Lock className="w-3 h-3 text-amber-400" />}
                    <span>Studio 3D</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setTerminalInitialSkill('python');
                      setTerminalInitialPrompt(undefined);
                      setTerminalOpen(true);
                    }}
                    className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${accent.button}`}
                  >
                    <TerminalSquare className="w-3.5 h-3.5" />
                    <span>
                      {isVerifiedUser ? 'Buka Terminal Arie Agen' : 'Login & Tes Python'}
                    </span>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {COBY_SKILLS.map((skill, index) => {
                  const unlocked = isSkillUnlockedForUser(
                    skill.id,
                    isOwner,
                    purchasedSkills,
                    hasFullAccess,
                    hasFreeTime
                  );
                  const unlimited = hasUnlimitedSkillAccess(
                    skill.id,
                    isOwner,
                    purchasedSkills,
                    hasFullAccess
                  );
                  const isTrialPython = !unlimited && !hasFreeTime && skill.id === 'python';
                  const isFreeTimeCard = skill.id === 'freetime';
                  const statusText = isOwner
                    ? 'Gratis (Admin)'
                    : hasFullAccess
                    ? 'Full Akses'
                    : unlimited
                    ? 'Dibeli · Aktif'
                    : isFreeTimeCard
                    ? hasFreeTime
                      ? `Aktif · ${freeTimeLabel}`
                      : canActivateFreeTime || !isVerifiedUser
                      ? 'Gratis · 15 mnt/hari'
                      : 'Terpakai Hari Ini'
                    : hasFreeTime
                    ? `Free Time · ${freeTimeLabel}`
                    : isTrialPython
                    ? `Tes (${trialCredits} Token)`
                    : skill.price ?? 'Beli';
                  const isUltimate = skill.tier === 'ultimate';
                  const isPremium =
                    skill.tier === 'premium' ||
                    ['Rp 125.000', 'Rp 150.000', 'Rp 175.000', 'Rp 200.000', 'Rp 250.000'].includes(
                      skill.price || ''
                    );
                  const tierLabel = isUltimate
                    ? 'GOD · ULTIMATE'
                    : isPremium
                    ? 'Premium'
                    : skill.id === 'python'
                    ? 'Uji Coba Gratis'
                    : 'Standar';
                  return (
                    <div
                      key={skill.id}
                      className={`rounded-xl p-4 flex flex-col justify-between gap-3 border transition-colors ${
                        isUltimate
                          ? 'bg-gradient-to-br from-amber-500/15 via-[#111014] to-purple-950/35 border-amber-400/55 shadow-lg shadow-amber-900/20 sm:col-span-2 lg:col-span-3'
                          : isPremium
                          ? 'bg-[#0E0E14]/90 border-indigo-500/30'
                          : 'bg-[#0A0A0B]/70 border-zinc-800/80'
                      }`}
                    >
                      <div className="space-y-1.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <h3 className="text-sm font-semibold text-zinc-100 inline-flex items-center gap-1.5">
                            {!unlocked && <Lock className="w-3 h-3 text-amber-400 shrink-0" />}
                            <span>
                              {index + 1}. {skill.label}
                            </span>
                            <span
                              className={`px-1.5 py-0.5 rounded text-[9px] font-bold uppercase tracking-wide border ${
                                isUltimate
                                  ? 'bg-amber-500/20 text-amber-200 border-amber-400/50'
                                  : isPremium
                                  ? 'bg-indigo-500/20 text-indigo-200 border-indigo-500/40'
                                  : 'bg-zinc-800/90 text-zinc-400 border-zinc-700/80'
                              }`}
                            >
                              {tierLabel}
                            </span>
                          </h3>
                          <span
                            className={`text-[11px] font-medium shrink-0 ${
                              isOwner || unlimited
                                ? 'text-emerald-400'
                                : isTrialPython
                                ? 'text-blue-400'
                                : isUltimate
                                ? 'text-amber-200 font-semibold'
                                : 'text-amber-300'
                            }`}
                          >
                            {statusText}
                          </span>
                        </div>
                        <p className="text-xs text-zinc-400 leading-relaxed">{skill.description}</p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => {
                            if (skill.id === 'freetime') {
                              handleActivateFreeTime();
                              return;
                            }
                            if (unlocked) {
                              if (isAppFeatureItemId(skill.id)) {
                                handleNavigate(skill.id);
                              } else {
                                setTerminalInitialSkill(skill.id);
                                setTerminalInitialPrompt(undefined);
                                setTerminalOpen(true);
                              }
                            } else {
                              handleBuySkill(skill.id, skill.price);
                            }
                          }}
                          className={`px-3 py-1.5 rounded-lg text-[11px] font-semibold transition-colors ${
                            unlocked
                              ? 'bg-zinc-800 hover:bg-zinc-700 text-zinc-100'
                              : isUltimate
                              ? 'bg-amber-400 hover:bg-amber-300 text-zinc-950'
                              : accent.button
                          }`}
                        >
                          {skill.id === 'freetime'
                            ? hasFreeTime
                              ? `Aktif (${freeTimeLabel})`
                              : 'Aktifkan Free Time'
                            : unlocked
                            ? isTrialPython
                              ? 'Tes di Terminal'
                              : isAppFeatureItemId(skill.id)
                              ? 'Buka Fitur'
                              : 'Buka di Arie Agen'
                            : `Beli (${skill.price ?? 'Buka'})`}
                        </button>
                        {isTrialPython && !isOwner && (
                          <button
                            type="button"
                            onClick={() => handleBuySkill('python', skill.price)}
                            className="px-3 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-[11px] font-medium text-amber-200 transition-colors"
                          >
                            Beli Unlimited ({skill.price})
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {!isOwner && (
                <div id="katalog-bahan" className="pt-6 border-t border-zinc-800/80 space-y-5">
                  {/* Tier Pricing Ladder */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                    <div className="rounded-xl bg-[#0A0A0B] border border-zinc-800 p-3.5 space-y-1">
                      <p className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">Level 1 · Standar</p>
                      <p className="font-semibold text-zinc-100">Rp 50.000 – Rp 100.000</p>
                      <p className="text-[11px] text-zinc-400">Bahasa dasar, Debug, Review, Keamanan, HTML/CSS, Mobile &amp; File Vault.</p>
                    </div>
                    <div className="rounded-xl bg-indigo-950/25 border border-indigo-500/35 p-3.5 space-y-1">
                      <p className="text-[10px] font-semibold uppercase tracking-wider text-indigo-300">Level 2 · Premium</p>
                      <p className="font-semibold text-zinc-100">Rp 125.000 – Rp 250.000</p>
                      <p className="text-[11px] text-zinc-400">Gmail, Android/iOS, Add&apos;on GTA, Pop Game AI, Arie X.X Video &amp; Studio 3D.</p>
                    </div>
                    <div className="rounded-xl bg-gradient-to-br from-amber-500/15 to-purple-950/35 border border-amber-400/50 p-3.5 space-y-1">
                      <p className="text-[10px] font-semibold uppercase tracking-wider text-amber-200">Level 3 · GOD / Ultimate</p>
                      <p className="font-semibold text-amber-100">Rp 450.000 – Rp 750.000</p>
                      <p className="text-[11px] text-zinc-300">Stokfris Game AI (bot &amp; taktik game kelas Stockfish) + paket All-in Ultimate.</p>
                    </div>
                  </div>

                  {/* Monthly Plans: Full Access Premium & GOD Ultimate */}
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                    <div className="rounded-2xl bg-gradient-to-br from-indigo-500/10 via-[#0A0A0B] to-blue-500/10 border border-indigo-500/35 p-5 flex flex-col justify-between gap-4">
                      <div className="space-y-2.5">
                        <p className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-indigo-300">
                          <Sparkles className="w-3.5 h-3.5" />
                          <span>PAKET PREMIUM · 30 HARI</span>
                        </p>
                        <h3 className="font-serif text-xl text-zinc-50">
                          Full Akses Premium — {FULL_ACCESS_MONTHLY_PRICE}
                        </h3>
                        <ul className="space-y-1 text-xs text-zinc-300 list-disc list-inside leading-relaxed">
                          <li>18 skill coding Standar &amp; Premium (Python, Web, Android, iOS, GTA SA)</li>
                          <li>Buka penuh Pop Game AI, Arie X.X Video &amp; Studio Game 3D</li>
                          <li>Buka penuh Upload &amp; File Vault serta Gmail Workspace</li>
                        </ul>
                      </div>
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <button
                          type="button"
                          disabled={isVerifiedUser && hasFullAccess}
                          onClick={() => handleActivateFullAccess()}
                          className={`inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold transition-colors disabled:opacity-70 ${
                            isVerifiedUser && hasFullAccess
                              ? 'bg-emerald-500/20 border border-emerald-500/40 text-emerald-200'
                              : 'bg-indigo-600 hover:bg-indigo-500 text-white'
                          }`}
                        >
                          <span>
                            {isVerifiedUser && hasFullAccess
                              ? 'Full Akses Aktif'
                              : `Pesan Premium (${FULL_ACCESS_MONTHLY_PRICE})`}
                          </span>
                        </button>
                        <p className="text-[11px] text-zinc-400">Cocok untuk developer &amp; kreator</p>
                      </div>
                    </div>

                    <div className="rounded-2xl bg-gradient-to-br from-amber-500/20 via-[#0E0B14] to-purple-950/45 border border-amber-400/60 p-5 flex flex-col justify-between gap-4 shadow-xl shadow-amber-900/15">
                      <div className="space-y-2.5">
                        <p className="inline-flex items-center gap-1.5 text-[11px] font-bold text-amber-200">
                          <Sparkles className="w-3.5 h-3.5 text-amber-300" />
                          <span>PAKET GOD · ULTIMATE ALL-IN</span>
                        </p>
                        <h3 className="font-serif text-xl text-amber-50">
                          GOD / Ultimate + Stokfris AI — {GOD_ULTIMATE_MONTHLY_PRICE}
                        </h3>
                        <ul className="space-y-1 text-xs text-zinc-200 list-disc list-inside leading-relaxed">
                          <li>Semua fitur &amp; skill di Paket Premium (berlaku 30 hari)</li>
                          <li>
                            Termasuk <strong className="text-amber-200">Stokfris Game AI</strong> (mesin taktis &amp; bot NPC cerdas ala Stockfish)
                          </li>
                          <li>Prioritas respons cepat &amp; pendampingan langsung Admin</li>
                        </ul>
                      </div>
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            openPurchaseContact(
                              'Paket GOD / ULTIMATE (All-in + Stokfris Game AI)',
                              GOD_ULTIMATE_MONTHLY_PRICE
                            )
                          }
                          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-xs font-bold text-zinc-950 transition-colors"
                        >
                          <span>Pesan GOD / Ultimate ({GOD_ULTIMATE_MONTHLY_PRICE})</span>
                        </button>
                        <p className="text-[11px] text-amber-200/80">Level tertinggi · All-in</p>
                      </div>
                    </div>
                  </div>

                  {/* Ringkas cara aktivasi */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 rounded-xl bg-[#0A0A0B] border border-zinc-800/80 p-4 text-xs">
                    <div>
                      <p className="font-semibold text-zinc-100">1. Pilih Item atau Paket</p>
                      <p className="text-zinc-400 mt-0.5">Beli satuan sesuai kebutuhan atau langsung paket bulanan All-in.</p>
                    </div>
                    <div>
                      <p className="font-semibold text-zinc-100">2. Konfirmasi ke Admin</p>
                      <p className="text-zinc-400 mt-0.5">Kirim format pesanan otomatis lewat Gmail, Instagram, atau Telegram.</p>
                    </div>
                    <div>
                      <p className="font-semibold text-zinc-100">3. Akses Langsung Terbuka</p>
                      <p className="text-zinc-400 mt-0.5">Login dengan email yang sama di Web atau APK — fitur langsung aktif.</p>
                    </div>
                  </div>

                  <div className="space-y-1">
                    <h3 className="text-base font-semibold text-zinc-100">
                      Beli Item Satuan
                    </h3>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {STORE_CATALOG.map((item) => {
                      const targetId = item.skillId;
                      const alreadyUnlocked =
                        isVerifiedUser && targetId
                          ? isAppFeatureItemId(targetId)
                            ? hasFullAccess || purchasedSkills.includes(targetId)
                            : hasUnlimitedSkillAccess(targetId, isOwner, purchasedSkills, hasFullAccess)
                          : false;
                      return (
                        <div
                          key={item.id}
                          className="rounded-xl bg-[#0A0A0B]/95 border border-zinc-800/80 p-5 flex flex-col justify-between gap-4"
                        >
                          <div className="space-y-2.5">
                            <div className="flex items-center justify-between gap-3">
                              <p className="text-[11px] font-medium text-zinc-400">
                                {item.category}
                              </p>
                              <p className={`text-sm font-semibold tabular-nums ${accent.text}`}>
                                {alreadyUnlocked ? 'Sudah Aktif' : item.price}
                              </p>
                            </div>
                            <h4 className="text-base font-semibold text-zinc-50">{item.title}</h4>
                            <p className="text-xs text-zinc-400 leading-relaxed">{item.summary}</p>
                            <ul className="space-y-1 text-xs text-zinc-400 list-disc list-inside pt-1">
                              {item.highlights.map((h) => (
                                <li key={h}>{h}</li>
                              ))}
                            </ul>
                          </div>
                          <div className="flex flex-wrap items-center gap-2">
                            {targetId ? (
                              <button
                                type="button"
                                onClick={() => {
                                  if (alreadyUnlocked) {
                                    if (isAppFeatureItemId(targetId)) {
                                      handleNavigate(targetId);
                                    } else if (targetId === 'gamedev') {
                                      handleNavigate('studio');
                                    } else {
                                      setTerminalInitialSkill(targetId);
                                      setTerminalInitialPrompt(undefined);
                                      setTerminalOpen(true);
                                    }
                                  } else {
                                    handleBuySkill(targetId, item.price);
                                  }
                                }}
                                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors ${accent.button}`}
                              >
                                <span>
                                  {alreadyUnlocked ? 'Buka Item' : `Beli · ${item.price}`}
                                </span>
                                <ChevronRight className="w-3.5 h-3.5" />
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => handleOrderCatalogItem(item.title, item.price)}
                                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors ${accent.button}`}
                              >
                                <span>{`Beli · ${item.price}`}</span>
                                <ChevronRight className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </section>

            {/* Download Android APK & Folder ZIP (app.zip) */}
            <section
              id="unduh-apk-zip"
              className="rounded-2xl bg-[#141416]/95 border border-zinc-800/80 p-6 md:p-8 space-y-6"
            >
              <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-zinc-800/80 pb-5">
                <div className="space-y-1.5 max-w-2xl">
                  <p className="text-xs font-medium text-blue-400">
                    Versi Android &amp; Source Code
                  </p>
                  <h2 className="font-serif text-2xl md:text-3xl font-medium text-zinc-50">
                    Unduh APK &amp; Paket ZIP
                  </h2>
                  <p className="text-sm text-zinc-400 leading-relaxed">
                    Gunakan APK untuk akses cepat dari HP Android, atau unduh <span className="font-mono text-zinc-200">app.zip</span> untuk source web lengkap.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="rounded-xl bg-[#0A0A0B]/90 border border-zinc-800/80 p-5 flex flex-col justify-between gap-4">
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-3">
                      <span className="inline-flex items-center gap-2 text-sm font-semibold text-zinc-100">
                        <Smartphone className="w-4 h-4 text-emerald-400" />
                        <span>Aplikasi Android</span>
                      </span>
                      <span className="text-xs font-mono text-zinc-400">web-aridop.apk</span>
                    </div>
                    <p className="text-xs text-zinc-400 leading-relaxed">
                      Mendukung Android 10 hingga 17+. Akun, fitur, dan skill otomatis tersinkron dengan versi web terbaru.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <a
                      href={resolveDownloadUrl('/web-aridop.apk')}
                      download="web-aridop.apk"
                      className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold transition-colors ${accent.button}`}
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Unduh APK</span>
                    </a>
                    <button
                      type="button"
                      onClick={() => {
                        void navigator.clipboard
                          ?.writeText(apkDownloadUrl)
                          .then(() => notify('Link download APK berhasil disalin!'))
                          .catch(() => notify(`Link APK: ${apkDownloadUrl}`));
                      }}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-xs font-medium text-zinc-200 transition-colors"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      <span>Salin Link</span>
                    </button>
                  </div>
                </div>

                <div className="rounded-xl bg-[#0A0A0B]/90 border border-zinc-800/80 p-5 flex flex-col justify-between gap-4">
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-3">
                      <span className="inline-flex items-center gap-2 text-sm font-semibold text-zinc-100">
                        <FileArchive className="w-4 h-4 text-blue-400" />
                        <span>Paket Source Code</span>
                      </span>
                      <span className="text-xs font-mono text-zinc-400">app.zip</span>
                    </div>
                    <p className="text-xs text-zinc-400 leading-relaxed">
                      Berisi kode web siap bangun dan folder tautan unduhan APK resmi di dalamnya.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <a
                      href={resolveDownloadUrl('/app.zip')}
                      download="app.zip"
                      className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-xs font-semibold text-zinc-100 transition-colors"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Unduh app.zip</span>
                    </a>
                    <button
                      type="button"
                      onClick={() => {
                        void navigator.clipboard
                          ?.writeText(zipDownloadUrl)
                          .then(() => notify('Link download app.zip berhasil disalin!'))
                          .catch(() => notify(`Link ZIP: ${zipDownloadUrl}`));
                      }}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-xs font-medium text-zinc-200 transition-colors"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      <span>Salin Link</span>
                    </button>
                  </div>
                </div>
              </div>
            </section>

            {/* Three core disciplines */}
            <section className="grid grid-cols-1 md:grid-cols-3 gap-10">
              <div className="space-y-2.5">
                <h2 className="text-base font-semibold text-zinc-100">01. Penulisan Teknis</h2>
                <p className="text-sm text-zinc-400 leading-relaxed">
                  Menyusun dokumentasi, modul belajar, dan artikel teknologi yang runtut agar mudah diterapkan oleh pembaca dari berbagai latar belakang.
                </p>
              </div>
              <div className="space-y-2.5">
                <h2 className="text-base font-semibold text-zinc-100">02. Pengembangan Web</h2>
                <p className="text-sm text-zinc-400 leading-relaxed">
                  Memahami ekosistem JavaScript, TypeScript, arsitektur antarmuka modern, serta alur deployment aplikasi berbasis web.
                </p>
              </div>
              <div className="space-y-2.5">
                <h2 className="text-base font-semibold text-zinc-100">03. Kurasi &amp; Berkas</h2>
                <p className="text-sm text-zinc-400 leading-relaxed">
                  Semua karya, gambar proyek, dokumen PDF, dan CV dapat diunggah serta dibagikan langsung dari satu tempat tanpa konfigurasi rumit.
                </p>
              </div>
            </section>

            {/* Selected work preview */}
            {projects.length > 0 && (
              <section className="space-y-6">
                <div className="flex items-end justify-between gap-4 border-b border-zinc-800/80 pb-4">
                  <h2 className="font-serif text-2xl font-medium text-zinc-50">Karya Pilihan</h2>
                  <button
                    type="button"
                    onClick={() => handleNavigate('portfolio')}
                    className="inline-flex items-center gap-1 text-xs font-medium text-zinc-400 hover:text-zinc-100 transition-colors whitespace-nowrap shrink-0"
                  >
                    <span>Lihat semua</span>
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                  {projects.slice(0, 3).map((project) => (
                    <article
                      key={project.id}
                      onClick={() => setSelectedProject(project)}
                      className="cursor-pointer group flex flex-col gap-4"
                    >
                      <div className="aspect-[4/3] w-full rounded-xl overflow-hidden bg-[#141416] border border-zinc-800/80">
                        <img
                          src={project.image}
                          alt={project.title}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                        />
                      </div>
                      <div>
                        <p className="text-xs text-zinc-400">
                          {project.category} · {project.year}
                        </p>
                        <h3 className="text-base font-semibold text-zinc-100 mt-1 group-hover:text-white">
                          {project.title}
                        </h3>
                      </div>
                    </article>
                  ))}
                </div>
              </section>
            )}
          </div>
        )}

        {/* PORTOFOLIO */}
        {activeTab === 'portfolio' && (
          <section className="space-y-10">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-zinc-800/80 pb-6">
              <div>
                <h1 className="font-serif text-3xl md:text-4xl font-medium tracking-tight text-zinc-50">
                  Portofolio
                </h1>
                <p className="text-sm text-zinc-400 mt-2">
                  Koleksi proyek, modul pembelajaran, dan publikasi yang dapat langsung diperbarui.
                </p>
              </div>
              {isOwner && (
                <button
                  type="button"
                  onClick={() => requireOwner(() => setNewProjectOpen(true))}
                  className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${accent.button}`}
                >
                  <Plus className="w-4 h-4" />
                  <span>Tambah Proyek</span>
                </button>
              )}
            </div>

            {projects.length === 0 ? (
              <div className="rounded-2xl border border-zinc-800/70 bg-[#141416]/50 px-6 py-16 text-center">
                <p className="text-sm font-medium text-zinc-200">Belum ada proyek portofolio.</p>
                <p className="text-xs text-zinc-500 mt-1">
                  Klik Tambah Proyek atau unggah berkas di tab Berkas lalu jadikan proyek.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
                {projects.map((project) => (
                  <article
                    key={project.id}
                    className="flex flex-col rounded-2xl bg-[#141416] border border-zinc-800/80 overflow-hidden group"
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedProject(project)}
                      className="aspect-[4/3] w-full overflow-hidden bg-zinc-900 text-left"
                    >
                      <img
                        src={project.image}
                        alt={project.title}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                      />
                    </button>

                    <div className="p-5 flex-1 flex flex-col gap-3">
                      <p className="text-xs text-zinc-400 tabular-nums">
                        {project.category} · {project.year}
                      </p>
                      <button
                        type="button"
                        onClick={() => setSelectedProject(project)}
                        className="text-left"
                      >
                        <h2 className="text-base font-semibold text-zinc-100 leading-snug hover:text-white">
                          {project.title}
                        </h2>
                      </button>
                      <p className="text-sm text-zinc-400 leading-relaxed flex-1">
                        {project.description}
                      </p>
                      {project.tags.length > 0 && (
                        <p className="text-xs text-zinc-500 pt-1">
                          {project.tags.join(' · ')}
                        </p>
                      )}

                      <div className="pt-3 border-t border-zinc-800/80 flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => setSelectedProject(project)}
                          className="text-xs font-medium text-zinc-200 hover:text-white"
                        >
                          Detail Karya
                        </button>
                        {isOwner && (
                          <button
                            type="button"
                            onClick={() => {
                              setProjects((prev) => prev.filter((item) => item.id !== project.id));
                              notify(`Proyek "${project.title}" dihapus.`);
                            }}
                            className="p-1.5 rounded-lg text-zinc-500 hover:text-rose-400 hover:bg-zinc-800 transition-colors"
                            aria-label={`Hapus ${project.title}`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>
        )}

        {/* BLOG */}
        {activeTab === 'blog' && (
          <section className="space-y-10">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-zinc-800/80 pb-6">
              <div>
                <h1 className="font-serif text-3xl md:text-4xl font-medium tracking-tight text-zinc-50">
                  Blog &amp; Tulisan
                </h1>
                <p className="text-sm text-zinc-400 mt-2">
                  Catatan seputar penulisan teknis, pengembangan web, dan proses kreatif.
                </p>
              </div>
              {isOwner && (
                <button
                  type="button"
                  onClick={() => requireOwner(() => setNewBlogOpen(true))}
                  className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${accent.button}`}
                >
                  <Plus className="w-4 h-4" />
                  <span>Tulis Artikel</span>
                </button>
              )}
            </div>

            {selectedBlog ? (
              <article className="max-w-3xl space-y-6">
                <button
                  type="button"
                  onClick={() => setSelectedBlog(null)}
                  className="text-xs font-medium text-zinc-400 hover:text-zinc-100"
                >
                  ← Kembali ke daftar artikel
                </button>
                <div className="space-y-3 border-b border-zinc-800/80 pb-6">
                  <p className="text-xs text-zinc-400">
                    {selectedBlog.category} · {selectedBlog.date} · {selectedBlog.readTime}
                  </p>
                  <h2 className="font-serif text-3xl md:text-4xl font-medium text-zinc-50 leading-tight">
                    {selectedBlog.title}
                  </h2>
                </div>
                <div className="text-base text-zinc-300 leading-8 whitespace-pre-line">
                  {selectedBlog.content}
                </div>
              </article>
            ) : blogs.length === 0 ? (
              <div className="rounded-2xl border border-zinc-800/70 bg-[#141416]/50 px-6 py-16 text-center">
                <p className="text-sm font-medium text-zinc-200">Belum ada artikel yang diterbitkan.</p>
                <p className="text-xs text-zinc-500 mt-1">
                  Klik Tulis Artikel untuk menambahkan tulisan pertama Anda.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-zinc-800/80 border-b border-zinc-800/80">
                {blogs.map((blog) => (
                  <article
                    key={blog.id}
                    className="py-7 flex flex-col md:flex-row md:items-start justify-between gap-6 group"
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedBlog(blog)}
                      className="flex-1 text-left space-y-2"
                    >
                      <p className="text-xs text-zinc-400 tabular-nums">
                        {blog.category} · {blog.date} · {blog.readTime}
                      </p>
                      <h2 className="font-serif text-xl md:text-2xl font-medium text-zinc-100 group-hover:text-white leading-snug">
                        {blog.title}
                      </h2>
                      <p className="text-sm text-zinc-400 leading-relaxed max-w-2xl">
                        {blog.excerpt}
                      </p>
                    </button>

                    <div className="flex items-center gap-3 shrink-0 pt-1">
                      <button
                        type="button"
                        onClick={() => setSelectedBlog(blog)}
                        className={`inline-flex items-center gap-1 text-xs font-medium whitespace-nowrap ${accent.text} hover:underline`}
                      >
                        <span>Baca</span>
                        <ChevronRight className="w-3.5 h-3.5" />
                      </button>
                      {isOwner && (
                        <button
                          type="button"
                          onClick={() => {
                            setBlogs((prev) => prev.filter((item) => item.id !== blog.id));
                            notify(`Artikel "${blog.title}" dihapus.`);
                          }}
                          className="p-1.5 rounded-lg text-zinc-500 hover:text-rose-400 hover:bg-zinc-900 transition-colors"
                          aria-label={`Hapus ${blog.title}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>
        )}

        {/* BERKAS / UPLOAD (Locked in Free Mode; unlocked via Admin, Full Access 500k/mo, or Paket Berkas) */}
        {activeTab === 'files' &&
          (canUseFiles ? (
            <FileVault
              files={files}
              cvFileId={profile.cvFileId}
              theme={theme}
              onAddFiles={handleAddFiles}
              onDeleteFile={handleDeleteFile}
              onSetCvFile={handleSetCvFile}
              onPromoteToProject={handlePromoteFileToProject}
              onNotify={notify}
            />
          ) : (
            <section className="max-w-lg mx-auto rounded-2xl bg-[#141416] border border-zinc-800/80 p-8 md:p-10 text-center space-y-5">
              <div className="mx-auto w-12 h-12 rounded-2xl bg-zinc-900 border border-zinc-800 flex items-center justify-center">
                <Lock className="w-5 h-5 text-amber-400" />
              </div>
              <div className="space-y-2">
                <h1 className="font-serif text-2xl text-zinc-50">
                  {!user
                    ? 'Masuk untuk Mengakses Berkas'
                    : !user.emailVerified
                    ? 'Verifikasi Email Akun Anda'
                    : 'Fitur Upload & Berkas Terkunci'}
                </h1>
                <p className="text-xs text-zinc-400 leading-relaxed">
                  Simpan PDF, gambar &amp; dokumen, pasang CV utama di beranda, dan ubah berkas menjadi karya portofolio. Aktifkan lewat pembelian satuan ({FEATURE_PRICES.files}) atau paket bulanan.
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2">
                {!isVerifiedUser ? (
                  <button
                    type="button"
                    onClick={() => setLoginModalOpen(true)}
                    className={`px-5 py-2.5 rounded-lg text-xs font-semibold transition-colors ${accent.button}`}
                  >
                    {user ? 'Cek Status Akun' : 'Login Google'}
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => handleBuySkill('files', FEATURE_PRICES.files)}
                      className={`px-4 py-2.5 rounded-lg text-xs font-semibold transition-colors ${accent.button}`}
                    >
                      Beli Item Berkas ({FEATURE_PRICES.files})
                    </button>
                    {canActivateFreeTime && (
                      <button
                        type="button"
                        onClick={handleActivateFreeTime}
                        className="px-4 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white transition-colors"
                      >
                        Free Time ({FREE_TIME_DURATION_MINUTES} mnt)
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleActivateFullAccess()}
                      className="px-4 py-2.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-xs font-semibold text-zinc-950 transition-colors"
                    >
                      Full Akses ({FULL_ACCESS_MONTHLY_PRICE})
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={handleViewCatalog}
                  className="px-4 py-2.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-xs font-medium text-zinc-200"
                >
                  Lihat Katalog
                </button>
              </div>
            </section>
          ))}

        {/* STUDIO GAME 3D (Locked in Free Mode; unlocked via Admin, Full Access 500k/mo, or Paket Studio 3D) */}
        {activeTab === 'studio' &&
          (canUseStudio ? (
            <GameStudio3D
              accentButtonClass={accent.button}
              isOwner={isOwner}
              isSignedIn={isVerifiedUser}
              onViewCatalog={handleViewCatalog}
              onLoginClick={() => setLoginModalOpen(true)}
              onNotify={notify}
            />
          ) : (
            <section className="max-w-lg mx-auto rounded-2xl bg-[#141416] border border-zinc-800/80 p-8 md:p-10 text-center space-y-5">
              <div className="mx-auto w-12 h-12 rounded-2xl bg-zinc-900 border border-zinc-800 flex items-center justify-center">
                <Lock className="w-5 h-5 text-amber-400" />
              </div>
              <div className="space-y-2">
                <h1 className="font-serif text-2xl text-zinc-50">
                  {!user
                    ? 'Masuk untuk Studio Game 3D'
                    : !user.emailVerified
                    ? 'Verifikasi Email Akun Anda'
                    : 'Studio Game 3D Terkunci'}
                </h1>
                <p className="text-xs text-zinc-400 leading-relaxed">
                  Bangun arena &amp; level game 3D di browser lengkap dengan preset dan impor model FBX, XPS &amp; GLB. Aktifkan lewat Paket Studio 3D (Rp 250.000) atau paket bulanan.
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2">
                {!isVerifiedUser ? (
                  <button
                    type="button"
                    onClick={() => setLoginModalOpen(true)}
                    className={`px-5 py-2.5 rounded-lg text-xs font-semibold transition-colors ${accent.button}`}
                  >
                    {user ? 'Cek Status Akun' : 'Login Google'}
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => handleBuySkill('gamedev', 'Rp 250.000')}
                      className={`px-4 py-2.5 rounded-lg text-xs font-semibold transition-colors ${accent.button}`}
                    >
                      Beli Studio 3D (Rp 250.000)
                    </button>
                    {canActivateFreeTime && (
                      <button
                        type="button"
                        onClick={handleActivateFreeTime}
                        className="px-4 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white transition-colors"
                      >
                        Free Time ({FREE_TIME_DURATION_MINUTES} mnt)
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleActivateFullAccess()}
                      className="px-4 py-2.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-xs font-semibold text-zinc-950 transition-colors"
                    >
                      Full Akses ({FULL_ACCESS_MONTHLY_PRICE})
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={handleViewCatalog}
                  className="px-4 py-2.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-xs font-medium text-zinc-200"
                >
                  Lihat Katalog
                </button>
              </div>
            </section>
          ))}

        {/* GMAIL (Locked in Free Mode; unlocked via Admin, Full Access 500k/mo, or Paket Gmail) */}
        {activeTab === 'gmail' &&
          (canUseGmail ? (
            <GmailPanel
              user={user}
              authReady={authReady}
              gmailToken={gmailToken}
              signingIn={signingIn}
              accentButtonClass={accent.button}
              onConnectGmail={handleConnectGmail}
              onOpenApkLoginModal={() => setLoginModalOpen(true)}
              onNotify={notify}
            />
          ) : (
            <section className="max-w-lg mx-auto rounded-2xl bg-[#141416] border border-zinc-800/80 p-8 md:p-10 text-center space-y-5">
              <div className="mx-auto w-12 h-12 rounded-2xl bg-zinc-900 border border-zinc-800 flex items-center justify-center">
                <Lock className="w-5 h-5 text-amber-400" />
              </div>
              <div className="space-y-2">
                <h1 className="font-serif text-2xl text-zinc-50">
                  {!user
                    ? 'Masuk untuk Integrasi Gmail'
                    : !user.emailVerified
                    ? 'Verifikasi Email Akun Anda'
                    : 'Fitur Gmail Workspace Terkunci'}
                </h1>
                <p className="text-xs text-zinc-400 leading-relaxed">
                  Baca, cari, balas, dan kirim email Gmail langsung dari Web Aridop &amp; APK dengan izin resmi Google. Aktifkan lewat item Gmail ({FEATURE_PRICES.gmail}) atau paket bulanan.
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2">
                {!isVerifiedUser ? (
                  <button
                    type="button"
                    onClick={() => setLoginModalOpen(true)}
                    className={`px-5 py-2.5 rounded-lg text-xs font-semibold transition-colors ${accent.button}`}
                  >
                    {user ? 'Cek Status Akun' : 'Login Google'}
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => handleBuySkill('gmail', FEATURE_PRICES.gmail)}
                      className={`px-4 py-2.5 rounded-lg text-xs font-semibold transition-colors ${accent.button}`}
                    >
                      Beli Item Gmail ({FEATURE_PRICES.gmail})
                    </button>
                    {canActivateFreeTime && (
                      <button
                        type="button"
                        onClick={handleActivateFreeTime}
                        className="px-4 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white transition-colors"
                      >
                        Free Time ({FREE_TIME_DURATION_MINUTES} mnt)
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleActivateFullAccess()}
                      className="px-4 py-2.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-xs font-semibold text-zinc-950 transition-colors"
                    >
                      Full Akses ({FULL_ACCESS_MONTHLY_PRICE})
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={handleViewCatalog}
                  className="px-4 py-2.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-xs font-medium text-zinc-200"
                >
                  Lihat Katalog
                </button>
              </div>
            </section>
          ))}

        {/* POP GAME / POP E ARIE GAME AI (Locked in Free Mode; unlocked via Admin, Full Access, or Paket Pop Game) */}
        {activeTab === 'popgame' &&
          (canUsePopGame ? (
            <PopGamePanel
              user={user}
              authReady={authReady}
              isOwner={isOwner}
              hasFullAccess={hasFullAccess}
              accentButtonClass={accent.button}
              onLoginClick={() => setLoginModalOpen(true)}
              onNotify={notify}
              onNavigate={handleNavigate}
            />
          ) : (
            <section className="max-w-lg mx-auto rounded-2xl bg-[#141416] border border-zinc-800/80 p-8 md:p-10 text-center space-y-5">
              <div className="mx-auto w-12 h-12 rounded-2xl bg-zinc-900 border border-zinc-800 flex items-center justify-center">
                <Lock className="w-5 h-5 text-amber-400" />
              </div>
              <div className="space-y-2">
                <h1 className="font-serif text-2xl text-zinc-50">
                  {!user
                    ? 'Masuk untuk Pop Game AI'
                    : !user.emailVerified
                    ? 'Verifikasi Email Akun Anda'
                    : 'Fitur Premium Pop Game Terkunci'}
                </h1>
                <p className="text-xs text-zinc-400 leading-relaxed">
                  Mode agentic untuk Literate Coding, Bob Shell (CLI), audit keamanan SAST, dan unduhan proyek bersih (.zip). Aktifkan lewat item Pop Game ({FEATURE_PRICES.popgame}) atau paket bulanan.
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2">
                {!isVerifiedUser ? (
                  <button
                    type="button"
                    onClick={() => setLoginModalOpen(true)}
                    className={`px-5 py-2.5 rounded-lg text-xs font-semibold transition-colors ${accent.button}`}
                  >
                    {user ? 'Cek Status Akun' : 'Login Google'}
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => handleBuySkill('popgame', FEATURE_PRICES.popgame)}
                      className={`px-4 py-2.5 rounded-lg text-xs font-semibold transition-colors ${accent.button}`}
                    >
                      Beli Pop Game ({FEATURE_PRICES.popgame})
                    </button>
                    {canActivateFreeTime && (
                      <button
                        type="button"
                        onClick={handleActivateFreeTime}
                        className="px-4 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white transition-colors"
                      >
                        Free Time ({FREE_TIME_DURATION_MINUTES} mnt)
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleActivateFullAccess()}
                      className="px-4 py-2.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-xs font-semibold text-zinc-950 transition-colors"
                    >
                      Full Akses ({FULL_ACCESS_MONTHLY_PRICE})
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={handleViewCatalog}
                  className="px-4 py-2.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-xs font-medium text-zinc-200"
                >
                  Lihat Katalog
                </button>
              </div>
            </section>
          ))}

        {/* ARIE X.X VIDEO STUDIO (Locked in Free Mode; unlocked via Admin, Full Access, or Paket Arie Video) */}
        {activeTab === 'arievideo' &&
          (canUseArieVideo ? (
            <ArieVideoPanel
              user={user}
              authReady={authReady}
              isOwner={isOwner}
              hasFullAccess={hasFullAccess}
              accentButtonClass={accent.button}
              onLoginClick={() => setLoginModalOpen(true)}
              onNotify={notify}
              onNavigate={handleNavigate}
              onOpenTerminal={() => setTerminalOpen(true)}
            />
          ) : (
            <section className="max-w-lg mx-auto rounded-2xl bg-[#141416] border border-zinc-800/80 p-8 md:p-10 text-center space-y-5">
              <div className="mx-auto w-12 h-12 rounded-2xl bg-zinc-900 border border-zinc-800 flex items-center justify-center">
                <Lock className="w-5 h-5 text-amber-400" />
              </div>
              <div className="space-y-2">
                <h1 className="font-serif text-2xl text-zinc-50">
                  {!user
                    ? 'Masuk untuk Arie X.X Video'
                    : !user.emailVerified
                    ? 'Verifikasi Email Akun Anda'
                    : 'Mode Premium Arie X.X Video Terkunci'}
                </h1>
                <p className="text-xs text-zinc-400 leading-relaxed">
                  Ubah foto menjadi video animasi aksi 3-scene dengan efek sesuai prompt, musik &amp; SFX nyata, serta naskah dubbing. Aktifkan lewat item Arie Video ({FEATURE_PRICES.arievideo}) atau paket bulanan.
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2">
                {!isVerifiedUser ? (
                  <button
                    type="button"
                    onClick={() => setLoginModalOpen(true)}
                    className={`px-5 py-2.5 rounded-lg text-xs font-semibold transition-colors ${accent.button}`}
                  >
                    {user ? 'Cek Status Akun' : 'Login Google'}
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => handleBuySkill('arievideo', FEATURE_PRICES.arievideo)}
                      className={`px-4 py-2.5 rounded-lg text-xs font-semibold transition-colors ${accent.button}`}
                    >
                      Beli Arie Video ({FEATURE_PRICES.arievideo})
                    </button>
                    {canActivateFreeTime && (
                      <button
                        type="button"
                        onClick={handleActivateFreeTime}
                        className="px-4 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white transition-colors"
                      >
                        Free Time ({FREE_TIME_DURATION_MINUTES} mnt)
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleActivateFullAccess()}
                      className="px-4 py-2.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-xs font-semibold text-zinc-950 transition-colors"
                    >
                      Full Akses ({FULL_ACCESS_MONTHLY_PRICE})
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={handleViewCatalog}
                  className="px-4 py-2.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-xs font-medium text-zinc-200"
                >
                  Lihat Katalog
                </button>
              </div>
            </section>
          ))}

        {/* RILIS OTOMATIS */}
        {activeTab === 'releases' &&
          (canUseReleases ? (
            <ReleasesPanel
              accentButtonClass={accent.button}
              theme={theme}
              isOwner={isOwner}
              canUseFeature={canUseReleases}
              onNotify={notify}
            />
          ) : (
            <section className="max-w-lg mx-auto rounded-2xl bg-[#141416] border border-zinc-800/80 p-8 md:p-10 text-center space-y-5">
              <div className="mx-auto w-12 h-12 rounded-2xl bg-zinc-900 border border-zinc-800 flex items-center justify-center">
                <Lock className="w-5 h-5 text-amber-400" />
              </div>
              <div className="space-y-2">
                <h1 className="font-serif text-2xl text-zinc-50">
                  {!user
                    ? 'Masuk untuk Pusat Rilis Otomatis'
                    : !user.emailVerified
                    ? 'Verifikasi Email Akun Anda'
                    : 'Mode Premium Rilis Otomatis Terkunci'}
                </h1>
                <p className="text-xs text-zinc-400 leading-relaxed">
                  Kelola rilis APK native dan changelog otomatis menggunakan AI Stokfris. Aktifkan lewat item Rilis Otomatis ({FEATURE_PRICES.releases}) atau paket Full Akses.
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2">
                {!isVerifiedUser ? (
                  <button
                    type="button"
                    onClick={() => setLoginModalOpen(true)}
                    className={`px-5 py-2.5 rounded-lg text-xs font-semibold transition-colors ${accent.button}`}
                  >
                    {user ? 'Cek Status Akun' : 'Login Google'}
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => handleBuySkill('releases', FEATURE_PRICES.releases)}
                      className={`px-4 py-2.5 rounded-lg text-xs font-semibold transition-colors ${accent.button}`}
                    >
                      Beli Rilis Otomatis ({FEATURE_PRICES.releases})
                    </button>
                    {canActivateFreeTime && (
                      <button
                        type="button"
                        onClick={handleActivateFreeTime}
                        className="px-4 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white transition-colors"
                      >
                        Free Time ({FREE_TIME_DURATION_MINUTES} mnt)
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleActivateFullAccess()}
                      className="px-4 py-2.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-xs font-semibold text-zinc-950 transition-colors"
                    >
                      Full Akses ({FULL_ACCESS_MONTHLY_PRICE})
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={handleViewCatalog}
                  className="px-4 py-2.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-xs font-medium text-zinc-200"
                >
                  Lihat Katalog
                </button>
              </div>
            </section>
          ))}

        {/* PLUGIN & SKILL DROP + GITHUB AUTO-UPDATE */}
        {activeTab === 'plugins' &&
          (canUsePlugins ? (
            <PluginSkillHub
              accentButtonClass={accent.button}
              isOwner={isOwner}
              onNotify={notify}
              onNavigate={handleNavigate}
              onOpenInTerminal={(skillId, prompt) => {
                setTerminalInitialSkill(skillId);
                setTerminalInitialPrompt(prompt);
                setTerminalOpen(true);
              }}
            />
          ) : (
            <section className="max-w-lg mx-auto rounded-2xl bg-[#141416] border border-zinc-800/80 p-8 md:p-10 text-center space-y-5">
              <div className="mx-auto w-12 h-12 rounded-2xl bg-zinc-900 border border-zinc-800 flex items-center justify-center">
                <Lock className="w-5 h-5 text-amber-400" />
              </div>
              <div className="space-y-2">
                <h1 className="font-serif text-2xl text-zinc-50">
                  {!user
                    ? 'Masuk untuk Plugin & GitHub Auto-Update'
                    : !user.emailVerified
                    ? 'Verifikasi Email Akun Anda'
                    : 'Fitur Plugin & GitHub Auto-Update Terkunci'}
                </h1>
                <p className="text-xs text-zinc-400 leading-relaxed">
                  Drag &amp; drop atau copy-paste plugin &amp; skill kustom, serta hasilkan workflow GitHub Actions auto-update game &amp; APK. Aktifkan lewat item Plugin &amp; GitHub ({FEATURE_PRICES.plugins}), coba Free Time 15 menit, atau paket Full Akses.
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2">
                {!isVerifiedUser ? (
                  <button
                    type="button"
                    onClick={() => setLoginModalOpen(true)}
                    className={`px-5 py-2.5 rounded-lg text-xs font-semibold transition-colors ${accent.button}`}
                  >
                    {user ? 'Cek Status Akun' : 'Login Google'}
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => handleBuySkill('plugins', FEATURE_PRICES.plugins)}
                      className={`px-4 py-2.5 rounded-lg text-xs font-semibold transition-colors ${accent.button}`}
                    >
                      Beli Plugin &amp; GitHub ({FEATURE_PRICES.plugins})
                    </button>
                    {canActivateFreeTime && (
                      <button
                        type="button"
                        onClick={handleActivateFreeTime}
                        className="px-4 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white transition-colors"
                      >
                        Free Time ({FREE_TIME_DURATION_MINUTES} mnt)
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleActivateFullAccess()}
                      className="px-4 py-2.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-xs font-semibold text-zinc-950 transition-colors"
                    >
                      Full Akses ({FULL_ACCESS_MONTHLY_PRICE})
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={handleViewCatalog}
                  className="px-4 py-2.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-xs font-medium text-zinc-200"
                >
                  Lihat Katalog
                </button>
              </div>
            </section>
          ))}

        {/* KONTAK */}
        {activeTab === 'contact' && (
          <section className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-start">
            <div className="lg:col-span-5 space-y-5">
              <h1 className="font-serif text-3xl md:text-4xl font-medium tracking-tight text-zinc-50">
                Hubungi Saya
              </h1>
              <p className="text-sm text-zinc-400 leading-relaxed">
                Terbuka untuk kolaborasi penulisan teknis, pengembangan modul edukasi, maupun diskusi proyek web.
              </p>
              <div className="space-y-4 pt-4 border-t border-zinc-800/80 text-sm">
                <div>
                  <p className="text-xs text-zinc-500">Email</p>
                  <p className="text-zinc-200 mt-0.5">{profile.email}</p>
                </div>
                <div>
                  <p className="text-xs text-zinc-500">Lokasi</p>
                  <p className="text-zinc-200 mt-0.5">{profile.location}</p>
                </div>
                <div className="pt-2 space-y-2">
                  <p className="text-xs text-zinc-400">
                    Untuk pembelian fitur/skill atau diskusi langsung:
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <a
                      href={buildGmailComposeUrl({
                        toEmail: profile.email,
                        subject: `[${profile.siteName}] Kontak & Pembelian`,
                        body: `Halo Admin ${profile.siteName},\nSaya ingin bertanya atau melakukan pembelian akses.`,
                      })}
                      target="_blank"
                      rel="noreferrer"
                      className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors ${accent.button}`}
                    >
                      <Mail className="w-3.5 h-3.5" />
                      <span>Kirim Gmail</span>
                    </a>
                    <a
                      href={buildInstagramChatUrl(profile.socials.instagram)}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-xs font-medium text-zinc-200 transition-colors"
                    >
                      <Instagram className="w-3.5 h-3.5 text-rose-400" />
                      <span>Chat IG</span>
                    </a>
                    <a
                      href={buildTelegramChatUrl(
                        profile.socials.telegram,
                        `Halo Admin ${profile.siteName}, saya ingin bertanya mengenai pembelian akses.`
                      )}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-xs font-medium text-zinc-200 transition-colors"
                    >
                      <Send className="w-3.5 h-3.5 text-sky-400" />
                      <span>Chat Telegram</span>
                    </a>
                  </div>
                </div>
              </div>
            </div>

            <div className="lg:col-span-7 rounded-2xl bg-[#141416] border border-zinc-800/80 p-6 md:p-8">
              {contactSent ? (
                <div className="py-10 space-y-4">
                  <h2 className="font-serif text-2xl text-zinc-50">Pesan terkirim</h2>
                  <p className="text-sm text-zinc-400">
                    Terima kasih sudah menghubungi {profile.name}. Pesan Anda sudah tersimpan dengan aman.
                  </p>
                  <button
                    type="button"
                    onClick={() => setContactSent(false)}
                    className="px-4 py-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-xs font-medium text-zinc-100"
                  >
                    Kirim Pesan Lain
                  </button>
                </div>
              ) : (
                <form onSubmit={handleContactSubmit} className="space-y-5">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-medium text-zinc-400 mb-1.5">
                        Nama
                      </label>
                      <input
                        type="text"
                        required
                        value={contactForm.name}
                        onChange={(e) =>
                          setContactForm({ ...contactForm, name: e.target.value })
                        }
                        placeholder="Nama lengkap"
                        className="w-full px-3.5 py-2.5 text-sm rounded-lg bg-[#0A0A0B] border border-zinc-800 text-zinc-100 placeholder-zinc-600 focus:outline-none focus:border-zinc-500"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-zinc-400 mb-1.5">
                        Email
                      </label>
                      <input
                        type="email"
                        required
                        value={contactForm.email}
                        onChange={(e) =>
                          setContactForm({ ...contactForm, email: e.target.value })
                        }
                        placeholder="nama@domain.com"
                        className="w-full px-3.5 py-2.5 text-sm rounded-lg bg-[#0A0A0B] border border-zinc-800 text-zinc-100 placeholder-zinc-600 focus:outline-none focus:border-zinc-500"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-zinc-400 mb-1.5">
                      Pesan
                    </label>
                    <textarea
                      rows={5}
                      required
                      value={contactForm.message}
                      onChange={(e) =>
                        setContactForm({ ...contactForm, message: e.target.value })
                      }
                      placeholder="Ceritakan kebutuhan proyek atau pesan Anda..."
                      className="w-full px-3.5 py-2.5 text-sm rounded-lg bg-[#0A0A0B] border border-zinc-800 text-zinc-100 placeholder-zinc-600 focus:outline-none focus:border-zinc-500"
                    />
                  </div>

                  <button
                    type="submit"
                    className={`inline-flex items-center gap-2 px-5 py-2.5 rounded-lg text-sm font-medium transition-colors ${accent.button}`}
                  >
                    <Send className="w-4 h-4" />
                    <span>Kirim Pesan</span>
                  </button>
                </form>
              )}
            </div>
          </section>
        )}
      </main>

      {/* Footer with Instagram & Telegram social links & discreet hidden console trigger */}
      <footer className="border-t border-zinc-800/80 mt-auto">
        <div className="max-w-6xl mx-auto px-6 py-8 flex flex-col sm:flex-row items-center justify-between gap-6">
          <div className="flex flex-wrap items-center justify-center sm:justify-start gap-6 text-xs text-zinc-400">
            <a
              href={sanitizeHttpUrl(
                profile.socials.instagram,
                DEFAULT_PROFILE.socials.instagram
              )}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 hover:text-zinc-100 transition-colors"
            >
              <Instagram className="w-4 h-4" />
              <span>Instagram</span>
            </a>
            <a
              href={sanitizeHttpUrl(
                profile.socials.telegram,
                DEFAULT_PROFILE.socials.telegram
              )}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 hover:text-zinc-100 transition-colors"
            >
              <Send className="w-4 h-4" />
              <span>Telegram</span>
            </a>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-xs text-zinc-500">
            <span>
              © {new Date().getFullYear()} {profile.siteName}
            </span>
            <a
              href={resolveDownloadUrl('/web-aridop.apk')}
              download="web-aridop.apk"
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-emerald-500/40 bg-[#141416] text-xs text-emerald-300 hover:text-white hover:border-emerald-400 transition-colors whitespace-nowrap"
              aria-label="Unduh APK Android Web Aridop"
              title="Unduh web-aridop.apk untuk Android 10–17+"
            >
              <Smartphone className="w-3.5 h-3.5" />
              <span>APK Android</span>
            </a>
            <a
              href={resolveDownloadUrl('/app.zip')}
              download="app.zip"
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-zinc-800 bg-[#141416] text-xs text-zinc-300 hover:text-zinc-100 hover:border-zinc-700 transition-colors whitespace-nowrap"
              aria-label="Unduh app.zip beserta link APK di folder apk"
              title="Unduh app.zip (berisi source web & folder apk/)"
            >
              <Download className="w-3.5 h-3.5" />
              <span>app.zip</span>
            </a>
            <button
              type="button"
              onClick={() => setBgModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-zinc-800 bg-[#141416] text-xs text-zinc-300 hover:text-zinc-100 hover:border-zinc-700 transition-colors whitespace-nowrap"
              aria-label="Atur tampilan dan background bumi berputar"
              title="Tampilan & Background Bumi Berputar"
            >
              <Palette className="w-3.5 h-3.5" />
              <span>Tampilan</span>
            </button>
            <button
              type="button"
              onClick={() => handleNavigate('popgame')}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-indigo-500/40 bg-[#141416] text-xs text-indigo-300 hover:text-white hover:border-indigo-500 transition-colors whitespace-nowrap"
              aria-label="Buka Pop E Arie Game AI"
              title={canUsePopGame ? 'Pop E Arie Game AI' : `Mode Premium Terkunci (${FEATURE_PRICES.popgame})`}
            >
              {!canUsePopGame ? (
                <Lock className="w-3 h-3 text-amber-400 shrink-0" />
              ) : (
                <Sparkles className="w-3.5 h-3.5 text-indigo-400" />
              )}
              <span>Pop Game</span>
            </button>
            <button
              type="button"
              onClick={() => handleNavigate('arievideo')}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-blue-500/40 bg-[#141416] text-xs text-blue-300 hover:text-white hover:border-blue-500 transition-colors whitespace-nowrap"
              aria-label="Buka Arie X.X Anime Video"
              title={canUseArieVideo ? 'Arie X.X Anime Video & Dubbing Studio' : `Mode Premium Terkunci (${FEATURE_PRICES.arievideo})`}
            >
              {!canUseArieVideo ? (
                <Lock className="w-3 h-3 text-amber-400 shrink-0" />
              ) : (
                <Film className="w-3.5 h-3.5 text-blue-400" />
              )}
              <span>Arie Video</span>
            </button>
            <button
              type="button"
              onClick={() => setTerminalOpen(true)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-zinc-800 bg-[#141416] text-xs text-zinc-300 hover:text-zinc-100 hover:border-zinc-700 transition-colors whitespace-nowrap"
              aria-label="Buka terminal dan Arie Agen"
              title="Terminal & Arie Agen (Ctrl + `)"
            >
              <TerminalSquare className="w-3.5 h-3.5" />
              <span>Terminal</span>
            </button>
          </div>
        </div>
      </footer>
      </div>

      {/* Project Detail Lightbox */}
      {selectedProject && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setSelectedProject(null)}
        >
          <div
            className="w-full max-w-2xl max-h-[90vh] flex flex-col rounded-2xl bg-[#141416] border border-zinc-800 overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="relative aspect-[16/10] bg-zinc-900 overflow-hidden">
              <img
                src={selectedProject.image}
                alt={selectedProject.title}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
              <button
                type="button"
                onClick={() => setSelectedProject(null)}
                className="absolute top-3 right-3 p-2 rounded-lg bg-black/70 text-zinc-100 hover:bg-black"
                aria-label="Tutup detail proyek"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-6 space-y-4 overflow-y-auto">
              <div>
                <p className="text-xs text-zinc-400 tabular-nums">
                  {selectedProject.category} · {selectedProject.year}
                </p>
                <h3 className="font-serif text-2xl font-medium text-zinc-50 mt-1">
                  {selectedProject.title}
                </h3>
              </div>
              <p className="text-sm text-zinc-300 leading-relaxed">
                {selectedProject.description}
              </p>
              {selectedProject.tags.length > 0 && (
                <p className="text-xs text-zinc-500">{selectedProject.tags.join(' · ')}</p>
              )}
              <div className="pt-3 flex flex-wrap items-center gap-3">
                {selectedProject.attachedFileId && (() => {
                  const attached = files.find((f) => f.id === selectedProject.attachedFileId);
                  if (!attached) return null;
                  return (
                    <button
                      type="button"
                      onClick={() => triggerDownload(attached.dataUrl, attached.name)}
                      className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-medium ${accent.button}`}
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Unduh {attached.name}</span>
                    </button>
                  );
                })()}
                {(() => {
                  const safeProjectLink = sanitizeHttpUrl(selectedProject.link, '');
                  if (!safeProjectLink) return null;
                  return (
                    <a
                      href={safeProjectLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-xs font-medium text-zinc-100"
                    >
                      <span>Buka Tautan</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  );
                })()}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* New Project Modal */}
      {newProjectOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setNewProjectOpen(false)}
        >
          <div
            className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl bg-[#141416] border border-zinc-800 p-6 space-y-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-zinc-100">Tambah Proyek Baru</h2>
              <button
                type="button"
                onClick={() => setNewProjectOpen(false)}
                className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateProject} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-zinc-400 mb-1.5">
                  Judul Proyek
                </label>
                <input
                  type="text"
                  required
                  value={projectForm.title}
                  onChange={(e) => setProjectForm({ ...projectForm, title: e.target.value })}
                  className="w-full px-3 py-2 text-sm rounded-lg bg-[#0A0A0B] border border-zinc-800 text-zinc-100 focus:outline-none focus:border-zinc-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-zinc-400 mb-1.5">
                    Kategori
                  </label>
                  <input
                    type="text"
                    value={projectForm.category}
                    onChange={(e) =>
                      setProjectForm({ ...projectForm, category: e.target.value })
                    }
                    className="w-full px-3 py-2 text-sm rounded-lg bg-[#0A0A0B] border border-zinc-800 text-zinc-100 focus:outline-none focus:border-zinc-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-400 mb-1.5">
                    Tahun
                  </label>
                  <input
                    type="text"
                    value={projectForm.year}
                    onChange={(e) => setProjectForm({ ...projectForm, year: e.target.value })}
                    className="w-full px-3 py-2 text-sm rounded-lg bg-[#0A0A0B] border border-zinc-800 text-zinc-100 focus:outline-none focus:border-zinc-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-400 mb-1.5">
                  Gambar Sampul
                </label>
                <div className="flex items-center gap-3">
                  <img
                    src={projectForm.image}
                    alt="Pratinjau sampul"
                    className="w-16 h-12 rounded-lg object-cover bg-zinc-900 border border-zinc-800"
                  />
                  <input
                    ref={projectImgRef}
                    type="file"
                    onChange={(e) => void handleProjectImageUpload(e)}
                    className="sr-only"
                  />
                  <button
                    type="button"
                    onClick={() => projectImgRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-xs font-medium text-zinc-100"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>Unggah Gambar</span>
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-400 mb-1.5">
                  Deskripsi
                </label>
                <textarea
                  rows={3}
                  value={projectForm.description}
                  onChange={(e) =>
                    setProjectForm({ ...projectForm, description: e.target.value })
                  }
                  className="w-full px-3 py-2 text-sm rounded-lg bg-[#0A0A0B] border border-zinc-800 text-zinc-100 focus:outline-none focus:border-zinc-500"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-zinc-400 mb-1.5">
                    Topik (pisahkan koma)
                  </label>
                  <input
                    type="text"
                    placeholder="React, Menulis, UI"
                    value={projectForm.tags}
                    onChange={(e) => setProjectForm({ ...projectForm, tags: e.target.value })}
                    className="w-full px-3 py-2 text-sm rounded-lg bg-[#0A0A0B] border border-zinc-800 text-zinc-100 focus:outline-none focus:border-zinc-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-400 mb-1.5">
                    Tautan Proyek
                  </label>
                  <input
                    type="url"
                    placeholder="https://..."
                    value={projectForm.link}
                    onChange={(e) => setProjectForm({ ...projectForm, link: e.target.value })}
                    className="w-full px-3 py-2 text-sm rounded-lg bg-[#0A0A0B] border border-zinc-800 text-zinc-100 focus:outline-none focus:border-zinc-500"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setNewProjectOpen(false)}
                  className="px-4 py-2 rounded-lg text-xs text-zinc-300 hover:bg-zinc-800"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className={`px-4 py-2 rounded-lg text-xs font-medium ${accent.button}`}
                >
                  Simpan Proyek
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* New Blog Modal */}
      {newBlogOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setNewBlogOpen(false)}
        >
          <div
            className="w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-2xl bg-[#141416] border border-zinc-800 p-6 space-y-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-zinc-100">Tulis Artikel Baru</h2>
              <button
                type="button"
                onClick={() => setNewBlogOpen(false)}
                className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateBlog} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-zinc-400 mb-1.5">
                  Judul Artikel
                </label>
                <input
                  type="text"
                  required
                  value={blogForm.title}
                  onChange={(e) => setBlogForm({ ...blogForm, title: e.target.value })}
                  className="w-full px-3 py-2 text-sm rounded-lg bg-[#0A0A0B] border border-zinc-800 text-zinc-100 focus:outline-none focus:border-zinc-500"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-400 mb-1.5">
                  Kategori
                </label>
                <input
                  type="text"
                  value={blogForm.category}
                  onChange={(e) => setBlogForm({ ...blogForm, category: e.target.value })}
                  className="w-full px-3 py-2 text-sm rounded-lg bg-[#0A0A0B] border border-zinc-800 text-zinc-100 focus:outline-none focus:border-zinc-500"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-medium text-zinc-400">Isi Artikel</label>
                  <button
                    type="button"
                    disabled={generatingBlog}
                    onClick={() => void handleGenerateBlogDraft()}
                    className="inline-flex items-center gap-1.5 text-xs text-zinc-300 hover:text-white disabled:opacity-50"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>{generatingBlog ? 'Arie Agen menyusun...' : 'Minta Arie Agen buatkan draf'}</span>
                  </button>
                </div>
                <textarea
                  rows={8}
                  required
                  value={blogForm.content}
                  onChange={(e) => setBlogForm({ ...blogForm, content: e.target.value })}
                  className="w-full px-3 py-2 text-sm rounded-lg bg-[#0A0A0B] border border-zinc-800 text-zinc-100 focus:outline-none focus:border-zinc-500 leading-relaxed"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setNewBlogOpen(false)}
                  className="px-4 py-2 rounded-lg text-xs text-zinc-300 hover:bg-zinc-800"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className={`px-4 py-2 rounded-lg text-xs font-medium ${accent.button}`}
                >
                  Terbitkan
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Profile Editor Modal (owner only) */}
      {editorOpen && isOwner && (
        <ProfileEditor
          profile={profile}
          theme={theme}
          onSave={handleSaveProfile}
          onClose={() => setEditorOpen(false)}
          onExportBackup={handleExportBackup}
          onResetDefaults={handleResetDefaults}
          onNotify={notify}
          getAuthToken={getAuthToken}
        />
      )}

      {/* Terminal & Arie Agen Skills */}
      <HiddenTerminal
        open={terminalOpen}
        initialSkill={terminalInitialSkill}
        initialPrompt={terminalInitialPrompt}
        onClose={() => {
          setTerminalOpen(false);
          setTerminalInitialPrompt(undefined);
        }}
        user={user}
        authReady={authReady}
        isOwner={isOwner}
        purchasedSkills={purchasedSkills}
        hasFullAccess={hasFullAccess}
        hasFreeTime={hasFreeTime}
        freeTimeLabel={freeTimeLabel}
        trialCredits={trialCredits}
        onConsumeTrialCredits={handleConsumeTrialCredits}
        onBuySkill={(skillId, priceLabel) => {
          void handleBuySkill(skillId, priceLabel);
        }}
        onActivateFullAccess={() => {
          void handleActivateFullAccess();
        }}
        onOpenCatalog={() => {
          setTerminalOpen(false);
          handleViewCatalog();
        }}
        onSignIn={handleSignIn}
        onSignOut={handleSignOut}
        profile={profile}
        projects={projects}
        blogs={blogs}
        files={files}
        messages={messages}
        theme={theme}
        onNavigate={handleNavigate}
        onChangeTheme={setTheme}
        onExportBackup={handleExportBackup}
        onNotify={notify}
      />

      {/* Dedicated Universal Login Modal */}
      {loginModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setLoginModalOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-2xl bg-[#141416] border border-zinc-800 p-6 sm:p-8 space-y-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-center gap-3">
                <img
                  src={profile.avatar}
                  alt={profile.name}
                  referrerPolicy="no-referrer"
                  className="w-11 h-11 rounded-xl object-cover object-center border border-zinc-800"
                />
                <div>
                  <h2 className="font-serif text-xl text-zinc-50 leading-tight">
                    Masuk ke {profile.siteName}
                  </h2>
                  <p className="text-xs text-zinc-400 mt-0.5">
                    Masuk dengan Google atau email untuk mengakses fitur.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setLoginModalOpen(false)}
                className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800"
                aria-label="Tutup menu login"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="rounded-xl bg-[#0A0A0B] border border-zinc-800/80 p-3.5 space-y-1">
              <p className="inline-flex items-center gap-1.5 text-[11px] font-medium text-blue-300">
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>Termasuk uji coba gratis 200 token skill Python</span>
              </p>
              <p className="text-[11px] text-zinc-400 leading-relaxed">
                Fitur premium &amp; GOD / Ultimate dapat dibuka satuan atau lewat paket bulanan di Katalog.
              </p>
            </div>

            <OwnerLoginForm
              user={user}
              isOwner={isOwner}
              signingIn={signingIn}
              authReady={authReady}
              buttonClassName={accent.button}
              onGoogleSignIn={handleSignIn}
              onSignOut={handleSignOut}
              onViewCatalog={handleViewCatalog}
              onEmailSuccess={(signedUser) => {
                if (isVerifiedOwner(signedUser)) {
                  setLoginModalOpen(false);
                  notify('Berhasil masuk sebagai Admin Web Aridop. Semua fitur & skill gratis.');
                } else if (signedUser.emailVerified) {
                  setLoginModalOpen(false);
                  notify(
                    `Berhasil masuk sebagai ${signedUser.email ?? 'Pengguna'}. Mode Gratis: 200 token tes Python aktif.`
                  );
                }
              }}
              onNotify={notify}
            />
          </div>
        </div>
      )}

      {/* Background & Rotating 3D Earth Settings Modal */}
      <BackgroundSettingsModal
        open={bgModalOpen}
        onClose={() => setBgModalOpen(false)}
        settings={background}
        theme={theme}
        onChangeSettings={setBackground}
        onChangeTheme={setTheme}
        onNotify={notify}
      />

      {/* APK Auth Bridge Modal (?apk_auth=1 in Browser -> Return Token to Android APK) */}
      {apkAuthOverlayOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setApkAuthOverlayOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-2xl bg-[#141416] border border-zinc-800 p-6 space-y-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 className="font-serif text-xl text-zinc-50">
                  {apkAuthMode === 'gmail'
                    ? 'Hubungkan Izin Gmail ke APK'
                    : 'Hubungkan Login Google ke APK'}
                </h2>
                <p className="text-xs text-zinc-400 mt-1 leading-relaxed">
                  {apkAuthMode === 'gmail'
                    ? 'Pilih akun Google dan setujui izin Gmail, lalu ketuk Buka Kembali di APK.'
                    : 'Masuk dengan akun Google Anda di browser ini, lalu ketuk Buka Kembali di APK atau salin kodenya.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setApkAuthOverlayOpen(false)}
                className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800"
                aria-label="Tutup jembatan login APK"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {!apkBridgeCode ? (
              <div className="space-y-3">
                <button
                  type="button"
                  disabled={signingIn}
                  onClick={() =>
                    void (apkAuthMode === 'gmail' ? handleConnectGmail() : handleSignIn())
                  }
                  className={`w-full py-2.5 px-4 rounded-lg text-sm font-medium transition-colors disabled:opacity-60 ${accent.button}`}
                >
                  {signingIn
                    ? 'Membuka login Google...'
                    : apkAuthMode === 'gmail'
                    ? 'Izinkan Akses Gmail untuk APK'
                    : user
                    ? 'Ambil Kode Login Google Baru'
                    : 'Login Google untuk APK'}
                </button>
                <p className="text-[11px] text-zinc-500 leading-relaxed">
                  Akun yang masuk di APK langsung tersinkron dengan status akses di web.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="rounded-xl bg-[#0A0A0B] border border-emerald-500/30 p-3 text-xs text-emerald-300">
                  Kode login APK siap dipakai!
                </div>
                <a
                  href={`com.apk.heckking://auth?token=${encodeURIComponent(apkBridgeCode)}`}
                  className={`w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg text-sm font-medium transition-colors ${accent.button}`}
                >
                  <ExternalLink className="w-4 h-4" />
                  <span>Buka Kembali di APK Web Aridop</span>
                </a>
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard
                      ?.writeText(apkBridgeCode)
                      .then(() => notify('Kode login APK disalin! Tempel di kolom login APK.'))
                      .catch(() => notify('Salin teks kode di kotak bawah secara manual.', 'error'));
                  }}
                  className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-xs font-semibold text-zinc-100 transition-colors"
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span>Salin Kode Login APK</span>
                </button>
                <textarea
                  readOnly
                  rows={3}
                  data-allow-copy="true"
                  data-allow-select="true"
                  value={apkBridgeCode}
                  onFocus={(e) => e.currentTarget.select()}
                  className="w-full px-3 py-2 text-[11px] font-mono rounded-lg bg-[#0A0A0B] border border-zinc-800 text-zinc-300 select-text"
                />
              </div>
            )}
          </div>
        </div>
      )}

      {/* Purchase Contact Modal (Gmail / Instagram / Telegram) */}
      <PurchaseContactModal
        open={Boolean(purchaseRequest)}
        request={purchaseRequest}
        siteName={profile.siteName}
        adminEmail={profile.email || OWNER_EMAIL}
        instagramUrl={profile.socials.instagram}
        telegramUrl={profile.socials.telegram}
        userEmail={user?.email}
        accentButtonClass={accent.button}
        onClose={() => setPurchaseRequest(null)}
        onNotify={notify}
      />

      {/* Quiet Toast */}
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 px-4 py-2.5 rounded-xl bg-[#18181B] border border-zinc-700 text-xs font-medium text-zinc-100 shadow-xl">
          <span className={toast.kind === 'error' ? 'text-rose-400' : 'text-zinc-100'}>
            {toast.message}
          </span>
        </div>
      )}
    </div>
  );
}
