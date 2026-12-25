import {
  BackgroundSettings,
  BlogPost,
  CatalogItem,
  Project,
  ThemeAccent,
  UserProfile,
} from '../types';

export const DEFAULT_PROFILE: UserProfile = {
  siteName: 'Web Aridop',
  name: "arie'x_x",
  profession: 'Penulis Konten & Pengembang Web',
  title: 'Junior Content Writer & Web Developer',
  bio: 'Menyusun dokumentasi teknis, modul belajar, dan artikel pengembangan web yang jernih serta mudah dipahami. Berpengalaman menerjemahkan konsep rekayasa perangkat lunak menjadi narasi praktis bagi komunitas developer Indonesia.',
  avatar: '/assets/aistudio/arie_avatar_7ff38d16.jpg',
  email: 'ari905771@gmail.com',
  location: 'Bandung, Indonesia',
  cvFileId: null,
  socials: {
    instagram: 'https://www.instagram.com/rvlsiari?dmpr=MTEyNTY2NGxudDJ3dw==',
    telegram: 'https://t.me/Ari1927Ahoy',
  },
};

export const DEFAULT_PROJECTS: Project[] = [
  {
    id: 'p1',
    title: 'Modul Belajar JavaScript & TypeScript Modern',
    category: 'Penulisan Teknis',
    year: '2026',
    description:
      'Kurikulum terstruktur yang membahas ES6+, sistem tipe statis, dan pola penulisan kode bersih untuk pengembangan perangkat lunak modern.',
    image: '/src/assets/images/project_js_ts_1797733230097.jpg',
    tags: ['JavaScript', 'TypeScript', 'Edukasi'],
    link: '',
  },
  {
    id: 'p2',
    title: 'Panduan Arsitektur Cloud Modern',
    category: 'Artikel Mendalam',
    year: '2026',
    description:
      'Seri tulisan teknis yang menguraikan konsep komputasi awan, container, dan deployment modern menggunakan analogi sehari-hari yang mudah dicerna.',
    image: '/src/assets/images/project_cloud_arch_1797733230663.jpg',
    tags: ['Cloud', 'DevOps', 'Infrastruktur'],
    link: '',
  },
  {
    id: 'p3',
    title: 'Buku Saku UX Writing & Microcopy Produk Digital',
    category: 'Panduan & E-Book',
    year: '2025',
    description:
      'Kumpulan prinsip penulisan antarmuka yang membantu tim produk meningkatkan kejelasan alur onboarding, pesan kesalahan, dan aksesibilitas.',
    image: '/src/assets/images/project_ux_writing_1797733229171.jpg',
    tags: ['UX Writing', 'Copywriting', 'Desain'],
    link: '',
  },
];

