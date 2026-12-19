import test from 'node:test';
import assert from 'node:assert/strict';
import { indexVibes } from '../tools/thumbnail-generator/studio/api.js';

const json = (path, content) => ({
  name: path.split('/').at(-1),
  webkitRelativePath: 'root/' + path,
  size: 1024,
  text: async () => JSON.stringify(content),
});
const registry = {
  version: 'thumbnail-vibes/1',
  models: {
    queen: { label: 'Queen', folder: 'first' },
    princess: { label: 'Princess', folder: 'second' },
  },
  outfits: {
    gala: {
      label: 'Gala',
      variants: { base: { queen: 'Gown', princess: 'Dress' }, winter: { princess: 'Frost' } },
    },
  },
  expressions: { happy: { queen: 'smile', princess: 'joy' } },
};
const config = (data = registry) => json('vibes.json', data);
function fixture(model, outfit, face, crop = 'full', patch = {}) {
  const pose = 'stand_01';
  const key =
    'vibes/' +
    model +
    '/hype/' +
    outfit +
    '/' +
    pose +
    '__' +
    face +
    (crop === 'bust' ? '__bust' : '') +
    '.webp';
  const item = { key, pose, face, outfit, crop, bytes: 2048, vibe: 'hype', ...patch };
  const index = json('vibes/' + model + '/index.json', {
    character: model,
    items: [item],
    vibes: [{ id: 'hype', words: 'excited' }],
  });
  return [index, { webkitRelativePath: 'root/' + key, name: key.split('/').at(-1), size: 2048 }];
}

test('folder indexing resolves both model names without opening any WebPs', async () => {
  const { rows, errors } = await indexVibes([
    config(),
    ...fixture('first', 'Gown', 'smile'),
    ...fixture('second', 'Frost', 'joy', 'bust'),
  ]);
  assert.deepEqual(errors, []);
  assert.deepEqual(
    rows.map((r) => [r.group, r.outfit, r.variant, r.expression, r.crop, r.words]),
    [
      ['Queen', 'gala', 'base', 'happy', 'full', 'excited'],
      ['Princess', 'gala', 'winter', 'happy', 'bust', 'excited'],
    ],
  );
});

test('new IDs load from data alone and never cross model boundaries', async () => {
  const next = structuredClone(registry);
  next.outfits.summer = { label: 'Summer', variants: { base: { queen: 'Sun' } } };
  next.expressions.laugh = { queen: 'giggle' };
  const { rows, errors } = await indexVibes([
    config(next),
    ...fixture('first', 'Sun', 'giggle'),
    ...fixture('second', 'Sun', 'giggle'),
  ]);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].outfit, 'summer');
  assert.equal(rows[0].expression, 'laugh');
  assert.equal(errors.length, 1);
});

test('missing, truncated, mismatched and unsafe rows are skipped', async () => {
  for (const patch of [
    { bytes: 1 },
    { key: 'https://example.com/asset.webp' },
    { pose: '../test' },
    { crop: 'bust' },
    { key: 'vibes/first/hype/../stand_01__smile.webp' },
  ]) {
    const result = await indexVibes([config(), ...fixture('first', 'Gown', 'smile', 'full', patch)]);
    assert.equal(result.rows.length, 0);
    assert.equal(result.errors.length, 1);
  }
  const [index] = fixture('first', 'Gown', 'smile');
  assert.equal((await indexVibes([config(), index])).errors.length, 1);
});

test('registry errors are explicit and folder-only imports keep original names', async () => {
  await assert.rejects(indexVibes([config(), config()]), /one vibes/);
  await assert.rejects(indexVibes([config({ ...registry, version: '2' })]), /thumbnail-vibes/);
  const ambiguous = structuredClone(registry);
  ambiguous.expressions.smile = { queen: 'smile' };
  await assert.rejects(indexVibes([config(ambiguous)]), /Ambiguous/);
  const noConfig = await indexVibes(fixture('princess_chiffon', 'Dress', 'smile'));
  assert.equal(noConfig.registered, false);
  assert.equal(noConfig.rows[0].outfit, 'Dress');
  assert.equal(noConfig.rows[0].group, 'Princess');
});
