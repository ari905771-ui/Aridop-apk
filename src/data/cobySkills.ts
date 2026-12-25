export type CobySkillId =
  | 'general'
  | 'secdef'
  | 'python'
  | 'java'
  | 'javascript'
  | 'sql'
  | 'go'
  | 'php'
  | 'cpp'
  | 'web'
  | 'mobile'
  | 'kotlin'
  | 'android'
  | 'ios'
  | 'gamedev'
  | 'debug'
  | 'review'
  | 'kimi'
  | 'stokfris'
  | 'copilot'
  | 'releases'
  | 'plugins'
  | 'freetime';

export type SkillTier = 'starter' | 'standard' | 'premium' | 'ultimate';

export type PurchasableFeatureId =
  | 'files'
  | 'gmail'
  | 'popgame'
  | 'arievideo'
  | 'releases'
  | 'plugins';
export type PurchasableItemId = CobySkillId | PurchasableFeatureId;

export const FEATURE_PRICES: Record<PurchasableFeatureId, string> = {
  files: 'Rp 100.000',
  gmail: 'Rp 125.000',
  popgame: 'Rp 175.000',
  arievideo: 'Rp 200.000',
  releases: 'Rp 150.000',
  plugins: 'Rp 150.000',
};

export const FREE_TRIAL_INITIAL_CREDITS = 200;
export const FREE_TRIAL_COST_PER_QUESTION = 90;
export const FREE_TIME_DURATION_MINUTES = 15;
export const FREE_TIME_DURATION_MS = FREE_TIME_DURATION_MINUTES * 60 * 1000;
export const FREE_TIME_MAX_ACTIVATIONS_PER_DAY = 1;
export const FULL_ACCESS_MONTHLY_PRICE = 'Rp 500.000 / bulan';
export const GOD_ULTIMATE_MONTHLY_PRICE = 'Rp 750.000 / bulan';
export const FULL_ACCESS_DURATION_DAYS = 30;

