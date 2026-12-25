import test from 'node:test';
import assert from 'node:assert/strict';
import { detectActionFlags, extractSubtitleLines } from './animeVideoRenderer';

test('detectActionFlags recognizes Indonesian and English action keywords', () => {
  const fight = detectActionFlags('Duel pedang epik di tengah hujan malam');
  assert.equal(fight.hasFight, true);
  assert.equal(fight.hasRain, true);
  assert.equal(fight.hasFire, false);

  const fireMagic = detectActionFlags('Serangan api dan aura neon cyberpunk sambil berlari cepat');
  assert.equal(fireMagic.hasFire, true);
  assert.equal(fireMagic.hasMagic, true);
  assert.equal(fireMagic.hasRun, true);
  assert.equal(fireMagic.hasFight, true);
});

test('extractSubtitleLines strips markdown bullets and falls back cleanly', () => {
  const lines = extractSubtitleLines('1. Scene satu dimulai di kota\n- Karakter berlari cepat\nshort', 'Fallback');
  assert.equal(lines.length, 2);
  assert.equal(lines[0], 'Scene satu dimulai di kota');
  assert.equal(lines[1], 'Karakter berlari cepat');

  const fallback = extractSubtitleLines('   \n- ', 'Fallback Title');
  assert.deepEqual(fallback, ['Fallback Title']);
});
