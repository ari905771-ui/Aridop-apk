import { PluginCategory, PluginSkillEntry } from '../types';

export type AutoUpdateProjectKind = 'game' | 'blender-addon' | 'android-apk' | 'web-app';

export interface GitHubAutoUpdateConfig {
  repo: string; // format: owner/repo
  branch: string;
  projectName: string;
  version: string;
  projectKind: AutoUpdateProjectKind;
  assetPattern: string;
  changelog: string;
  scheduleDaily: boolean;
  minAppVersion: string;
}

const VALID_CATEGORIES = new Set<PluginCategory>([
  'game-update',
  'skill-ai',
  'plugin-app',
  'github-action',
  'blender-addon',
]);

export function sanitizeSlug(raw: string): string {
  return raw
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9-_]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64) || 'custom-skill';
}

export function sanitizeGitHubRepo(raw: string): string {
  const cleaned = raw
    .trim()
    .replace(/^https?:\/\/github\.com\//i, '')
    .replace(/\.git$/i, '')
    .replace(/^\/+|\/+$/g, '');
  if (!/^[a-zA-Z0-9_.-]+\/[a-zA-Z0-9_.-]+$/.test(cleaned)) {
    return '';
  }
  return cleaned;
}

export function detectPluginFormat(fileName: string, content: string): PluginSkillEntry['format'] {
  const lower = fileName.toLowerCase();
  const trimmed = content.trim();
  if (lower.endsWith('.json') || (trimmed.startsWith('{') && trimmed.endsWith('}'))) {
    return 'json';
  }
  if (
    lower.endsWith('.yml') ||
    lower.endsWith('.yaml') ||
    /^name:\s+/m.test(trimmed) ||
    /^on:\s*$/m.test(trimmed)
  ) {
    return 'yaml';
  }
  if (lower.endsWith('.md') || lower.endsWith('.markdown') || /^#\s+/m.test(trimmed)) {
    return 'markdown';
  }
  return 'code';
}

export function inferPluginCategory(fileName: string, content: string): PluginCategory {
  const sample = `${fileName} ${content}`.toLowerCase();
  if (sample.includes('bl_info') || sample.includes('bpy') || sample.includes('gta sa') || sample.includes('dff')) {
    return 'blender-addon';
  }
  if (sample.includes('actions/checkout') || sample.includes('softprops/action-gh-release') || sample.includes('workflow')) {
    return 'github-action';
  }
  if (sample.includes('auto-update') || sample.includes('autoupdate') || sample.includes('manifest') || sample.includes('game')) {
    return 'game-update';
  }
  if (sample.includes('skill') || sample.includes('prompt') || sample.includes('stokfris') || sample.includes('copilot')) {
    return 'skill-ai';
  }
  return 'plugin-app';
}

export interface ParsedPluginResult {
  entry: PluginSkillEntry;
  warnings: string[];
}

export function parsePluginOrSkillInput(
  rawContent: string,
  fileName = 'pasted-skill.json',
  overrideName?: string,
  overrideCategory?: PluginCategory,
  overrideRepo?: string
): ParsedPluginResult {
  const warnings: string[] = [];
  const trimmed = rawContent.trim();
  if (!trimmed) {
    throw new Error('Isi plugin atau skill tidak boleh kosong.');
  }

  const maxChars = 120_000;
  const safeContent = trimmed.length > maxChars ? trimmed.slice(0, maxChars) : trimmed;
  if (trimmed.length > maxChars) {
    warnings.push('Ukuran konten melebihi batas 120 KB dan dipotong otomatis agar aman.');
  }

  const format = detectPluginFormat(fileName, safeContent);
  let name = overrideName?.trim() || fileName.replace(/\.(json|ya?ml|md|txt|js|ts|py)$/i, '').replace(/[-_]+/g, ' ').trim() || 'Skill Kustom';
  let version = '1.0.0';
  let description = 'Plugin / skill kustom siap disalin atau disinkronkan ke GitHub Auto-Update.';
  let category: PluginCategory = overrideCategory || inferPluginCategory(fileName, safeContent);
  let githubRepo = overrideRepo ? sanitizeGitHubRepo(overrideRepo) : '';

  if (format === 'json') {
    try {
      const parsed = JSON.parse(safeContent) as Record<string, unknown>;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        if (typeof parsed.name === 'string' && parsed.name.trim() && !overrideName?.trim()) {
          name = parsed.name.trim().slice(0, 80);
        }
        if (typeof parsed.version === 'string' && parsed.version.trim()) {
          version = parsed.version.trim().slice(0, 24);
        }
        if (typeof parsed.description === 'string' && parsed.description.trim()) {
          description = parsed.description.trim().slice(0, 260);
        }
        if (
          !overrideCategory &&
          typeof parsed.category === 'string' &&
          VALID_CATEGORIES.has(parsed.category as PluginCategory)
        ) {
          category = parsed.category as PluginCategory;
        }
        if (!githubRepo && typeof parsed.githubRepo === 'string') {
          githubRepo = sanitizeGitHubRepo(parsed.githubRepo);
        }
      }
    } catch {
      warnings.push('Format JSON belum valid — disimpan sebagai teks agar bisa diedit kembali.');
    }
  } else if (format === 'markdown') {
    const titleMatch = safeContent.match(/^#\s+(.+)$/m);
    if (titleMatch && !overrideName?.trim()) {
      name = titleMatch[1].trim().slice(0, 80);
    }
    const firstParagraph = safeContent
      .split(/\r?\n/)
      .map((l) => l.trim())
      .find((l) => l && !l.startsWith('#') && !l.startsWith('---') && !l.startsWith('```'));
    if (firstParagraph) {
      description = firstParagraph.slice(0, 260);
    }
  } else if (format === 'yaml') {
    const nameMatch = safeContent.match(/^name:\s*["']?([^"'\n]+)["']?/m);
    if (nameMatch && !overrideName?.trim()) {
      name = nameMatch[1].trim().slice(0, 80);
    }
    description = 'Workflow GitHub Actions / konfigurasi YAML untuk auto-update dan rilis otomatis.';
  } else if (safeContent.includes('bl_info')) {
    const blName = safeContent.match(/"name"\s*:\s*"([^"]+)"/);
    if (blName && !overrideName?.trim()) {
      name = blName[1].trim().slice(0, 80);
    }
    description = 'Skrip plugin/add-on kode siap tempel (tidak dieksekusi di browser demi keamanan).';
  }

  if (/\beval\s*\(|\bnew\s+Function\b/i.test(safeContent)) {
    warnings.push('Terdeteksi eval/Function dalam teks — disimpan aman hanya sebagai arsip/kode, tidak pernah dieksekusi.');
  }

  const nowIso = new Date().toISOString();
  const entry: PluginSkillEntry = {
    id: `plg-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    name,
    slug: sanitizeSlug(name),
    version,
    category,
    description,
    sourceFileName: fileName.slice(0, 120),
    content: safeContent,
    format,
    githubRepo: githubRepo || undefined,
    enabled: true,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  return { entry, warnings };
}

export function generateGitHubAutoUpdateArtifacts(config: GitHubAutoUpdateConfig): {
  workflowYaml: string;
  manifestJson: string;
  updaterSnippet: string;
  validRepo: string;
} {
  const validRepo = sanitizeGitHubRepo(config.repo) || 'username/nama-repo-game';
  const branch = (config.branch || 'main').replace(/[^a-zA-Z0-9._/-]/g, '') || 'main';
  const version = (config.version || 'v1.0.0').trim().startsWith('v')
    ? config.version.trim()
    : `v${config.version.trim() || '1.0.0'}`;
  const cleanName = (config.projectName || 'Web Aridop Game').replace(/["\n\r]/g, ' ').trim();
  const assetPattern = (config.assetPattern || '*.zip').replace(/["\n\r]/g, '').trim();
  const minAppVersion = (config.minAppVersion || '1.0.0').replace(/["\n\r]/g, '').trim();
  const changelogLines = (config.changelog || 'Pembaruan otomatis & perbaikan bug.')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const buildStepsByKind: Record<AutoUpdateProjectKind, string> = {
    game: `      - name: Package Game Assets
        run: |
          mkdir -p dist-release
          zip -r dist-release/${sanitizeSlug(cleanName)}-\${VERSION}.zip . -x ".git/*" "node_modules/*" "dist-release/*"`,
    'blender-addon': `      - name: Package Blender Add-on ZIP
        run: |
          mkdir -p dist-release
          zip -r dist-release/${sanitizeSlug(cleanName)}-\${VERSION}.zip . -x ".git/*" "__pycache__/*" "dist-release/*"`,
    'android-apk': `      - name: Build Web & Sync Android
        run: |
          npm ci
          npm run build
          npx cap sync android
          mkdir -p dist-release
          cp -f public/web-aridop.apk dist-release/ 2>/dev/null || true
          cp -f public/app.zip dist-release/ 2>/dev/null || true`,
    'web-app': `      - name: Build Web Application
        run: |
          npm ci
          npm run build
          mkdir -p dist-release
          zip -r dist-release/${sanitizeSlug(cleanName)}-\${VERSION}.zip dist package.json`,
  };

  const scheduleBlock = config.scheduleDaily
    ? `  schedule:\n    - cron: '0 2 * * *'\n`
    : '';

  const workflowYaml = `name: Auto Update & Release (${cleanName})

on:
  push:
    branches: ['${branch}']
    tags: ['v*']
${scheduleBlock}  workflow_dispatch:

permissions:
  contents: write

jobs:
  auto-release:
    runs-on: ubuntu-latest
    steps:
      - name: Checkout repository
        uses: actions/checkout@v4

      - name: Setup Node.js
        uses: actions/setup-node@v4
        with:
          node-version: 20

      - name: Resolve version
        id: meta
        run: |
          if [[ "\${GITHUB_REF}" == refs/tags/v* ]]; then
            echo "VERSION=\${GITHUB_REF#refs/tags/}" >> $GITHUB_OUTPUT
          else
            echo "VERSION=${version}" >> $GITHUB_OUTPUT
          fi

      - name: Set VERSION env
        run: echo "VERSION=\${{ steps.meta.outputs.VERSION }}" >> $GITHUB_ENV

${buildStepsByKind[config.projectKind]}

      - name: Generate update-manifest.json
        run: |
          cat << 'EOF' > dist-release/update-manifest.json
          {
            "project": "${cleanName}",
            "repo": "${validRepo}",
            "version": "\${{ steps.meta.outputs.VERSION }}",
            "kind": "${config.projectKind}",
            "minAppVersion": "${minAppVersion}",
            "assetPattern": "${assetPattern}",
            "updatedAt": "$(date -u +%Y-%m-%dT%H:%M:%SZ)",
            "downloadUrl": "https://github.com/${validRepo}/releases/latest",
            "changelog": ${JSON.stringify(changelogLines)}
          }
          EOF

      - name: Publish GitHub Release
        uses: softprops/action-gh-release@v2
        with:
          tag_name: \${{ steps.meta.outputs.VERSION }}
          name: ${cleanName} \${{ steps.meta.outputs.VERSION }}
          generate_release_notes: true
          files: |
            dist-release/${assetPattern}
            dist-release/update-manifest.json
`;

  const manifestJson = JSON.stringify(
    {
      project: cleanName,
      repo: validRepo,
      branch,
      version,
      kind: config.projectKind,
      minAppVersion,
      assetPattern,
      downloadUrl: `https://github.com/${validRepo}/releases/latest`,
      apiCheckUrl: `https://api.github.com/repos/${validRepo}/releases/latest`,
      updatedAt: new Date().toISOString(),
      changelog: changelogLines,
    },
    null,
    2
  );

  const updaterSnippet =
    config.projectKind === 'blender-addon'
      ? `import json
import urllib.request

GITHUB_REPO = "${validRepo}"
CURRENT_VERSION = "${version}"

def check_github_update():
    url = f"https://api.github.com/repos/{GITHUB_REPO}/releases/latest"
    req = urllib.request.Request(url, headers={"User-Agent": "WebAridop-AutoUpdater/1.0"})
    with urllib.request.urlopen(req, timeout=10) as resp:
        data = json.loads(resp.read().decode("utf-8"))
    latest = data.get("tag_name", CURRENT_VERSION)
    has_update = latest != CURRENT_VERSION
    return {
        "has_update": has_update,
        "latest_version": latest,
        "release_url": data.get("html_url", f"https://github.com/{GITHUB_REPO}/releases"),
        "notes": data.get("body", ""),
    }

if __name__ == "__main__":
    print(check_github_update())
`
      : `// Auto-update checker untuk ${cleanName} (aman, tanpa secret di client)
export async function checkGitHubAutoUpdate(currentVersion = '${version}') {
  const res = await fetch('https://api.github.com/repos/${validRepo}/releases/latest', {
    headers: { Accept: 'application/vnd.github+json' },
  });
  if (!res.ok) {
    throw new Error(\`Gagal memeriksa pembaruan GitHub (HTTP \${res.status}).\`);
  }
  const release = (await res.json()) as {
    tag_name?: string;
    html_url?: string;
    body?: string;
    assets?: { name: string; browser_download_url: string }[];
  };
  const latestVersion = release.tag_name ?? currentVersion;
  return {
    hasUpdate: latestVersion !== currentVersion,
    currentVersion,
    latestVersion,
    releaseUrl: release.html_url ?? 'https://github.com/${validRepo}/releases',
    notes: release.body ?? '',
    assets: release.assets ?? [],
  };
}
`;

  return { workflowYaml, manifestJson, updaterSnippet, validRepo };
}

