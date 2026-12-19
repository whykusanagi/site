import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { vibeFile } from '../tools/thumbnail-generator/studio/naming.js';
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

function directory(name, children, reads) {
  const child = (key, options) => {
    assert.equal(options, undefined, 'must never create entries');
    if (!Object.hasOwn(children, key)) throw new DOMException(key, 'NotFoundError');
    return children[key];
  };
  return {
    name,
    kind: 'directory',
    async *values() {
      reads.push(name + '/*');
      yield* Object.values(children);
    },
    getDirectoryHandle: child,
    async getFileHandle(key, options) {
      const file = child(key, options);
      return {
        getFile: async () => {
          reads.push(name + '/' + key);
          return file;
        },
      };
    },
  };
}

test('opening a Unity model reads only its index, then resolves individual stills on demand', async () => {
  const reads = [];
  const [index, file] = fixture('queen', 'Gown', 'smile');
  const outfit = directory('Gown', { [file.name]: file }, reads);
  const model = directory(
    'queen',
    {
      'index.json': index,
      hype: directory('hype', { Gown: outfit }, reads),
    },
    reads,
  );
  const { rows, errors } = await indexVibes(model);
  assert.deepEqual(errors, []);
  assert.deepEqual(reads, ['queen/index.json']);
  assert.equal(await vibeFile(rows[0]), file);
  assert.deepEqual(reads, ['queen/index.json', 'Gown/' + file.name]);
  file.size--;
  await assert.rejects(vibeFile(rows[0]), /missing or changed/);
  const data = JSON.parse(await index.text());
  data.items[0].bytes = file.size;
  data.items.push({ ...data.items[0], key: 'vibes/queen/hype/../stand_01__smile.webp' });
  index.text = async () => JSON.stringify(data);
  const refreshed = await indexVibes(model);
  assert.equal(refreshed.errors.length, 1);
  assert.equal(refreshed.rows.length, 1);
  assert.equal(await vibeFile(refreshed.rows[0]), file);
});

test('shared labels and both model indexes load without visiting render folders or sheets', async () => {
  const reads = [];
  const first = directory('first', { 'index.json': fixture('first', 'Gown', 'smile')[0] }, reads);
  const second = directory('second', { 'index.json': fixture('second', 'Dress', 'joy')[0] }, reads);
  const vibes = directory('vibes', { first, second }, reads);
  const root = directory(
    'root',
    { vibes, 'vibes.json': config(), sheets: directory('sheets', {}, reads) },
    reads,
  );
  const { rows } = await indexVibes(root);
  assert.deepEqual(
    rows.map((r) => [r.model, r.outfit]),
    [
      ['queen', 'gala'],
      ['princess', 'gala'],
    ],
  );
  assert.deepEqual(reads, ['root/vibes.json', 'vibes/*', 'first/index.json', 'second/index.json']);
  await assert.rejects(vibeFile(rows[0]), /missing or changed/);
});

test('Studio never falls back to recursive folder upload', async () => {
  const html = await readFile(
    new URL('../tools/thumbnail-generator/studio/index.html', import.meta.url),
    'utf8',
  );
  assert.doesNotMatch(html, /webkitdirectory/i);
});
