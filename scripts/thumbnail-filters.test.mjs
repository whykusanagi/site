import test from 'node:test';
import assert from 'node:assert/strict';
import { filterArtwork } from '../tools/thumbnail-generator/studio/art-filters.js';

const shared = { outfit: 'gala', outfitLabel: 'Gala dress', vibe: 'hype', crop: 'full', expression: 'smile' };
const rows = [
  { ...shared, group: 'Queen' },
  { ...shared, group: 'Queen', expression: 'wink', crop: 'bust' },
  { ...shared, group: 'Queen', outfit: 'winter', outfitLabel: 'Winter', vibe: 'cozy' },
  { ...shared, group: 'Princess', expression: 'joy' },
  { ...shared, group: 'Princess', outfit: 'summer', outfitLabel: 'Summer', vibe: 'cute' },
  { group: 'Legacy art', outfit: 'card', vibe: 'legacy', crop: 'tarot', expression: '' },
  { group: 'Commissioned art', outfit: 'Portrait' },
];

test('each collection limits every menu and clearing collection restores the full set', () => {
  for (const group of ['Queen', 'Princess', 'Legacy art', 'Commissioned art', '']) {
    const { hits, options } = filterArtwork(rows, group, {});
    const expected = rows.filter((row) => !group || row.group === group);
    assert.deepEqual(hits, expected);
    for (const [field, choices] of Object.entries(options)) {
      assert.deepEqual(
        new Set(choices.map(([id]) => id)),
        new Set(expected.map((r) => r[field]).filter(Boolean)),
      );
    }
  }
});

test('switching collection retains shared outfits and releases incompatible selections', () => {
  const { active, hits } = filterArtwork(rows, 'Princess', {
    outfit: 'gala',
    expression: 'smile',
    crop: 'bust',
    vibe: 'hype',
  });
  assert.deepEqual(active, { outfit: 'gala', vibe: 'hype' });
  assert.deepEqual(hits, [rows[3]]);
  assert.deepEqual(filterArtwork(rows, 'Legacy art', active).active, {});
  assert.deepEqual(filterArtwork(rows, 'Queen', { outfit: 'summer' }).active, {});
});

test('each menu allows changing its own choice within the other selected filters', () => {
  const { hits, options } = filterArtwork(rows, 'Queen', { outfit: 'gala', crop: 'full' });
  assert.deepEqual(hits, [rows[0]]);
  assert.deepEqual(options.outfit, [
    ['gala', 'Gala dress'],
    ['winter', 'Winter'],
  ]);
  assert.deepEqual(options.crop, [
    ['bust', 'bust'],
    ['full', 'full'],
  ]);
  assert.deepEqual(options.expression, [['smile', 'smile']]);
  assert.deepEqual(options.vibe, [['hype', 'hype']]);
});

test('search and saved views narrow menus without losing an active outfit on zero hits', () => {
  const { hits, options } = filterArtwork(rows, 'Queen', {}, (row) => row.vibe === 'cozy');
  assert.deepEqual(hits, [rows[2]]);
  assert.deepEqual(options.outfit, [['winter', 'Winter']]);
  const empty = filterArtwork(rows, 'Queen', { outfit: 'gala' }, () => false);
  assert.deepEqual(empty.hits, []);
  assert.deepEqual(empty.options.outfit, [['gala', 'Gala dress']]);
  assert.deepEqual(empty.active, { outfit: 'gala' });
});
