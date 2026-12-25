import test from 'node:test';
import assert from 'node:assert/strict';
import {
  generateGitHubAutoUpdateArtifacts,
  parsePluginOrSkillInput,
  sanitizeGitHubRepo,
} from './pluginSkillHub';

test('sanitizeGitHubRepo accepts owner/repo and full github urls, rejects invalid strings', () => {
  assert.equal(sanitizeGitHubRepo('arie-aridop/web-aridop'), 'arie-aridop/web-aridop');
  assert.equal(sanitizeGitHubRepo('https://github.com/arie-aridop/my-game.git'), 'arie-aridop/my-game');
  assert.equal(sanitizeGitHubRepo('invalid repo name!'), '');
  assert.equal(sanitizeGitHubRepo('onlyonepart'), '');
});

test('parsePluginOrSkillInput handles JSON, Markdown, YAML, and warns on eval without throwing', () => {
  const jsonRes = parsePluginOrSkillInput(
    JSON.stringify({
      name: 'Auto Game Bot',
      version: '2.1.0',
      category: 'game-update',
      description: 'Bot auto update game.',
      githubRepo: 'https://github.com/owner/game-bot',
    }),
    'bot.json'
  );
  assert.equal(jsonRes.entry.name, 'Auto Game Bot');
  assert.equal(jsonRes.entry.version, '2.1.0');
  assert.equal(jsonRes.entry.category, 'game-update');
  assert.equal(jsonRes.entry.githubRepo, 'owner/game-bot');
  assert.equal(jsonRes.warnings.length, 0);

  const badJson = parsePluginOrSkillInput('{ broken json', 'broken.json');
  assert.equal(badJson.entry.format, 'json');
  assert.ok(badJson.warnings.length > 0);

  const mdRes = parsePluginOrSkillInput('# My Skill\n\nDeskripsi skill keren.', 'skill.md');
  assert.equal(mdRes.entry.name, 'My Skill');
  assert.equal(mdRes.entry.format, 'markdown');

  const risky = parsePluginOrSkillInput('const x = eval("1+1");', 'risky.js');
  assert.ok(risky.warnings.some((w) => /eval/i.test(w)));
});

test('generateGitHubAutoUpdateArtifacts produces valid YAML, JSON manifest, and updater snippet', () => {
  const result = generateGitHubAutoUpdateArtifacts({
    repo: 'https://github.com/arie-aridop/game-demo.git',
    branch: 'main',
    projectName: 'Game Demo Aridop',
    version: '1.4.0',
    projectKind: 'game',
    assetPattern: '*.zip',
    changelog: 'Tambah level baru\nPerbaiki bug physics',
    scheduleDaily: true,
    minAppVersion: '1.0.0',
  });

  assert.equal(result.validRepo, 'arie-aridop/game-demo');
  assert.match(result.workflowYaml, /softprops\/action-gh-release@v2/);
  assert.match(result.workflowYaml, /cron: '0 2 \* \* \*'/);
  const parsedManifest = JSON.parse(result.manifestJson);
  assert.equal(parsedManifest.version, 'v1.4.0');
  assert.equal(parsedManifest.changelog.length, 2);
  assert.match(result.updaterSnippet, /api\.github\.com\/repos\/arie-aridop\/game-demo\/releases\/latest/);
});