export const DEFAULT_BLOGS: BlogPost[] = [
  {
    id: 'b1',
    title: 'Mengapa Struktur Cerita Penting dalam Dokumentasi Teknis',
    date: '18 Des 2026',
    readTime: '4 mnt baca',
    category: 'Penulisan Teknis',
    excerpt:
      'Pendekatan naratif dapat mengubah dokumentasi API yang kaku menjadi panduan belajar yang runtut dan menyenangkan diikuti.',
    content: `Dokumentasi teknis sering terasa kering karena langsung melempar daftar parameter tanpa konteks masalah yang sedang dihadapi pembaca.

Dengan memakai alur sederhana — mulai dari konteks masalah, langkah praktik yang teruji, hingga hasil yang langsung terlihat — pembaca dapat memahami alasan di balik setiap potongan kode.

Di dunia edukasi teknologi, kejelasan selalu lebih berharga daripada istilah yang terdengar rumit. Mulailah dari pertanyaan nyata yang paling sering diajukan oleh pengguna baru.`,
  },
  {
    id: 'b2',
    title: 'Lima Keterampilan Utama Penulis Konten di Era Otomasi',
    date: '10 Des 2026',
    readTime: '5 mnt baca',
    category: 'Karier & Teknologi',
    excerpt:
      'Ketika alat bantu menulis makin cepat, nilai utama seorang penulis terletak pada kurasi, verifikasi fakta, dan empati pembaca.',
    content: `Peran penulis teknis kini bergeser dari sekadar mengetik draf pertama menjadi perancang pengalaman belajar yang akurat dan tepercaya.

1. Verifikasi teknis dan pengujian langsung setiap contoh kode.
2. Kepekaan editorial untuk menjaga konsistensi gaya bahasa.
3. Empati terhadap tingkat pemahaman pembaca.
4. Kemampuan menyusun visual pendukung, diagram, dan ringkasan praktis.
5. Disiplin menyunting kalimat hingga padat tanpa kehilangan makna.`,
  },
  {
    id: 'b3',
    title: 'Membangun Kepercayaan Komunitas Lewat Artikel Konsisten',
    date: '28 Nov 2026',
    readTime: '6 mnt baca',
    category: 'Komunitas',
    excerpt:
      'Tutorial jujur, studi kasus nyata, dan dokumentasi proses kerja mampu menumbuhkan audiens yang aktif berdiskusi.',
    content: `Komunitas teknologi berkembang karena pengetahuan yang dibagikan secara terbuka dan mudah diakses.

Saat kita mendokumentasikan bukan hanya hasil akhir tetapi juga kendala yang ditemui saat membangun sebuah proyek, pembaca merasa ditemani dalam proses belajar. Itulah fondasi kepercayaan jangka panjang.`,
  },
];

export const THEME_MAP: Record<
  ThemeAccent,
  {
    label: string;
    swatch: string;
    button: string;
    text: string;
    ring: string;
    underline: string;
  }
> = {
  cobalt: {
    label: 'Cobalt',
    swatch: 'bg-blue-500',
    button: 'bg-blue-600 hover:bg-blue-500 text-white',
    text: 'text-blue-400',
    ring: 'focus-visible:ring-blue-500',
    underline: 'bg-blue-500',
  },
  emerald: {
    label: 'Emerald',
    swatch: 'bg-emerald-500',
    button: 'bg-emerald-600 hover:bg-emerald-500 text-white',
    text: 'text-emerald-400',
    ring: 'focus-visible:ring-emerald-500',
    underline: 'bg-emerald-500',
  },
  amber: {
    label: 'Amber',
    swatch: 'bg-amber-500',
    button: 'bg-amber-500 hover:bg-amber-400 text-zinc-950',
    text: 'text-amber-400',
    ring: 'focus-visible:ring-amber-500',
    underline: 'bg-amber-500',
  },
  rose: {
    label: 'Rose',
    swatch: 'bg-rose-500',
    button: 'bg-rose-600 hover:bg-rose-500 text-white',
    text: 'text-rose-400',
    ring: 'focus-visible:ring-rose-500',
    underline: 'bg-rose-500',
  },
};

export const DEFAULT_BACKGROUND: BackgroundSettings = {
  mode: 'obsidian',
  earthSpeed: 0.45,
  opacity: 0.85,
  earthPhotoUrl: null,
  customPhotoUrl: null,
  photoRotateGlobe: true,
};

