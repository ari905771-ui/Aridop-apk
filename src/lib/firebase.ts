import { initializeApp } from 'firebase/app';
import {
  GoogleAuthProvider,
  User,
  UserCredential,
  browserLocalPersistence,
  getAuth,
  getRedirectResult,
  sendEmailVerification,
  setPersistence,
  signInWithCredential,
  signInWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
  signOut,
} from 'firebase/auth';
import {
  QueryConstraint,
  QueryDocumentSnapshot,
  Timestamp,
  collection,
  doc,
  documentId,
  getCountFromServer,
  getDoc,
  getDocFromServer,
  getDocs,
  getFirestore,
  increment,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  startAfter,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import {
  CobySkillId,
  FREE_TRIAL_COST_PER_QUESTION,
  FREE_TRIAL_INITIAL_CREDITS,
  FULL_ACCESS_DURATION_DAYS,
  PurchasableItemId,
} from '../data/cobySkills';
import { getHostedWebAppUrl, isApkRuntime } from './api';

export const OWNER_EMAIL = 'ari905771@gmail.com';
export const SNIPPET_PAGE_SIZE = 10;

const app = initializeApp(firebaseConfig);
const firestoreDatabaseId =
  (firebaseConfig as { firestoreDatabaseId?: string }).firestoreDatabaseId ||
  'ai-studio-personalportfoli-c454aee8-4883-455e-b59d-1436d2c56b16';
export const db = getFirestore(app, firestoreDatabaseId);
export const auth = getAuth(app);

void setPersistence(auth, browserLocalPersistence).catch(() => {
  // WebView fallback keeps default memory/indexedDB persistence
});

export const SCOPES = [
  'https://mail.google.com/',
  'https://www.googleapis.com/auth/gmail.addons.current.action.compose',
  'https://www.googleapis.com/auth/gmail.addons.current.message.action',
  'https://www.googleapis.com/auth/gmail.addons.current.message.metadata',
  'https://www.googleapis.com/auth/gmail.addons.current.message.readonly',
  'https://www.googleapis.com/auth/gmail.compose',
  'https://www.googleapis.com/auth/gmail.insert',
  'https://www.googleapis.com/auth/gmail.labels',
  'https://www.googleapis.com/auth/gmail.metadata',
  'https://www.googleapis.com/auth/gmail.modify',
  'https://www.googleapis.com/auth/gmail.readonly',
  'https://www.googleapis.com/auth/gmail.send',
  'https://www.googleapis.com/auth/gmail.settings.basic',
  'https://www.googleapis.com/auth/gmail.settings.sharing',
] as const;

// Standard Google Sign-In for ALL users (profile & email only — avoids OAuth testing/restricted-scope block)
const googleLoginProvider = new GoogleAuthProvider();
googleLoginProvider.setCustomParameters({ prompt: 'select_account' });

// Explicit Gmail Workspace OAuth provider (used only when connecting Gmail inbox)
const googleGmailProvider = new GoogleAuthProvider();
SCOPES.forEach((scope) => googleGmailProvider.addScope(scope));
googleGmailProvider.setCustomParameters({ prompt: 'consent select_account' });

// Strict in-memory cache for Gmail OAuth access token (never localStorage/sessionStorage)
let cachedGmailAccessToken: string | null = null;

export function getCachedGmailAccessToken(): string | null {
  return cachedGmailAccessToken;
}

export function clearCachedGmailAccessToken(): void {
  cachedGmailAccessToken = null;
}

// Avoid repeated getDoc(owners/{uid}) calls within the same session
const initializedOwnerUids = new Set<string>();

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

function isOfflineFirestoreError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error ?? '');
  const code =
    error && typeof error === 'object' && 'code' in error
      ? String((error as { code?: unknown }).code)
      : '';
  return (
    code === 'unavailable' ||
    /the client is offline|failed to get document because the client is offline|network|fetch/i.test(
      message
    )
  );
}

async function testConnection() {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (isOfflineFirestoreError(error)) {
      console.warn('Firestore offline or unreachable in current network environment.');
    }
  }
}
void testConnection();

export function isVerifiedOwner(user: User | null): boolean {
  if (!user) return false;
  return (
    user.emailVerified === true &&
    (user.email ?? '').toLowerCase() === OWNER_EMAIL.toLowerCase()
  );
}

