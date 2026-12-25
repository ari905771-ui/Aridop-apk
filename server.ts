import express from 'express';
import { createServer as createViteServer } from 'vite';
import { GoogleGenAI } from '@google/genai';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import dotenv from 'dotenv';
import fs from 'fs';
import path from 'path';

dotenv.config();

const app = express();
app.disable('x-powered-by');

const ALLOWED_ORIGINS = new Set(
  [
    process.env.APP_URL?.trim().replace(/\/+$/, ''),
    'https://ais-pre-j52uckpvcs7vt7pvwyofhd-454532104263.asia-northeast1.run.app',
    'https://ais-dev-j52uckpvcs7vt7pvwyofhd-454532104263.asia-northeast1.run.app',
    'http://localhost:3000',
    'http://127.0.0.1:3000',
    'http://localhost',
    'https://localhost',
    'capacitor://localhost',
    'ionic://localhost',
    'https://appassets.androidplatform.net',
  ].filter((origin): origin is string => Boolean(origin))
);

function isAllowedOrigin(origin: string | undefined, hostHeader: string | undefined): boolean {
  if (!origin) return true;
  if (ALLOWED_ORIGINS.has(origin)) return true;
  if (hostHeader && (origin === `https://${hostHeader}` || origin === `http://${hostHeader}`)) {
    return true;
  }
  return false;
}

const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX_REQUESTS = 25;
const rateBuckets = new Map<string, { count: number; resetAt: number }>();

function checkRateLimit(key: string): boolean {
  const now = Date.now();
  const existing = rateBuckets.get(key);
  if (!existing || now >= existing.resetAt) {
    rateBuckets.set(key, { count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS });
    if (rateBuckets.size > 5000) {
      for (const [k, v] of rateBuckets.entries()) {
        if (now >= v.resetAt) rateBuckets.delete(k);
      }
    }
    return true;
  }
  if (existing.count >= RATE_LIMIT_MAX_REQUESTS) {
    return false;
  }
  existing.count += 1;
  return true;
}

app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');

  const origin = typeof req.headers.origin === 'string' ? req.headers.origin : undefined;
  const host = typeof req.headers.host === 'string' ? req.headers.host : undefined;

  if (origin) {
    if (!isAllowedOrigin(origin, host)) {
      if (req.path.startsWith('/api')) {
        res.status(403).json({ error: 'Origin tidak diizinkan.' });
        return;
      }
    } else {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    }
  }

  if (req.method === 'OPTIONS') {
    res.sendStatus(204);
    return;
  }
  next();
});
app.use(express.json({ limit: '4mb' }));
app.use((err: unknown, req: express.Request, res: express.Response, next: express.NextFunction) => {
  if (!err || typeof err !== 'object') {
    next();
    return;
  }
  const e = err as { status?: number; type?: string; message?: string };
  if (e.type === 'entity.too.large' || e.status === 413) {
    res.status(413).json({ error: 'Ukuran gambar atau permintaan terlalu besar (maks. 4 MB).' });
    return;
  }
  if (err instanceof SyntaxError && (e.status === 400 || 'body' in err)) {
    res.status(400).json({ error: 'Format JSON permintaan tidak valid.' });
    return;
  }
  if (req.path.startsWith('/api')) {
    console.error('API middleware error:', e.message ?? err);
    res.status(500).json({ error: 'Terjadi kesalahan pada server.' });
    return;
  }
  next(err);
});

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'web-aridop', timestamp: Date.now() });
});

const PORT = 3000;
const OWNER_EMAIL = 'ari905771@gmail.com';

// Load projectId for stateless Firebase ID token verification (no IAM required)
let firebaseProjectId = '';
try {
  const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
  if (fs.existsSync(cfgPath)) {
    const rawCfg = JSON.parse(fs.readFileSync(cfgPath, 'utf-8'));
    firebaseProjectId = typeof rawCfg?.projectId === 'string' ? rawCfg.projectId : '';
  }
} catch (err) {
  console.error('Failed to read firebase-applet-config.json:', err);
}

const adminApp = firebaseProjectId
  ? getApps().length
    ? getApp()
    : initializeApp({ projectId: firebaseProjectId })
  : null;

const adminAuth = adminApp ? getAuth(adminApp) : null;