export function formatFreeTimeCountdown(remainingMs: number): string {
  const totalSec = Math.max(0, Math.ceil(remainingMs / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function isAppFeatureItemId(itemId: PurchasableItemId): itemId is PurchasableFeatureId {
  return (
    itemId === 'files' ||
    itemId === 'gmail' ||
    itemId === 'popgame' ||
    itemId === 'arievideo' ||
    itemId === 'releases' ||
    itemId === 'plugins'
  );
}

export interface CobySkill {
  id: CobySkillId;
  label: string;
  alias: string;
  description: string;
  samplePrompt: string;
  freeTrialOnly?: boolean;
  price?: string;
  tier?: SkillTier;
}

export const COBY_SKILLS: CobySkill[] = [
  {
    id: 'python',
    label: 'Python',
    alias: 'py',
    description:
      'Skrip Python, otomasi, analisis CSV/data & backend FastAPI/Django. Tersedia uji coba gratis 200 token (90 kredit/pertanyaan).',
    samplePrompt: 'Buatkan fungsi Python untuk membaca file CSV dan menghitung rata-rata kolom nilai.',
    freeTrialOnly: true,
    price: 'Rp 75.000',
  },
  {
    id: 'general',
    label: 'Umum',
    alias: 'arie',
    description: 'Bantuan umum, penulisan, dan pengelolaan workspace Web Aridop.',
    samplePrompt: 'Berikan 3 ide proyek portofolio untuk pengembang web.',
    price: 'Rp 50.000',
  },
  {
    id: 'secdef',
    label: 'Hecking & Keamanan',
    alias: 'heck',
    description:
      'Audit keamanan defensif, OWASP Top 10, hardening APK/Web, CTF & lab etis.',
    samplePrompt:
      'Jelaskan checklist OWASP untuk mengamankan API Express dan APK Android dari kebocoran token.',
    price: 'Rp 100.000',
  },
  {
    id: 'java',
    label: 'Java',
    alias: 'java',
    description: 'OOP Java, Spring Boot, Collections, multithreading, dan arsitektur bersih.',
    samplePrompt: 'Buatkan contoh class Java dengan Stream API untuk memfilter dan mengurutkan daftar objek.',
    price: 'Rp 75.000',
  },
  {
    id: 'javascript',
    label: 'JS / TS',
    alias: 'js',
    description: 'JavaScript modern, TypeScript, React, Node.js, dan Express.',
    samplePrompt: 'Buatkan contoh async/await TypeScript dengan penanganan error yang rapi.',
    price: 'Rp 75.000',
  },
  {
    id: 'sql',
    label: 'SQL',
    alias: 'sql',
    description: 'Perancangan skema tabel, JOIN, agregasi, indeks, dan optimasi query.',
    samplePrompt: 'Buatkan query SQL untuk menampilkan 5 produk terlaris beserta total pendapatannya.',
    price: 'Rp 75.000',
  },
  {
    id: 'go',
    label: 'Go',
    alias: 'go',
    description: 'REST API Go, goroutine, channel, struct, dan pengujian unit.',
    samplePrompt: 'Buatkan handler HTTP Go sederhana yang mengembalikan respons JSON terstruktur.',
    price: 'Rp 75.000',
  },
  {
    id: 'php',
    label: 'PHP',
    alias: 'php',
    description: 'PHP modern, Laravel, validasi input, dan PDO prepared statements.',
    samplePrompt: 'Buatkan contoh query PDO PHP yang aman menggunakan prepared statement.',
    price: 'Rp 75.000',
  },
  {
    id: 'cpp',
    label: 'C / C++',
    alias: 'cpp',
    description: 'Algoritma, struktur data, manajemen memori, dan STL C++.',
    samplePrompt: 'Buatkan implementasi binary search rapi menggunakan vector di C++.',
    price: 'Rp 75.000',
  },
  {
    id: 'web',
    label: 'HTML / CSS',
    alias: 'web',
    description: 'Layout responsif, Tailwind CSS, aksesibilitas, dan semantik HTML.',
    samplePrompt: 'Buatkan layout grid responsif 3 kolom dengan HTML dan Tailwind CSS.',
    price: 'Rp 100.000',
  },
  {
    id: 'mobile',
    label: 'Mobile',
    alias: 'mobile',
    description: 'Dasar pengembangan aplikasi mobile: arsitektur, navigasi, UI responsif, API, dan rilis.',
    samplePrompt: 'Jelaskan roadmap belajar pengembangan aplikasi mobile dari nol hingga rilis pertama.',
    price: 'Rp 100.000',
  },
  {
    id: 'kotlin',
    label: 'Kotlin',
    alias: 'kt',
    description: 'Kotlin modern, null safety, data class, coroutines, dan fondasi pemrograman Android.',
    samplePrompt: 'Buatkan contoh Kotlin menggunakan data class, filter, dan null safety yang rapi.',
    price: 'Rp 100.000',
  },
  {
    id: 'android',
    label: 'Android',
    alias: 'android',
    description: 'Pengembangan aplikasi Android dengan Jetpack Compose, ViewModel, dan REST API.',
    samplePrompt: 'Buatkan contoh layar daftar item sederhana dengan Jetpack Compose di Android.',
    price: 'Rp 150.000',
    tier: 'premium',
  },
  {
    id: 'ios',
    label: 'iOS / Swift',
    alias: 'swift',
    description: 'Dasar Swift modern, SwiftUI, pengelolaan state, dan struktur aplikasi iOS.',
    samplePrompt: 'Buatkan contoh tampilan daftar catatan sederhana menggunakan SwiftUI.',
    price: 'Rp 150.000',
    tier: 'premium',
  },
  {
    id: 'gamedev',
    label: 'Game & 3D',
    alias: 'game',
    description: 'Desain game 2D/3D, mekanika karakter & musuh, fisika, shader, Three.js, Godot, dan Unity.',
    samplePrompt: 'Rancang logika patroli musuh dan sistem skor untuk game arena 3D di Three.js.',
    price: 'Rp 250.000',
    tier: 'premium',
  },
  {
    id: 'debug',
    label: 'Debug',
    alias: 'debug',
    description: 'Analisis pesan error, pelacakan bug, dan solusi perbaikan langkah demi langkah.',
    samplePrompt: 'Bantu analisis penyebab TypeError: Cannot read properties of undefined.',
    price: 'Rp 50.000',
    tier: 'starter',
  },
  {
    id: 'review',
    label: 'Review',
    alias: 'review',
    description: 'Tinjauan kualitas kode, keterbacaan, performa, dan keamanan defensif.',
    samplePrompt: 'Tinjau potongan fungsi autentikasi agar lebih aman dan mudah dirawat.',
    price: 'Rp 50.000',
    tier: 'starter',
  },
  {
    id: 'kimi',
    label: "Add'on gta",
    alias: 'gta',
    description:
      "Skill Add'on gta untuk skrip Python Blender GTA SA Add-on, handling, hierarki DFF/TXD, dan otomasi Pro.",
    samplePrompt:
      'Buatkan skrip Python Blender untuk export add-on kendaraan GTA SA dengan struktur DFF & hirarki node yang bersih.',
    price: 'Rp 150.000',
    tier: 'premium',
  },
  {
    id: 'stokfris',
    label: 'Stokfris Game AI',
    alias: 'sf',
    description:
      'GOD / ULTIMATE AI Engine: arsitektur coding game & bot game cerdas (Minimax/Alpha-Beta, MCTS, A* pathfinding, Behavior Tree, Utility AI, taktik NPC adaptif) di Python, TS, C++, Godot & Unity.',
    samplePrompt:
      'Rancang bot game taktis ala Stockfish dengan Alpha-Beta pruning + evaluasi posisi di Python/TypeScript untuk game strategi 2D.',
    price: 'Rp 450.000',
    tier: 'ultimate',
  },
  {
    id: 'copilot',
    label: 'GitHub Copilot',
    alias: 'copilot',
    description:
      'GitHub Copilot Chat & Responsible AI assistant: coding assistance, PR summaries, commit messages, agentic mode, and context-aware multi-platform guidance.',
    samplePrompt:
      'Jelaskan cara kerja GitHub Copilot Chat dalam IDE dan buatkan contoh prompt context-aware untuk refaktorisasi kode.',
    price: 'Rp 150.000',
    tier: 'premium',
  },
  {
    id: 'releases',
    label: 'Pusat Rilis Otomatis',
    alias: 'releases',
    description:
      'Automated releases & changelog generator: mengelola versi rilis APK native dan source ZIP secara otomatis dengan AI.',
    samplePrompt:
      'Buatkan rilis otomatis versi baru dengan changelog fitur AI Stokfris dan ringkasan pembaruan.',
    price: 'Rp 150.000',
    tier: 'premium',
  },
  {
    id: 'plugins',
    label: 'Plugin & GitHub Auto-Update',
    alias: 'plugin',
    description:
      'Drag & drop / copy-paste plugin & skill kustom, validasi JSON/YAML/Markdown aman, serta generator workflow GitHub Actions auto-update game, add-on & APK.',
    samplePrompt:
      'Buatkan workflow GitHub Actions dan update-manifest.json untuk auto-update game 2D/3D setiap kali push tag versi baru.',
    price: 'Rp 150.000',
    tier: 'premium',
  },
  {
    id: 'freetime',
    label: 'Free Time Semua Fitur',
    alias: 'free',
    description:
      `Skill uji coba gratis ${FREE_TIME_DURATION_MINUTES} menit per hari untuk mencoba seluruh fitur Web Aridop (Studio 3D, Berkas, Gmail, Pop Game, Arie Video, Rilis, dan Plugin & GitHub) sebelum membeli sesuai skill.`,
    samplePrompt:
      'Rekomendasikan paket skill yang paling pas untuk saya coba selama Free Time berdasarkan kebutuhan pembuatan game dan aplikasi.',
    freeTrialOnly: true,
    price: 'Gratis · 15 mnt',
    tier: 'starter',
  },
];

// Free mode allows Python (credit trial) and Free Time (time-limited preview guide).
export const FREE_USER_SKILLS = new Set<CobySkillId>(['python', 'freetime']);

export function isSkillUnlockedForUser(
  skillId: CobySkillId,
  isAdmin: boolean,
  purchasedItems: readonly PurchasableItemId[],
  hasFullAccess = false,
  hasFreeTime = false
): boolean {
  if (isAdmin || hasFullAccess || hasFreeTime) return true;
  if (FREE_USER_SKILLS.has(skillId)) return true;
  return purchasedItems.includes(skillId);
}

export function hasUnlimitedSkillAccess(
  skillId: CobySkillId,
  isAdmin: boolean,
  purchasedItems: readonly PurchasableItemId[],
  hasFullAccess = false
): boolean {
  if (isAdmin || hasFullAccess) return true;
  return purchasedItems.includes(skillId);
}

export function canAccessAppFeature(
  feature: 'studio' | 'files' | 'gmail' | 'popgame' | 'arievideo' | 'releases' | 'plugins',
  isAdmin: boolean,
  purchasedItems: readonly PurchasableItemId[],
  hasFullAccess = false,
  hasFreeTime = false
): boolean {
  if (isAdmin || hasFullAccess || hasFreeTime) return true;
  if (feature === 'studio') return purchasedItems.includes('gamedev');
  if (feature === 'files') return purchasedItems.includes('files');
  if (feature === 'gmail') return purchasedItems.includes('gmail');
  if (feature === 'popgame') return purchasedItems.includes('popgame');
  if (feature === 'arievideo') return purchasedItems.includes('arievideo');
  if (feature === 'releases') return purchasedItems.includes('releases');
  if (feature === 'plugins') return purchasedItems.includes('plugins');
  return false;
}

export function getPurchasableItemLabel(itemId: PurchasableItemId): string {
  if (itemId === 'files') return 'Upload & Berkas (File Vault)';
  if (itemId === 'gmail') return 'Integrasi Gmail Workspace';
  if (itemId === 'popgame') return 'Pop E Arie Game AI (Pop Game)';
  if (itemId === 'arievideo') return 'Arie X.X Anime Video & Dubbing Studio';
  if (itemId === 'releases') return 'Pusat Rilis & Changelog Otomatis';
  if (itemId === 'plugins') return 'Plugin & Skill Drop + GitHub Auto-Update';
  return COBY_SKILL_MAP[itemId]?.label ?? itemId;
}

export const COBY_SKILL_MAP: Record<CobySkillId, CobySkill> = COBY_SKILLS.reduce(
  (acc, item) => {
    acc[item.id] = item;
    return acc;
  },
  {} as Record<CobySkillId, CobySkill>
);

export const COBY_ALIAS_MAP: Record<string, CobySkillId> = {
  umum: 'general',
  general: 'general',
  arie: 'general',
  arieagen: 'general',
  coby: 'general',
  secdef: 'secdef',
  heck: 'secdef',
  hecking: 'secdef',
  hack: 'secdef',
  hacking: 'secdef',
  security: 'secdef',
  cyber: 'secdef',
  pentest: 'secdef',
  owasp: 'secdef',
  ctf: 'secdef',
  py: 'python',
  python: 'python',
  java: 'java',
  js: 'javascript',
  ts: 'javascript',
  javascript: 'javascript',
  typescript: 'javascript',
  node: 'javascript',
  react: 'javascript',
  sql: 'sql',
  db: 'sql',
  go: 'go',
  golang: 'go',
  php: 'php',
  laravel: 'php',
  c: 'cpp',
  cpp: 'cpp',
  'c++': 'cpp',
  web: 'web',
  html: 'web',
  css: 'web',
  tailwind: 'web',
  mobile: 'mobile',
  mob: 'mobile',
  kt: 'kotlin',
  kotlin: 'kotlin',
  android: 'android',
  compose: 'android',
  ios: 'ios',
  swift: 'ios',
  swiftui: 'ios',
  xcode: 'ios',
  game: 'gamedev',
  gamedev: 'gamedev',
  '3d': 'gamedev',
  three: 'gamedev',
  threejs: 'gamedev',
  unity: 'gamedev',
  godot: 'gamedev',
  unreal: 'gamedev',
  copilot: 'copilot',
  github: 'copilot',
  gh: 'copilot',
  chat: 'copilot',
  ai: 'python',
  debug: 'debug',
  fix: 'debug',
  review: 'review',
  kimi: 'kimi',
  moonshot: 'kimi',
  kimi_ai: 'kimi',
  gta: 'kimi',
  gtasa: 'kimi',
  addon: 'kimi',
  stokfris: 'stokfris',
  stockfish: 'stokfris',
  stokfish: 'stokfris',
  sf: 'stokfris',
  botgame: 'stokfris',
  gamebot: 'stokfris',
  god: 'stokfris',
  ultimate: 'stokfris',
  releases: 'releases',
  release: 'releases',
  rilis: 'releases',
  changelog: 'releases',
  plugin: 'plugins',
  plugins: 'plugins',
  drop: 'plugins',
  ghauto: 'plugins',
  autoupdate: 'plugins',
  free: 'freetime',
  freetime: 'freetime',
  trial: 'freetime',
  waktu: 'freetime',
};