export function encodeApkAuthBridgeCode(
  idToken?: string | null,
  accessToken?: string | null,
  includeAccessToken = false
): string | null {
  if (!idToken && !accessToken) return null;
  try {
    const payload: { idToken?: string; accessToken?: string } = {};
    if (idToken) payload.idToken = idToken;
    if (includeAccessToken && accessToken) payload.accessToken = accessToken;
    if (!payload.idToken && accessToken) payload.accessToken = accessToken;
    const json = JSON.stringify(payload);
    const bytes = new TextEncoder().encode(json);
    let binary = '';
    for (let i = 0; i < bytes.length; i++) {
      binary += String.fromCharCode(bytes[i]);
    }
    const base64url = btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    return `ARIDOP1:${base64url}`;
  } catch {
    return idToken || null;
  }
}

export function extractGoogleBridgeCode(
  cred: UserCredential,
  includeAccessToken = false
): string | null {
  const oauthCred = GoogleAuthProvider.credentialFromResult(cred);
  if (oauthCred?.accessToken) {
    cachedGmailAccessToken = oauthCred.accessToken;
  }
  return encodeApkAuthBridgeCode(
    oauthCred?.idToken,
    oauthCred?.accessToken,
    includeAccessToken
  );
}

export async function signInWithApkBridgeCode(rawInput: string): Promise<UserCredential> {
  let token = rawInput.trim();
  if (!token) {
    throw new Error('Kode login APK kosong.');
  }

  // Extract token if full deep-link URL was pasted
  if (/^com\.apk\.heckking:\/\//i.test(token) || token.includes('token=')) {
    try {
      const normalized = token.replace(/^com\.apk\.heckking:\/\//i, 'https://apk.local/');
      const parsedUrl = new URL(normalized);
      const fromQuery = parsedUrl.searchParams.get('token');
      if (fromQuery) {
        token = fromQuery.trim();
      } else if (parsedUrl.hash.includes('token=')) {
        const hashParams = new URLSearchParams(parsedUrl.hash.replace(/^#/, ''));
        token = (hashParams.get('token') ?? token).trim();
      }
    } catch {
      // Fall back to raw token string
    }
  }

  let idToken: string | null = null;
  let accessToken: string | null = null;

  if (token.startsWith('ARIDOP1:')) {
    try {
      let b64 = token.slice('ARIDOP1:'.length).trim().replace(/ /g, '+').replace(/-/g, '+').replace(/_/g, '/');
      const pad = b64.length % 4;
      if (pad) {
        b64 += '='.repeat(4 - pad);
      }
      const binary = atob(b64);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i);
      }
      const json = new TextDecoder().decode(bytes);
      const parsed = JSON.parse(json) as { idToken?: string; accessToken?: string };
      idToken = parsed.idToken ?? null;
      accessToken = parsed.accessToken ?? null;
    } catch {
      throw new Error('Format kode login APK tidak valid atau terpotong.');
    }
  } else if (token.split('.').length === 3) {
    idToken = token;
  } else {
    accessToken = token;
  }

  if (!idToken && !accessToken) {
    throw new Error('Token Google tidak ditemukan di dalam kode login.');
  }

  if (accessToken) {
    cachedGmailAccessToken = accessToken;
  }

  if (idToken) {
    try {
      return await signInWithCredential(auth, GoogleAuthProvider.credential(idToken, null));
    } catch (err) {
      if (accessToken) {
        return signInWithCredential(auth, GoogleAuthProvider.credential(null, accessToken));
      }
      throw err;
    }
  }

  return signInWithCredential(auth, GoogleAuthProvider.credential(null, accessToken));
}

export function getApkAuthBridgeUrl(mode: 'login' | 'gmail' = 'login'): string {
  const param = mode === 'gmail' ? 'gmail' : '1';
  return `${getHostedWebAppUrl()}/?apk_auth=${param}`;
}

export function openApkAuthBridgeInBrowser(mode: 'login' | 'gmail' = 'login'): void {
  const bridgeUrl = getApkAuthBridgeUrl(mode);
  const bridge = (
    window as unknown as {
      AndroidBridge?: {
        openInAppAuthTab?: (url: string) => void;
        openExternalBrowser?: (url: string) => void;
      };
    }
  ).AndroidBridge;

  if (bridge?.openInAppAuthTab) {
    try {
      bridge.openInAppAuthTab(bridgeUrl);
      return;
    } catch {
      // Fallback below
    }
  }

  if (bridge?.openExternalBrowser) {
    try {
      bridge.openExternalBrowser(bridgeUrl);
      return;
    } catch {
      // Fallback below
    }
  }

  const a = document.createElement('a');
  a.href = bridgeUrl;
  a.target = '_blank';
  a.rel = 'noopener noreferrer';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

export async function consumeGoogleRedirectResult(): Promise<UserCredential | null> {
  if (isApkRuntime()) return null;
  try {
    const result = await getRedirectResult(auth);
    if (result) {
      const oauthCred = GoogleAuthProvider.credentialFromResult(result);
      if (oauthCred?.accessToken) {
        cachedGmailAccessToken = oauthCred.accessToken;
      }
    }
    return result;
  } catch {
    return null;
  }
}

async function signInWithGoogleProvider(provider: GoogleAuthProvider): Promise<UserCredential> {
  if (isApkRuntime()) {
    const err = new Error(
      'Login Google di APK menggunakan Browser Chrome Web Aridop agar aman dari error redirect.'
    ) as Error & { code: string };
    err.code = 'auth/apk-bridge-required';
    throw err;
  }
  try {
    const result = await signInWithPopup(auth, provider);
    const oauthCred = GoogleAuthProvider.credentialFromResult(result);
    if (oauthCred?.accessToken) {
      cachedGmailAccessToken = oauthCred.accessToken;
    }
    return result;
  } catch (err) {
    const code =
      err && typeof err === 'object' && 'code' in err
        ? String((err as { code?: unknown }).code)
        : '';
    const isTopWindow = typeof window !== 'undefined' && window.self === window.top;
    const shouldRedirect =
      isTopWindow &&
      (code === 'auth/popup-blocked' ||
        code === 'auth/operation-not-supported-in-this-environment' ||
        code === 'auth/cancelled-popup-request');
    if (shouldRedirect) {
      await signInWithRedirect(auth, provider);
      const pendingErr = new Error('Mengalihkan ke login Google...') as Error & { code: string };
      pendingErr.code = 'auth/redirect-pending';
      throw pendingErr;
    }
    throw err;
  }
}

export async function signInWithGoogle(): Promise<UserCredential> {
  return signInWithGoogleProvider(googleLoginProvider);
}

export async function connectGmailWithGoogle(): Promise<UserCredential> {
  return signInWithGoogleProvider(googleGmailProvider);
}

export async function signInWithEmailPassword(email: string, password: string) {
  return signInWithEmailAndPassword(auth, email.trim(), password);
}

export async function sendOwnerVerificationEmail(user: User) {
  return sendEmailVerification(user);
}

export function getAuthErrorMessage(error: unknown): string {
  const code =
    error && typeof error === 'object' && 'code' in error
      ? String((error as { code?: unknown }).code)
      : '';
  const rawMessage = error instanceof Error ? error.message : String(error ?? '');

  switch (code) {
    case 'auth/redirect-pending':
      return 'Mengalihkan ke halaman login Google...';
    case 'auth/apk-bridge-required':
      return 'Di dalam APK Android, gunakan "Masuk Google via Browser (APK)" agar login Google berjalan mulus untuk semua akun.';
    case 'auth/unauthorized-domain':
    case 'auth/operation-not-supported-in-this-environment':
      return 'Domain WebView APK tidak diizinkan untuk popup Google. Gunakan tombol "Masuk Google via Browser (APK)" atau login Email & Sandi.';
    case 'auth/operation-not-allowed':
      return 'Login Email & Sandi belum diaktifkan di Firebase Console (Authentication → Sign-in method → Email/Password).';
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Email, sandi, atau kode login APK tidak valid / sudah kedaluwarsa.';
    case 'auth/invalid-email':
      return 'Format alamat email tidak valid.';
    case 'auth/too-many-requests':
      return 'Terlalu banyak percobaan login. Silakan tunggu beberapa saat lalu coba lagi.';
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return 'Jendela login Google ditutup sebelum selesai.';
    case 'auth/popup-blocked':
      return 'Popup login Google diblokir browser. Izinkan popup atau gunakan kode login APK.';
    case 'auth/web-storage-unsupported':
      return 'Penyimpanan sesi browser/WebView diblokir. Aktifkan cookie/DOM storage di pengaturan.';
    case 'auth/network-request-failed':
      return 'Gagal terhubung ke server autentikasi. Periksa koneksi internet Anda.';
    case 'auth/account-exists-with-different-credential':
      return 'Email ini sudah terdaftar dengan metode masuk berbeda. Gunakan Google atau Email & Sandi yang sesuai.';
    case 'auth/user-disabled':
      return 'Akun ini dinonaktifkan oleh administrator autentikasi.';
    default:
      if (/requested action is invalid/i.test(rawMessage)) {
        return 'Redirect popup Google ditolak di WebView APK. Gunakan tombol "Masuk dengan Google (via Chrome)" atau Email & Sandi.';
      }
      if (/access_denied|org_internal|testing/i.test(rawMessage)) {
        return 'Akses OAuth Google ditolak sementara. Silakan coba login ulang dengan akun Google Anda.';
      }
      return rawMessage && !rawMessage.startsWith('Firebase:')
        ? rawMessage
        : 'Login gagal. Silakan periksa akun atau koneksi internet lalu coba lagi.';
  }
}

export async function signOutOwner() {
  cachedGmailAccessToken = null;
  initializedOwnerUids.clear();
  return signOut(auth);
}

export interface SavedCobySnippet {
  id: string;
  ownerId: string;
  skill: CobySkillId;
  title: string;
  prompt: string;
  output: string;
  createdAtText: string;
}

export interface SnippetPageResult {
  items: SavedCobySnippet[];
  lastDoc: QueryDocumentSnapshot | null;
  hasMore: boolean;
}

export async function ensureOwnerMeta(user: User): Promise<void> {
  if (!isVerifiedOwner(user)) return;
  if (initializedOwnerUids.has(user.uid)) return;

  const path = `owners/${user.uid}`;
  const ref = doc(db, 'owners', user.uid);
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        ownerId: user.uid,
        email: OWNER_EMAIL,
        displayName: (user.displayName || "arie'x_x").slice(0, 120),
        snippetCount: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else if (typeof snap.data()?.snippetCount !== 'number') {
      // Backfill snippetCount once for existing owner records using an aggregation query
      const countQuery = query(
        collection(db, 'owners', user.uid, 'cobySnippets'),
        where('ownerId', '==', user.uid)
      );
      const countSnap = await getCountFromServer(countQuery);
      const count = Math.min(10000, Math.max(0, countSnap.data().count));
      await updateDoc(ref, {
        snippetCount: count,
        updatedAt: serverTimestamp(),
      });
    }
    initializedOwnerUids.add(user.uid);
  } catch (error) {
    if (isOfflineFirestoreError(error)) {
      console.warn('Firestore offline/unreachable saat sinkronisasi owner meta:', path);
      return;
    }
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function listCobySnippetsPage(
  user: User,
  options?: {
    skillFilter?: 'all' | CobySkillId;
    cursor?: QueryDocumentSnapshot | null;
    pageSize?: number;
  }
): Promise<SnippetPageResult> {
  if (!isVerifiedOwner(user)) {
    return { items: [], lastDoc: null, hasMore: false };
  }

  const pageSize = Math.min(25, Math.max(1, options?.pageSize ?? SNIPPET_PAGE_SIZE));
  const path = `owners/${user.uid}/cobySnippets`;

  try {
    const constraints: QueryConstraint[] = [where('ownerId', '==', user.uid)];

    if (options?.skillFilter && options.skillFilter !== 'all') {
      constraints.push(where('skill', '==', options.skillFilter));
    }

    // Deterministic ordering with documentId() tie-breaker for cursor pagination
    constraints.push(orderBy('createdAt', 'desc'));
    constraints.push(orderBy(documentId(), 'desc'));

    if (options?.cursor) {
      constraints.push(startAfter(options.cursor));
    }

    // Fetch one extra item only to accurately detect whether another page exists
    constraints.push(limit(pageSize + 1));

    const q = query(collection(db, 'owners', user.uid, 'cobySnippets'), ...constraints);
    const snap = await getDocs(q);
    const hasMore = snap.docs.length > pageSize;
    const docs = hasMore ? snap.docs.slice(0, pageSize) : snap.docs;

    const items: SavedCobySnippet[] = docs.map((docSnap) => {
      const data = docSnap.data();
      const ts = data.createdAt instanceof Timestamp ? data.createdAt.toDate() : null;
      return {
        id: docSnap.id,
        ownerId: String(data.ownerId ?? user.uid),
        skill: (data.skill as CobySkillId) || 'general',
        title: String(data.title ?? ''),
        prompt: String(data.prompt ?? ''),
        output: String(data.output ?? ''),
        createdAtText: ts
          ? ts.toLocaleDateString('id-ID', {
              day: '2-digit',
              month: 'short',
              year: 'numeric',
            })
          : 'Baru saja',
      };
    });

    return {
      items,
      lastDoc: docs.length > 0 ? docs[docs.length - 1] : null,
      hasMore,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveCobySnippet(
  user: User,
  payload: {
    skill: CobySkillId;
    title: string;
    prompt: string;
    output: string;
  }
): Promise<SavedCobySnippet> {
  if (!isVerifiedOwner(user)) {
    throw new Error('Hanya akun pemilik yang dapat menyimpan snippet.');
  }
  await ensureOwnerMeta(user);

  const snippetId = `snip-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const path = `owners/${user.uid}/cobySnippets/${snippetId}`;
  const title = payload.title.trim().slice(0, 140) || 'Snippet Arie Agen';
  const prompt = payload.prompt.trim().slice(0, 4000) || '-';
  const output = payload.output.trim().slice(0, 20000) || '-';

  try {
    // Atomic write batch: create snippet + increment parent snippetCount together
    const batch = writeBatch(db);
    batch.set(doc(db, 'owners', user.uid, 'cobySnippets', snippetId), {
      ownerId: user.uid,
      skill: payload.skill,
      title,
      prompt,
      output,
      createdAt: serverTimestamp(),
    });
    batch.update(doc(db, 'owners', user.uid), {
      snippetCount: increment(1),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();

    return {
      id: snippetId,
      ownerId: user.uid,
      skill: payload.skill,
      title,
      prompt,
      output,
      createdAtText: new Date().toLocaleDateString('id-ID', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      }),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteCobySnippet(user: User, snippetId: string): Promise<void> {
  if (!isVerifiedOwner(user)) return;
  await ensureOwnerMeta(user);

  const path = `owners/${user.uid}/cobySnippets/${snippetId}`;
  try {
    // Atomic write batch: delete snippet + decrement parent snippetCount together
    const batch = writeBatch(db);
    batch.delete(doc(db, 'owners', user.uid, 'cobySnippets', snippetId));
    batch.update(doc(db, 'owners', user.uid), {
      snippetCount: increment(-1),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export interface UserEntitlementState {
  credits: number;
  fullAccessExpiresAtMs: number;
  fullAccessActive: boolean;
  fullAccessOrderRef: string;
}

const DEFAULT_ENTITLEMENT_STATE: UserEntitlementState = {
  credits: FREE_TRIAL_INITIAL_CREDITS,
  fullAccessExpiresAtMs: 0,
  fullAccessActive: false,
  fullAccessOrderRef: 'NONE',
};

export async function ensureUserAccount(user: User): Promise<UserEntitlementState> {
  if (!user.emailVerified || !user.email) {
    return DEFAULT_ENTITLEMENT_STATE;
  }

  const path = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);
  let snap;
  try {
    snap = await getDoc(ref);
  } catch (error) {
    if (isOfflineFirestoreError(error)) {
      console.warn('Firestore offline/unreachable saat memuat akun:', path);
      return DEFAULT_ENTITLEMENT_STATE;
    }
    handleFirestoreError(error, OperationType.GET, path);
  }

  if (!snap.exists()) {
    try {
      await setDoc(ref, {
        uid: user.uid,
        email: user.email.slice(0, 200),
        displayName: (user.displayName || user.email.split('@')[0] || 'Pengguna').slice(0, 120),
        role: 'member',
        credits: FREE_TRIAL_INITIAL_CREDITS,
        fullAccessExpiresAtMs: 0,
        fullAccessOrderRef: 'NONE',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return DEFAULT_ENTITLEMENT_STATE;
    } catch (error) {
      if (isOfflineFirestoreError(error)) {
        console.warn('Firestore offline/unreachable saat membuat akun:', path);
        return DEFAULT_ENTITLEMENT_STATE;
      }
      handleFirestoreError(error, OperationType.CREATE, path);
    }
  }

  const data = snap.data();
  const hasAllBillingFields =
    typeof data.credits === 'number' &&
    typeof data.fullAccessExpiresAtMs === 'number' &&
    typeof data.fullAccessOrderRef === 'string';

  if (!hasAllBillingFields) {
    const nextCredits =
      typeof data.credits === 'number' &&
      Number.isInteger(data.credits) &&
      data.credits >= 0 &&
      data.credits <= FREE_TRIAL_INITIAL_CREDITS
        ? data.credits
        : FREE_TRIAL_INITIAL_CREDITS;
    try {
      await updateDoc(ref, {
        credits: nextCredits,
        fullAccessExpiresAtMs: 0,
        fullAccessOrderRef: 'NONE',
        updatedAt: serverTimestamp(),
      });
      return {
        credits: nextCredits,
        fullAccessExpiresAtMs: 0,
        fullAccessActive: false,
        fullAccessOrderRef: 'NONE',
      };
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  }

  const credits = Math.max(0, Math.min(FREE_TRIAL_INITIAL_CREDITS, Math.floor(data.credits)));
  const fullAccessExpiresAtMs = Math.max(0, Math.floor(data.fullAccessExpiresAtMs));
  const fullAccessOrderRef = String(data.fullAccessOrderRef || 'NONE');
  return {
    credits,
    fullAccessExpiresAtMs,
    fullAccessActive: fullAccessExpiresAtMs > Date.now(),
    fullAccessOrderRef,
  };
}

export async function deductFreeTrialCredits(
  user: User,
  amount = FREE_TRIAL_COST_PER_QUESTION
): Promise<number> {
  if (!user.emailVerified) {
    throw new Error('Verifikasi email akun terlebih dahulu.');
  }
  const entitlement = await ensureUserAccount(user);
  if (entitlement.credits < amount) {
    throw new Error(
      `Token gratis Anda tidak mencukupi (sisa ${entitlement.credits} token, butuh ${amount} token per pertanyaan Python).`
    );
  }
  const nextCredits = Math.max(0, entitlement.credits - amount);
  const path = `users/${user.uid}`;
  try {
    await updateDoc(doc(db, 'users', user.uid), {
      credits: nextCredits,
      updatedAt: serverTimestamp(),
    });
    return nextCredits;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function activateFullAccessSubscription(
  user: User
): Promise<UserEntitlementState> {
  if (!user.emailVerified) {
    throw new Error('Verifikasi email akun terlebih dahulu sebelum mengaktifkan Full Akses.');
  }
  const current = await ensureUserAccount(user);
  const now = Date.now();
  const baseMs = Math.max(now, current.fullAccessExpiresAtMs);
  const expiresAtMs = baseMs + FULL_ACCESS_DURATION_DAYS * 24 * 60 * 60 * 1000;
  const orderRef = `SUB500K-${now.toString(36).toUpperCase()}`;
  const path = `users/${user.uid}`;
  try {
    await updateDoc(doc(db, 'users', user.uid), {
      fullAccessExpiresAtMs: expiresAtMs,
      fullAccessOrderRef: orderRef,
      updatedAt: serverTimestamp(),
    });
    return {
      credits: current.credits,
      fullAccessExpiresAtMs: expiresAtMs,
      fullAccessActive: true,
      fullAccessOrderRef: orderRef,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function listUnlockedSkills(user: User): Promise<PurchasableItemId[]> {
  if (!user.emailVerified) return [];
  const path = `users/${user.uid}/unlockedSkills`;
  try {
    const q = query(
      collection(db, 'users', user.uid, 'unlockedSkills'),
      where('userId', '==', user.uid),
      limit(30)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => String(d.data().skill) as PurchasableItemId);
  } catch (error) {
    if (isOfflineFirestoreError(error)) {
      console.warn('Firestore offline/unreachable saat memuat skill terbuka:', path);
      return [];
    }
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function unlockSkillForUser(
  user: User,
  skill: PurchasableItemId,
  priceLabel = 'Berbayar'
): Promise<void> {
  if (!user.emailVerified) {
    throw new Error('Verifikasi email akun terlebih dahulu sebelum membeli atau mengaktifkan item.');
  }
  await ensureUserAccount(user);
  const path = `users/${user.uid}/unlockedSkills/${skill}`;
  const orderRef = `ORD-${Date.now().toString(36).toUpperCase()}`;
  try {
    await setDoc(doc(db, 'users', user.uid, 'unlockedSkills', skill), {
      userId: user.uid,
      skill,
      orderRef,
      priceLabel: priceLabel.slice(0, 40) || 'Berbayar',
      unlockedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}
