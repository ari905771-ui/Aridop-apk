import test from 'node:test';
import assert from 'node:assert/strict';
import {
  COBY_ALIAS_MAP,
  COBY_SKILL_MAP,
  FEATURE_PRICES,
  FREE_TIME_DURATION_MINUTES,
  GOD_ULTIMATE_MONTHLY_PRICE,
  canAccessAppFeature,
  formatFreeTimeCountdown,
  getPurchasableItemLabel,
  isAppFeatureItemId,
  isSkillUnlockedForUser,
} from './cobySkills';
import { STORE_CATALOG } from './defaults';

test('premium features are locked in free mode and unlocked strictly per matching skill, free time, full access, or admin', () => {
  const features = ['studio', 'files', 'gmail', 'popgame', 'arievideo', 'releases', 'plugins'] as const;
  for (const f of features) {
    assert.equal(canAccessAppFeature(f, false, [], false, false), false, `${f} should be locked for free user`);
    assert.equal(canAccessAppFeature(f, true, [], false, false), true, `${f} should be unlocked for admin`);
    assert.equal(canAccessAppFeature(f, false, [], true, false), true, `${f} should be unlocked for full access`);
    assert.equal(canAccessAppFeature(f, false, [], false, true), true, `${f} should be unlocked during free time`);
  }

  // Exact per-skill purchase matching (no unintended cross-unlocks)
  assert.equal(canAccessAppFeature('popgame', false, ['popgame'], false, false), true);
  assert.equal(canAccessAppFeature('arievideo', false, ['popgame'], false, false), false);
  assert.equal(canAccessAppFeature('arievideo', false, ['arievideo'], false, false), true);
  assert.equal(canAccessAppFeature('studio', false, ['gamedev'], false, false), true);
  assert.equal(canAccessAppFeature('releases', false, ['releases'], false, false), true);
  assert.equal(canAccessAppFeature('releases', false, ['copilot'], false, false), false);
  assert.equal(canAccessAppFeature('releases', false, ['stokfris'], false, false), false);
  assert.equal(canAccessAppFeature('plugins', false, ['plugins'], false, false), true);
  assert.equal(canAccessAppFeature('plugins', false, ['releases'], false, false), false);
});

test('feature prices, stokfris ultimate skill, free time, and aliases are balanced', () => {
  assert.equal(FEATURE_PRICES.files, 'Rp 100.000');
  assert.equal(FEATURE_PRICES.gmail, 'Rp 125.000');
  assert.equal(FEATURE_PRICES.popgame, 'Rp 175.000');
  assert.equal(FEATURE_PRICES.arievideo, 'Rp 200.000');
  assert.equal(FEATURE_PRICES.releases, 'Rp 150.000');
  assert.equal(FEATURE_PRICES.plugins, 'Rp 150.000');
  assert.equal(GOD_ULTIMATE_MONTHLY_PRICE, 'Rp 750.000 / bulan');
  assert.equal(FREE_TIME_DURATION_MINUTES, 15);
  assert.equal(formatFreeTimeCountdown(90_000), '01:30');
  assert.equal(formatFreeTimeCountdown(0), '00:00');
  assert.equal(formatFreeTimeCountdown(-5000), '00:00');

  assert.equal(isAppFeatureItemId('releases'), true);
  assert.equal(isAppFeatureItemId('plugins'), true);
  assert.equal(isAppFeatureItemId('stokfris'), false);

  assert.match(getPurchasableItemLabel('popgame'), /Pop Game/i);
  assert.match(getPurchasableItemLabel('arievideo'), /Arie X\.X/i);
  assert.match(getPurchasableItemLabel('releases'), /Rilis/i);
  assert.match(getPurchasableItemLabel('plugins'), /Plugin/i);

  const sf = COBY_SKILL_MAP.stokfris;
  assert.equal(sf.tier, 'ultimate');
  assert.equal(sf.price, 'Rp 450.000');
  assert.equal(COBY_ALIAS_MAP.sf, 'stokfris');
  assert.equal(COBY_ALIAS_MAP.stockfish, 'stokfris');
  assert.equal(COBY_ALIAS_MAP.botgame, 'stokfris');
  assert.equal(isSkillUnlockedForUser('stokfris', false, [], false, false), false);
  assert.equal(isSkillUnlockedForUser('stokfris', false, [], false, true), true);
  assert.equal(isSkillUnlockedForUser('stokfris', false, ['stokfris'], false, false), true);
  assert.equal(isSkillUnlockedForUser('stokfris', true, [], false, false), true);

  assert.equal(isSkillUnlockedForUser('freetime', false, [], false, false), true);
  assert.equal(COBY_ALIAS_MAP.plugin, 'plugins');
  assert.equal(COBY_ALIAS_MAP.free, 'freetime');

  const cp = COBY_SKILL_MAP.copilot;
  assert.equal(cp.tier, 'premium');
  assert.equal(cp.price, 'Rp 150.000');
  assert.equal(COBY_ALIAS_MAP.copilot, 'copilot');
  assert.equal(COBY_ALIAS_MAP.gh, 'copilot');
  assert.equal(COBY_ALIAS_MAP.chat, 'copilot');
});

test('STORE_CATALOG prices strictly match COBY_SKILL_MAP and FEATURE_PRICES', () => {
  for (const item of STORE_CATALOG) {
    if (!item.skillId) continue;
    if (isAppFeatureItemId(item.skillId)) {
      assert.equal(
        item.price,
        FEATURE_PRICES[item.skillId],
        `Catalog price mismatch for feature ${item.skillId}`
      );
    } else {
      assert.equal(
        item.price,
        COBY_SKILL_MAP[item.skillId].price,
        `Catalog price mismatch for skill ${item.skillId}`
      );
    }
  }
  assert.ok(STORE_CATALOG.some((c) => c.skillId === 'releases'));
  assert.ok(STORE_CATALOG.some((c) => c.skillId === 'plugins'));
});