export const STORE_CATALOG: CatalogItem[] = [
  {
    id: 'cat-python',
    title: 'Skill Python Tanpa Batas',
    category: 'Skill Arie Agen #1',
    price: 'Rp 75.000',
    summary:
      'Akses penuh skill Python tanpa potongan kredit per pertanyaan (bebas batas 200 token uji coba).',
    highlights: [
      'Akses Python AI tanpa batas kredit harian',
      'Skrip otomasi, olah CSV/data & backend FastAPI/Django',
      'Bisa ekspor hasil kode langsung ke file .py',
    ],
    skillId: 'python',
  },
  {
    id: 'cat-studio3d',
    title: 'Paket Studio Game 3D & Aset Blueprint',
    category: 'Game Development',
    price: 'Rp 250.000',
    summary:
      'Buka Studio Game 3D lengkap dengan skill Game & 3D, preset arena, serta impor model FBX, XPS & GLB.',
    highlights: [
      'Editor level & arena 3D interaktif langsung di browser',
      'Termasuk skill Arie Agen Game & 3D untuk logika & shader',
      'Dukungan impor model FBX, XPS (.mesh.ascii/.xps) & GLB',
    ],
    skillId: 'gamedev',
  },
  {
    id: 'cat-files',
    title: 'Paket Upload & File Vault',
    category: 'Manajemen Berkas',
    price: 'Rp 100.000',
    summary:
      'Simpan dan kelola dokumen, PDF, gambar, serta pasang CV utama langsung di halaman portofolio.',
    highlights: [
      'Unggah & pratinjau dokumen PDF, gambar, dan teks',
      'Pasang CV utama agar siap diunduh pengunjung',
      'Jadikan berkas karya langsung menjadi kartu portofolio',
    ],
    skillId: 'files',
  },
  {
    id: 'cat-gmail',
    title: 'Paket Integrasi Gmail Workspace',
    category: 'Produktivitas Email',
    price: 'Rp 125.000',
    summary:
      'Hubungkan akun Google untuk membaca, mencari, membalas, dan mengirim email langsung dari Web Aridop & APK.',
    highlights: [
      'Kotak masuk, pencarian cepat & baca pesan di satu layar',
      'Balas dan kirim email dengan konfirmasi sebelum terkirim',
      'Terhubung aman lewat izin resmi akun Google Anda',
    ],
    skillId: 'gmail',
  },
  {
    id: 'cat-popgame',
    title: 'Paket Pop E Arie Game AI (Pop Game)',
    category: 'Agentic AI & Security',
    price: 'Rp 175.000',
    summary:
      'Buka Pop Game untuk Literate Coding, Bob Shell (CLI), audit SAST, review kode defensif, dan ekspor kode bersih (.zip).',
    highlights: [
      'Mode Literate Coding, Bob Shell, MCP & Security Scan',
      'Analisis lampiran gambar, teks & file kode',
      'Unduh hasil proyek bersih dalam format .zip',
    ],
    skillId: 'popgame',
  },
  {
    id: 'cat-arievideo',
    title: 'Paket Arie X.X Anime Video & Dubbing',
    category: 'Media & Animasi Studio',
    price: 'Rp 200.000',
    summary:
      'Ubah foto menjadi video anime 3-scene dengan efek aksi sesuai prompt, audio musik & SFX nyata, serta naskah dubbing.',
    highlights: [
      'Render animasi 3-scene aksi (slash, hujan, api, speed lines)',
      'Audio musik synth, beat & efek transisi langsung menyatu',
      'Unduh video (.mp4/.webm), poster (.jpg) & naskah dubbing',
    ],
    skillId: 'arievideo',
  },
  {
    id: 'cat-stokfris',
    title: 'Skill GOD / ULTIMATE: Stokfris Game AI & Bot Engine',
    category: 'GOD · ULTIMATE TIER',
    price: 'Rp 450.000',
    summary:
      'Mesin AI tertinggi untuk coding game, kalkulasi taktis ala Stockfish, dan bot NPC cerdas (sah untuk pengembangan game).',
    highlights: [
      'Skill eksklusif Stokfris Game AI (alias: sf) di Terminal',
      'Minimax/Alpha-Beta, MCTS, A* pathfinding & Utility AI',
      'Siap pakai di Python, TypeScript, C++, Godot, Unity & Three.js',
    ],
    skillId: 'stokfris',
  },
  {
    id: 'cat-copilot',
    title: 'Paket GitHub Copilot & Responsible AI Chat',
    category: 'Premium AI Skill',
    price: 'Rp 150.000',
    summary:
      'Buka skill GitHub Copilot Chat untuk panduan coding berstandar AI bertanggung jawab, PR summary, dan agentic workflow.',
    highlights: [
      'Membuka skill GitHub Copilot Chat di Terminal (alias: copilot, gh)',
      'Panduan prompt context-aware, PR summaries & commit generation',
      'Standar AI bertanggung jawab (fairness, safety & transparency)',
    ],
    skillId: 'copilot',
  },
  {
    id: 'cat-secdef',
    title: 'Skill Hecking Defensif & Keamanan',
    category: 'Cybersecurity',
    price: 'Rp 100.000',
    summary:
      'Audit OWASP Top 10, pengerasan keamanan API & Android APK, serta simulasi CTF defensif.',
    highlights: [
      'Checklist audit keamanan Web, REST API & APK Android',
      'Deteksi risiko kebocoran token, XSS & SQL injection',
      'Panduan perbaikan defensif langkah demi langkah',
    ],
    skillId: 'secdef',
  },
  {
    id: 'cat-android',
    title: 'Paket Android Kotlin & Jetpack Compose',
    category: 'Mobile Development',
    price: 'Rp 150.000',
    summary:
      'Buka skill Android untuk merancang UI Jetpack Compose, ViewModel, navigasi, dan integrasi REST API.',
    highlights: [
      'Komponen UI deklaratif & state Jetpack Compose',
      'Pola arsitektur MVVM, Retrofit & Coroutines',
      'Kompatibel target Android 10 hingga 17+ (API 29–37)',
    ],
    skillId: 'android',
  },
  {
    id: 'cat-ios',
    title: 'Paket iOS Swift & SwiftUI',
    category: 'Mobile Development',
    price: 'Rp 150.000',
    summary:
      'Buka skill iOS / Swift untuk membangun antarmuka SwiftUI modern, manajemen state, dan struktur proyek rapi.',
    highlights: [
      'Sintaks Swift modern dengan safe typing & async/await',
      'Template layout, navigasi & komponen SwiftUI',
      'Best practice struktur fitur untuk aplikasi iOS',
    ],
    skillId: 'ios',
  },
  {
    id: 'cat-docs',
    title: 'Paket HTML, CSS & Web Modern',
    category: 'Web Development',
    price: 'Rp 100.000',
    summary:
      'Buka skill HTML / CSS untuk menyusun layout responsif, Tailwind CSS, dan struktur semantik siap produksi.',
    highlights: [
      'Pattern grid & flex responsif untuk mobile dan desktop',
      'Styling cepat dengan Tailwind CSS & kontras nyaman',
      'Optimasi aksesibilitas dan semantik HTML',
    ],
    skillId: 'web',
  },
  {
    id: 'cat-releases',
    title: 'Paket Pusat Rilis & Changelog Otomatis',
    category: 'Release Automation',
    price: 'Rp 150.000',
    summary:
      'Kelola versi semantik, susun changelog otomatis, salin Markdown rilis, dan distribusikan artefak APK/ZIP.',
    highlights: [
      'Membuka tab Rilis Otomatis & skill releases secara penuh',
      'Generator versi semantik dan catatan rilis siap salin',
      'Terhubung langsung dengan ekspor dari Plugin & GitHub Auto-Update',
    ],
    skillId: 'releases',
  },
  {
    id: 'cat-plugins',
    title: 'Paket Plugin & Skill Drop + GitHub Auto-Update',
    category: 'DevOps & Plugin Hub',
    price: 'Rp 150.000',
    summary:
      'Drag & drop atau copy-paste skill/plugin kustom serta buat workflow GitHub Actions auto-update untuk game, add-on, web, dan APK.',
    highlights: [
      'Import drag & drop / paste JSON, YAML, Markdown & skrip aman',
      'Generator .github/workflows/auto-release-update.yml & update-manifest.json',
      'Snippet auto-updater siap pakai (TypeScript & Python Blender)',
    ],
    skillId: 'plugins',
  },
];