export const DEFAULT_PLUGINS: PluginSkillEntry[] = [
  {
    id: 'plg-default-game-updater',
    name: 'GitHub Game Auto-Updater Skill',
    slug: 'github-game-auto-updater',
    version: '1.2.0',
    category: 'game-update',
    description:
      'Template skill & konfigurasi untuk memeriksa rilis GitHub terbaru, membandingkan versi game/APK, dan menampilkan notifikasi update otomatis.',
    sourceFileName: 'github-game-auto-updater.json',
    format: 'json',
    githubRepo: 'arie-aridop/web-aridop',
    enabled: true,
    createdAt: '2026-12-23T12:00:00.000Z',
    updatedAt: '2026-12-23T12:00:00.000Z',
    content: JSON.stringify(
      {
        name: 'GitHub Game Auto-Updater Skill',
        version: '1.2.0',
        category: 'game-update',
        description:
          'Skill untuk membangun sistem auto-update game, APK, dan add-on berbasis GitHub Releases & update-manifest.json.',
        commands: ['check_latest_release', 'verify_version_semver', 'generate_gh_workflow'],
        prompt:
          'Rancang alur auto-update aman berbasis GitHub Releases API untuk game/add-on dengan pengecekan versi semantik, fallback offline, dan validasi URL download.',
      },
      null,
      2
    ),
  },
  {
    id: 'plg-default-gta-addon',
    name: 'Blender GTA SA Add-on Packager',
    slug: 'blender-gta-sa-addon-packager',
    version: '3.1.1',
    category: 'blender-addon',
    description:
      'Preset skill plugin Blender siap salin untuk membungkus add-on GTA SA DFF/TXD ke rilis GitHub otomatis.',
    sourceFileName: 'blender-gta-sa-addon.md',
    format: 'markdown',
    enabled: true,
    createdAt: '2026-12-22T10:00:00.000Z',
    updatedAt: '2026-12-22T10:00:00.000Z',
    content: `# Blender GTA SA Add-on Packager

Plugin panduan untuk mengemas add-on Python Blender (GTA SA DFF/TXD) agar siap dirilis otomatis via GitHub Actions.

## Checklist
- Pastikan \`bl_info\` memiliki \`version\`, \`blender\`, dan \`category\` valid.
- Hindari \`eval\` dan gunakan \`register()\` / \`unregister()\` bersih.
- Simpan file rilis sebagai \`.zip\` di GitHub Releases agar pengguna selalu menerima versi terbaru.
`,
  },
];