function getAiClient(): GoogleGenAI | null {
  const key = process.env.GEMINI_API_KEY?.trim();
  if (!key) return null;
  return new GoogleGenAI({
    apiKey: key,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

const ai = getAiClient();

const ALLOWED_TYPES = new Set(['bio', 'blog', 'project', 'terminal']);

const SKILL_INSTRUCTIONS: Record<string, string> = {
  general:
    'Fokus sebagai asisten Arie Agen serbaguna untuk workspace Web Aridop: membantu penulisan, pengelolaan konten portofolio, merangkum berkas, pengembangan web/mobile, serta perancangan game 3D (karakter, musuh, level, fisika) di Studio Game 3D.',
  secdef:
    'Aktifkan skill Keamanan Siber & Audit Defensif (Hecking Etis / CTF / OWASP): bantu pengerasan keamanan aplikasi web & Android APK, audit kode defensif, pencegahan SQLi/XSS/IDOR, analisis header keamanan, serta latihan CTF di lab milik sendiri. Tolak tegas permintaan peretasan, eksploitasi, atau serangan ke sistem/akun/situs pihak lain.',
  python:
    'Aktifkan skill Python ahli: tulis kode Python 3 modern yang bersih (PEP 8, type hints), jelaskan singkat cara menjalankan, dan tangani edge case. Sertakan contoh output bila relevan.',
  java:
    'Aktifkan skill Java ahli: tulis kode Java modern (Java 17/21, OOP bersih, Stream API, Spring Boot bila relevan), sertakan struktur class yang jelas dan praktik terbaik.',
  javascript:
    'Aktifkan skill JavaScript / TypeScript ahli: gunakan ES2022+, TypeScript ketat, pola React/Node.js modern, dan penanganan async/error yang rapi.',
  sql:
    'Aktifkan skill SQL ahli: tulis query yang jelas dan aman (parameterized), jelaskan indeks atau performa bila relevan, dan dukung PostgreSQL/MySQL.',
  go:
    'Aktifkan skill Go ahli: tulis kode Go idiomatis dengan error handling eksplisit, struct rapi, dan contoh penggunaan yang ringkas.',
  php:
    'Aktifkan skill PHP ahli: gunakan PHP 8 modern, PDO prepared statements, validasi input ketat, atau pola Laravel yang bersih.',
  cpp:
    'Aktifkan skill C / C++ ahli: gunakan C++17/20 modern, STL aman, hindari kebocoran memori, dan jelaskan kompleksitas algoritma secara singkat.',
  web:
    'Aktifkan skill HTML / CSS ahli: buat markup semantik, aksesibel, dan responsif dengan Tailwind CSS modern.',
  mobile:
    'Aktifkan skill Dasar Pengembangan Aplikasi Mobile: jelaskan konsep arsitektur mobile, UX layar kecil, konsumsi API, penyimpanan lokal, dan tahapan rilis aplikasi secara terstruktur.',
  kotlin:
    'Aktifkan skill Kotlin ahli: tulis kode Kotlin modern yang idiomatis (val/var, null safety, data class, extension functions, coroutines) dengan contoh yang mudah dijalankan.',
  android:
    'Aktifkan skill Android Developer: gunakan Kotlin dengan Jetpack Compose, Material 3, ViewModel, StateFlow, dan praktik arsitektur yang bersih.',
  ios:
    'Aktifkan skill iOS Developer & Swift: gunakan Swift modern dan SwiftUI dengan struktur state yang bersih, komponen modular, dan penjelasan ringkas.',
  gamedev:
    'Aktifkan skill Game Development & 3D ahli: bantu perancangan game 2D/3D lengkap (karakter, animasi, AI musuh, fisika, collision, shader, level design, optimasi performa, Three.js/WebGL, Godot GDScript, Unity C#, atau Unreal C++) yang selaras dengan Studio Game 3D di Web Aridop.',
  debug:
    'Aktifkan skill Debugging ahli: temukan akar penyebab masalah dari kode/pesan error, tunjukkan baris yang bermasalah, lalu berikan versi perbaikan yang bersih.',
  review:
    'Aktifkan skill Code Review & Keamanan Defensif ahli: tinjau kualitas kode, keterbacaan, performa, serta berikan saran perbaikan keamanan defensif yang konkret.',
  kimi:
    "Aktifkan skill Add'on gta: ahli skrip Python Blender 3.x/4.x untuk GTA SA (kendaraan, skin, bangunan, handling.cfg, DFF/TXD). Berikan satu skrip Python Add-on lengkap yang ringkas, bersih, siap tempel di Blender (bl_info, panel di VIEW_3D > UI, register/unregister aman tanpa crash) dengan penjelasan sangat singkat.",
  stokfris:
    'Aktifkan skill GOD/ULTIMATE Stokfris Game AI: mesin kecerdasan game tingkat tinggi ala Stockfish untuk pengembangan game & bot NPC/strategi resmi (Minimax/Alpha-Beta pruning, MCTS, A* pathfinding, Finite State Machine, Behavior Tree, Utility AI, evaluasi heuristik, dan tick-loop deterministik). Berikan kode bersih siap pakai dalam bahasa yang diminta (Python, TypeScript, C++, Godot GDScript, atau Unity C#) dengan arsitektur jelas dan performa optimal. Tolak pembuatan cheat/bot ilegal untuk mengeksploitasi game online pihak ketiga.',
  copilot:
    'Aktifkan skill GitHub Copilot Chat & Responsible AI: bantu pengguna memahami cara kerja GitHub Copilot Chat berdasarkan Application Card, prompt context-aware, PR summaries, commit message generation, agentic mode, Copilot Spaces, serta prinsip AI bertanggung jawab Microsoft/GitHub (transparansi, keamanan, keselamatan, keadilan, inklusivitas, dan akuntabilitas). Jawab dalam Bahasa Indonesia yang profesional dan terstruktur.',
  releases:
    'Aktifkan skill Pusat Rilis & Changelog Otomatis: bantu pengguna menyusun penomoran versi semantik (SemVer), changelog rapi, catatan rilis Markdown, checklist QA sebelum rilis APK/ZIP/game, dan strategi distribusi pembaruan otomatis.',
  plugins:
    'Aktifkan skill Plugin & GitHub Auto-Update: bantu pengguna merancang plugin/skill modular (JSON, Markdown, YAML, Python add-on), workflow GitHub Actions auto-release (softprops/action-gh-release), file update-manifest.json, dan pengecekan versi rilis GitHub yang aman tanpa membocorkan token atau menggunakan eval.',
  freetime:
    'Aktifkan skill Free Time Assistant Web Aridop: pandu pengguna baru mencoba seluruh fitur aplikasi secara efektif selama masa uji coba gratis 15 menit (Studio 3D, Berkas, Gmail, Pop Game, Arie X.X Video, Rilis Otomatis, Plugin & GitHub Auto-Update), dan rekomendasikan pembelian item satuan yang paling sesuai kebutuhan mereka.',
};

interface VerifiedUserInfo {
  uid: string;
  email: string;
  isOwner: boolean;
}

async function verifySignedInUser(
  req: express.Request,
  res: express.Response
): Promise<VerifiedUserInfo | null> {
  if (!adminAuth) {
    res.status(500).json({ error: 'Konfigurasi autentikasi server belum siap.' });
    return null;
  }

  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({
      error: 'Silakan masuk dengan akun Google terlebih dahulu untuk memakai Arie Agen.',
    });
    return null;
  }

  const idToken = header.slice('Bearer '.length).trim();
  if (!idToken) {
    res.status(401).json({ error: 'Token autentikasi kosong.' });
    return null;
  }

  try {
    const decoded = await adminAuth.verifyIdToken(idToken);
    const email = (decoded.email ?? '').toLowerCase();
    if (decoded.email_verified !== true) {
      res.status(403).json({
        error: 'Email akun Anda belum terverifikasi. Verifikasi email terlebih dahulu.',
      });
      return null;
    }
    return {
      uid: decoded.uid,
      email,
      isOwner: email === OWNER_EMAIL.toLowerCase(),
    };
  } catch (err) {
    const code =
      err && typeof err === 'object' && 'code' in err
        ? String((err as { code?: unknown }).code)
        : '';
    if (code === 'auth/internal-error' || /ECONN|ENOTFOUND|ETIMEDOUT|fetch/i.test(String(err))) {
      console.error('Firebase Admin verifyIdToken network/internal error:', code || err);
      res.status(503).json({
        error: 'Layanan verifikasi akun sedang tidak dapat dijangkau. Coba lagi sebentar.',
      });
      return null;
    }
    res.status(401).json({
      error: 'Sesi masuk tidak valid atau kedaluwarsa. Silakan masuk ulang.',
    });
    return null;
  }
}

const MODEL_ATTEMPTS = [
  { model: 'gemini-3.5-flash-lite', maxTimeoutMs: 22_000, maxOutputTokens: 4096 },
  { model: 'gemini-3.5-flash-lite', maxTimeoutMs: 14_000, maxOutputTokens: 2048 },
] as const;

const TOTAL_AI_BUDGET_MS = 34_000;

interface CopilotTurn {
  role: 'user' | 'assistant';
  text: string;
}

function getErrorStatus(error: unknown): number | undefined {
  if (!error || typeof error !== 'object') return undefined;
  const err = error as { status?: number; code?: number; statusCode?: number };
  return err.status ?? err.statusCode ?? (typeof err.code === 'number' ? err.code : undefined);
}

function isRateLimitError(error: unknown): boolean {
  const status = getErrorStatus(error);
  if (status === 429) return true;
  const msg = error instanceof Error ? error.message : String(error ?? '');
  return /429|rate limit|resource_exhausted|quota/i.test(msg);
}

function buildConversationInput(prompt: string, history: CopilotTurn[]): string {
  if (history.length === 0) return prompt;
  const transcript = history
    .map((turn) => `${turn.role === 'user' ? 'Pengguna' : 'Copilot'}:\n${turn.text}`)
    .join('\n\n---\n\n');
  return `Riwayat percakapan sebelumnya:\n${transcript}\n\n---\n\nPermintaan terbaru:\n${prompt}`;
}

function isTimeoutError(error: unknown): boolean {
  const status = getErrorStatus(error);
  if (status === 504 || status === 408) return true;
  const msg = error instanceof Error ? error.message : String(error ?? '');
  return /timeout|timed out|abort|deadline|504/i.test(msg);
}

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      const err = new Error(`Timeout (${ms}ms) pada ${label}`) as Error & { status?: number };
      err.status = 504;
      reject(err);
    }, ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

function shouldFallbackModel(error: unknown): boolean {
  const status = getErrorStatus(error);
  return (
    isRateLimitError(error) ||
    isTimeoutError(error) ||
    status === 404 ||
    status === 500 ||
    status === 503 ||
    status === 504
  );
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function generateWithFallback(
  client: GoogleGenAI,
  input: string,
  systemInstruction: string
): Promise<string> {
  let lastError: unknown;
  const deadline = Date.now() + TOTAL_AI_BUDGET_MS;

  for (let mIdx = 0; mIdx < MODEL_ATTEMPTS.length; mIdx++) {
    const attempt = MODEL_ATTEMPTS[mIdx];
    const remaining = deadline - Date.now();
    if (remaining < 1500) break;

    if (mIdx > 0) {
      await delay(250);
    }

    const timeoutMs = Math.min(deadline - Date.now(), attempt.maxTimeoutMs);
    if (timeoutMs < 1500) break;

    try {
      const interaction = await withTimeout(
        client.interactions.create(
          {
            model: attempt.model,
            input,
            system_instruction: systemInstruction,
            store: false,
            generation_config: {
              max_output_tokens: attempt.maxOutputTokens,
            },
          },
          { timeout_ms: timeoutMs }
        ),
        timeoutMs + 500,
        attempt.model
      );
      const out = interaction.output_text?.trim() ?? '';
      if (out) return out;
    } catch (err) {
      lastError = err;
      const status = getErrorStatus(err);
      if (mIdx < MODEL_ATTEMPTS.length - 1 && shouldFallbackModel(err)) {
        console.warn(
          `Gemini retry triggered on ${attempt.model} (attempt ${mIdx + 1}, status ${status ?? 'error'}).`
        );
        continue;
      }
      throw err;
    }
  }

  throw lastError ?? new Error('Model Gemini tidak mengembalikan jawaban.');
}

async function generateMultimodalWithFallback(
  client: GoogleGenAI,
  image: { base64: string; mimeType: string },
  textPrompt: string,
  systemInstruction: string
): Promise<string> {
  let lastError: unknown;
  const deadline = Date.now() + TOTAL_AI_BUDGET_MS;

  for (let mIdx = 0; mIdx < MODEL_ATTEMPTS.length; mIdx++) {
    const attempt = MODEL_ATTEMPTS[mIdx];
    const remaining = deadline - Date.now();
    if (remaining < 1500) break;

    if (mIdx > 0) {
      await delay(250);
    }

    const timeoutMs = Math.min(deadline - Date.now(), attempt.maxTimeoutMs);
    if (timeoutMs < 1500) break;

    try {
      const interaction = await withTimeout(
        client.interactions.create(
          {
            model: attempt.model,
            input: [
              {
                type: 'image',
                mime_type: image.mimeType,
                data: image.base64,
              },
              {
                type: 'text',
                text: textPrompt,
              },
            ],
            system_instruction: systemInstruction,
            store: false,
            generation_config: {
              max_output_tokens: attempt.maxOutputTokens,
            },
          },
          { timeout_ms: timeoutMs }
        ),
        timeoutMs + 500,
        attempt.model
      );
      const out = interaction.output_text?.trim() ?? '';
      if (out) return out;
    } catch (err) {
      lastError = err;
      const status = getErrorStatus(err);
      if (mIdx < MODEL_ATTEMPTS.length - 1 && shouldFallbackModel(err)) {
        console.warn(
          `Gemini multimodal retry triggered on ${attempt.model} (attempt ${mIdx + 1}, status ${status ?? 'error'}).`
        );
        continue;
      }
      throw err;
    }
  }

  throw lastError ?? new Error('Model multimodal Gemini tidak mengembalikan jawaban.');
}

app.post(['/api/ai/generate', '/api/ai/generate/', '/api/coby'], async (req, res) => {
  const verifiedUser = await verifySignedInUser(req, res);
  if (!verifiedUser) return;

  const clientKey = `${verifiedUser.uid}:${req.ip || 'unknown'}`;
  if (!checkRateLimit(clientKey)) {
    return res.status(429).json({
      error: 'Terlalu banyak permintaan dalam 1 menit. Silakan tunggu sebentar.',
    });
  }

  try {
    const rawPrompt = req.body?.prompt;
    const rawType = typeof req.body?.type === 'string' ? req.body.type : 'terminal';
    const rawSkill = typeof req.body?.skill === 'string' ? req.body.skill.toLowerCase() : 'general';
    const rawContext = typeof req.body?.context === 'string' ? req.body.context : '';
    const rawHistory = Array.isArray(req.body?.history) ? req.body.history : [];
    const imageInput = req.body?.image;

    const ALLOWED_IMAGE_MIMES = new Set(['image/png', 'image/jpeg', 'image/jpg', 'image/webp', 'image/gif']);
    const type = ALLOWED_TYPES.has(rawType) ? rawType : 'terminal';
    if (type !== 'terminal' && !verifiedUser.isOwner) {
      return res.status(403).json({
        error: 'Hanya akun admin yang dapat mengubah draf profil atau blog situs.',
      });
    }

    if (typeof rawPrompt !== 'string' || !rawPrompt.trim()) {
      return res.status(400).json({ error: 'Prompt wajib diisi.' });
    }

    const prompt = rawPrompt.trim().slice(0, 32000);
    const context = rawContext.trim().slice(0, 32000);
    const history: CopilotTurn[] = (rawHistory as unknown[])
      .filter(
        (item): item is { role: unknown; text: unknown } =>
          Boolean(item) && typeof item === 'object'
      )
      .slice(-12)
      .map(
        (item): CopilotTurn => ({
          role: item.role === 'assistant' ? 'assistant' : 'user',
          text: typeof item.text === 'string' ? item.text.trim().slice(0, 8000) : '',
        })
      )
      .filter((item: CopilotTurn) => item.text.length > 0);

    const skillGuide = SKILL_INSTRUCTIONS[rawSkill] ?? SKILL_INSTRUCTIONS.general;

    const activeAi = ai ?? getAiClient();
    if (!activeAi) {
      return res.status(500).json({
        error: 'GEMINI_API_KEY belum dikonfigurasi pada server.',
      });
    }

    let systemInstruction = `Anda adalah Arie Agen, asisten AI coding, keamanan defensif, dan workspace Web Aridop (aktif untuk ${verifiedUser.email}). Anda mendukung penuh penulisan kode lengkap, arsitektur aplikasi, build Android (Android 10 hingga 17+ / API 29-37), pengembangan game 3D (Three.js, Unity, Godot), debugging, serta keamanan defensif/CTF etis. Jawab dalam Bahasa Indonesia yang jelas, lengkap, dan langsung siap dipakai. ${skillGuide} Tolak permintaan yang berkaitan dengan peretasan, eksploitasi, atau akses tidak sah ke sistem atau situs web lain.`;

    if (type === 'bio') {
      systemInstruction =
        'Anda adalah Arie Agen, penulis profil profesional. Tulis bio singkat dalam Bahasa Indonesia (maksimal 3 kalimat) yang jernih, natural, dan siap dipakai di halaman portofolio tanpa simbol markdown.';
    } else if (type === 'blog') {
      systemInstruction =
        'Anda adalah Arie Agen, editor dan penulis konten teknologi. Tulis draf artikel blog yang runtut, informatif, dan mudah dibaca dalam Bahasa Indonesia tanpa simbol markdown berlebihan.';
    } else if (type === 'project') {
      systemInstruction =
        'Anda adalah Arie Agen, penulis teknis. Tulis deskripsi proyek singkat dan padat (2-3 kalimat) yang menonjolkan tujuan dan manfaat proyek dalam Bahasa Indonesia.';
    } else if (/^\[ARIE X\.X ANIME VIDEO STUDIO/i.test(prompt)) {
      systemInstruction =
        'Anda adalah Arie X.X, sutradara dan penulis naskah anime profesional di Web Aridop. Buat storyboard visual per scene yang sinematik (angle kamera, aksi karakter, pencahayaan, efek suara) serta skrip dubbing voiceover yang ekspresif dalam Bahasa Indonesia yang rapi dan langsung siap diproduksi.';
    } else if (/^\[Mode:\s*(LITERATE|BOBSHELL|ACTIONS|TOOLS|MCP|IBM)\]/i.test(prompt)) {
      systemInstruction =
        'Anda adalah Pop E Arie Game AI (Pop Game), asisten coding & keamanan defensif di Web Aridop. Jawab padat, jelas, dan cepat dalam Bahasa Indonesia. Sertakan satu blok kode bersih (markdown fenced code block) bila relevan agar siap diunduh sebagai ZIP. Tolak permintaan eksploitasi atau serangan ke sistem pihak lain.';
    }

    const combinedPrompt = context
      ? `Konteks workspace saat ini:\n${context}\n\nPermintaan pengguna:\n${prompt}`
      : prompt;
    const textInput = buildConversationInput(combinedPrompt, history);

    let result = '';
    if (imageInput && typeof imageInput === 'object') {
      const b64 = typeof imageInput.base64 === 'string' ? imageInput.base64.trim() : '';
      const mime = typeof imageInput.mimeType === 'string' ? imageInput.mimeType.trim().toLowerCase() : '';
      if (b64 || mime) {
        if (!ALLOWED_IMAGE_MIMES.has(mime) || b64.length === 0 || b64.length > 3_200_000) {
          return res.status(400).json({ error: 'Format atau ukuran lampiran gambar tidak didukung.' });
        }
        result = await generateMultimodalWithFallback(
          activeAi,
          { base64: b64, mimeType: mime === 'image/jpg' ? 'image/jpeg' : mime },
          textInput,
          systemInstruction
        );
      } else {
        result = await generateWithFallback(activeAi, textInput, systemInstruction);
      }
    } else {
      result = await generateWithFallback(activeAi, textInput, systemInstruction);
    }

    if (!result) {
      return res.status(502).json({ error: 'Tidak ada teks balasan dari Arie Agen.' });
    }

    res.json({ result });
  } catch (error: unknown) {
    if (isTimeoutError(error)) {
      console.warn('Gemini API timeout:', error instanceof Error ? error.message : error);
      return res.status(504).json({
        error:
          'Permintaan ke server AI melewati batas waktu (timeout). Silakan coba kirim ulang atau ringkas pertanyaan Anda.',
      });
    }
    console.error('Gemini API Error:', error);
    if (isRateLimitError(error)) {
      return res.status(429).json({
        error:
          'Batas penggunaan harian API Gemini (Free Tier) telah tercapai. Silakan coba lagi nanti atau pilih API key berbayar di menu Settings > Secrets.',
      });
    }
    const status = getErrorStatus(error);
    const message =
      error instanceof Error ? error.message : 'Gagal memproses permintaan Arie Agen.';
    if (status === 403 || /API_KEY_INVALID|PERMISSION_DENIED/i.test(message)) {
      return res.status(403).json({
        error:
          'API key Gemini tidak valid atau ditolak. Periksa API key Anda di menu Settings > Secrets.',
      });
    }
    res.status(500).json({ error: 'Gagal memproses permintaan Arie Agen di server.' });
  }
});

app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'Endpoint API tidak ditemukan.' });
});

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/')) {
        next();
        return;
      }
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.use((err: unknown, req: express.Request, res: express.Response, _next: express.NextFunction) => {
    console.error('Unhandled server error:', err);
    if (res.headersSent) return;
    if (req.path.startsWith('/api')) {
      res.status(500).json({ error: 'Terjadi kesalahan internal pada server.' });
      return;
    }
    res.status(500).send('Internal Server Error');
  });

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
