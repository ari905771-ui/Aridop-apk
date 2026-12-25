import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import JSZip from 'jszip';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const OUTPUT_ZIP = path.join(ROOT_DIR, 'public', 'app.zip');

const ROOT_FILES = [
  'index.html',
  'package.json',
  '.npmrc',
  'vite.config.ts',
  'tsconfig.json',
  'capacitor.config.json',
  'metadata.json',
  '.env.example',
  'firebase-applet-config.json',
  'firestore.rules',
  'firestore.indexes.json',
  'server.ts',
];

function isSensitiveOrExcluded(relPath, baseName) {
  const normalized = relPath.replace(/\\/g, '/').toLowerCase();
  const lower = baseName.toLowerCase();
  if (lower.startsWith('.env') && lower !== '.env.example') return true;
  if (/\.(pem|key|jks|keystore|p12|pfx|map)$/i.test(lower)) return true;
  if (lower.includes('serviceaccount') || lower.includes('service-account')) return true;
  if (normalized.includes('.playwright-cli')) return true;
  return false;
}

function shouldSkipPublicFile(relPath) {
  const normalized = relPath.replace(/\\/g, '/');
  if (normalized === 'public/app.zip') return true;
  if (normalized.endsWith('.apk')) return true;
  if (normalized.startsWith('public/assets/aistudio/Screenshot_')) return true;
  if (normalized.endsWith('.DS_Store')) return true;
  if (isSensitiveOrExcluded(normalized, path.basename(normalized))) return true;
  return false;
}

function addDirectoryRecursive(zip, absDir, relPrefix, filterFn) {
  if (!fs.existsSync(absDir)) return;
  const entries = fs.readdirSync(absDir, { withFileTypes: true });
  for (const entry of entries) {
    if (
      entry.name === '.DS_Store' ||
      entry.name === 'node_modules' ||
      entry.name === '.git' ||
      entry.name === '.playwright-cli'
    ) {
      continue;
    }
    const absPath = path.join(absDir, entry.name);
    const relPath = `${relPrefix}/${entry.name}`.replace(/\\/g, '/');
    if (isSensitiveOrExcluded(relPath, entry.name)) continue;
    if (entry.isDirectory()) {
      addDirectoryRecursive(zip, absPath, relPath, filterFn);
    } else if (entry.isFile()) {
      if (filterFn && filterFn(relPath)) continue;
      zip.file(relPath, fs.readFileSync(absPath));
    }
  }
}

async function main() {
  const zip = new JSZip();

  for (const fileName of ROOT_FILES) {
    const absPath = path.join(ROOT_DIR, fileName);
    if (fs.existsSync(absPath) && fs.statSync(absPath).isFile()) {
      zip.file(fileName, fs.readFileSync(absPath));
    }
  }

  addDirectoryRecursive(zip, path.join(ROOT_DIR, 'src'), 'src');
  addDirectoryRecursive(zip, path.join(ROOT_DIR, 'public'), 'public', shouldSkipPublicFile);

  const hostedUrl =
    process.env.APP_URL?.trim().replace(/\/+$/, '') ||
    'https://ais-pre-j52uckpvcs7vt7pvwyofhd-454532104263.asia-northeast1.run.app';
  const apkDirectUrl = `${hostedUrl}/web-aridop.apk`;

  zip.file(
    'apk/LINK_DOWNLOAD_APK.txt',
    [
      'Web Aridop — Link Unduhan APK Android & Panduan Pembelian',
      '===========================================================',
      '',
      `Link Download APK Android : ${apkDirectUrl}`,
      `Link Web Aridop           : ${hostedUrl}`,
      'Package / App ID          : com.apk.heckking',
      'Kompatibilitas Android    : Android 10 (API 29) hingga Android 17+',
      '',
      'Kontak Pembelian Fitur / Skill / Full Akses:',
      '- Gmail     : ari905771@gmail.com',
      '- Instagram : https://www.instagram.com/rvlsiari?dmpr=MTEyNTY2NGxudDJ3dw==',
      '- Telegram  : https://t.me/Ari1927Ahoy',
      '',
      'Cara Build Ulang APK Lokal / CI:',
      '1. npm install',
      '2. npm run build:zip',
      '3. npm run build:apk',
      '',
    ].join('\n')
  );

  zip.file(
    'apk/download-apk.html',
    `<!doctype html>
<html lang="id">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Unduh APK Web Aridop</title>
    <style>
      body { font-family: system-ui, sans-serif; background: #0a0a0b; color: #f4f4f5; display: flex; min-height: 100vh; align-items: center; justify-content: center; margin: 0; padding: 24px; }
      .card { max-width: 460px; width: 100%; background: #141416; border: 1px solid #27272a; border-radius: 16px; padding: 28px; }
      h1 { margin: 0 0 8px; font-size: 22px; }
      p { color: #a1a1aa; font-size: 14px; line-height: 1.6; }
      .btn { display: inline-block; margin-top: 16px; padding: 12px 18px; border-radius: 10px; background: #2563eb; color: #fff; text-decoration: none; font-weight: 600; font-size: 14px; }
      .sub { margin-top: 12px; font-size: 12px; color: #71717a; word-break: break-all; }
    </style>
  </head>
  <body>
    <div class="card">
      <h1>Web Aridop Android APK</h1>
      <p>Unduh APK terbaru Web Aridop (Android 10 hingga 17+) langsung melalui tautan resmi di bawah ini:</p>
      <a class="btn" href="${apkDirectUrl}" download="web-aridop.apk">Unduh web-aridop.apk</a>
      <p class="sub">Link langsung: <a style="color:#93c5fd" href="${apkDirectUrl}">${apkDirectUrl}</a></p>
      <p class="sub">Buka versi web: <a style="color:#93c5fd" href="${hostedUrl}">${hostedUrl}</a></p>
    </div>
  </body>
</html>
`
  );

  fs.mkdirSync(path.dirname(OUTPUT_ZIP), { recursive: true });
  const buffer = await zip.generateAsync({
    type: 'nodebuffer',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });

  fs.writeFileSync(OUTPUT_ZIP, buffer);

  // Verify required AppMint root entries exist cleanly with zero wrapper folder
  const verifyZip = await JSZip.loadAsync(fs.readFileSync(OUTPUT_ZIP));
  const requiredAtRoot = ['package.json', 'index.html', '.npmrc', 'vite.config.ts', 'src/App.tsx'];
  const missing = requiredAtRoot.filter((key) => !verifyZip.file(key));
  if (missing.length > 0) {
    throw new Error(`app.zip missing root entries: ${missing.join(', ')}`);
  }

  const fileCount = Object.keys(verifyZip.files).filter((k) => !verifyZip.files[k].dir).length;
  const sizeMb = (buffer.length / (1024 * 1024)).toFixed(2);
  console.log(`Generated public/app.zip (${sizeMb} MB, ${fileCount} files) with package.json and index.html at root.`);
}

main().catch((err) => {
  console.error('Failed to build public/app.zip:', err);
  process.exit(1);
});