export const PLUGIN_PASTE_TEMPLATES: Record<
  'skill-json' | 'game-workflow' | 'skill-md',
  { label: string; fileName: string; category: PluginCategory; content: string }
> = {
  'skill-json': {
    label: 'Template Skill JSON',
    fileName: 'custom-ai-skill.json',
    category: 'skill-ai',
    content: JSON.stringify(
      {
        name: 'Stokfris Bot Plugin Custom',
        version: '1.0.0',
        category: 'skill-ai',
        description: 'Plugin skill kustom untuk merancang NPC adaptif dan auto-balance game.',
        githubRepo: 'username/game-project',
        prompt: 'Optimalkan decision tree NPC agar responsif pada 60 FPS tanpa alokasi memori berlebih.',
      },
      null,
      2
    ),
  },
  'game-workflow': {
    label: 'Workflow GitHub Game',
    fileName: 'game-auto-update.yml',
    category: 'github-action',
    content: `name: Game Auto Update
on:
  push:
    tags: ['v*']
permissions:
  contents: write
jobs:
  release:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - name: Zip game build
        run: zip -r game-release.zip . -x ".git/*"
      - uses: softprops/action-gh-release@v2
        with:
          files: game-release.zip
`,
  },
  'skill-md': {
    label: 'Panduan Skill Markdown',
    fileName: 'custom-skill.md',
    category: 'plugin-app',
    content: `# Custom Web Aridop Plugin

Deskripsi singkat kegunaan plugin atau skill ini untuk proyek Anda.

## Instruksi
1. Drag & drop atau tempel langsung ke tab Plugin & GitHub.
2. Sesuaikan nama repository GitHub agar workflow auto-update siap disalin.
`,
  },
};
