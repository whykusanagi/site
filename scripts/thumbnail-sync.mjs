// Publisher runs on a machine with read access to Unity's export directory.
// Keep state outside the website. Only validated image bytes and catalog data go to R2.
import { createHash } from 'node:crypto';
import { readWardrobe } from './studio-wardrobe.mjs';
import { retainThumbnails } from './studio-supplements.mjs';
import { studioStorage } from './studio-storage.mjs';
import { homedir } from 'node:os';
import { constants } from 'node:fs';
import { dirname, basename, join, relative, isAbsolute } from 'node:path';
import { readFile, writeFile, rename, realpath } from 'node:fs/promises';
import sharp from 'sharp';
import { indexVibes } from '../tools/thumbnail-generator/studio/naming.js';

const [mode, root] = process.argv.slice(2);
if (!root || !['validate', 'plan', 'publish', 'stage'].includes(mode))
  throw Error('Usage: thumbnail-sync validate|plan|stage|publish <Unity export root>');
const staging = ['stage', 'publish'].includes(mode);
const config = process.env.THUMBNAIL_ART_CONFIG || join(homedir(), '.config', 'whykusanagi', 'thumbnail-art');
const state = join(config, 'packs-v1.json');
const hash = (bytes) => createHash('sha256').update(bytes).digest('hex');
const json = async (path) => JSON.parse(await readFile(path, 'utf8'));
const packLimit = 16 * 1024 * 1024;
const { endpoint, object, upload } = studioStorage(mode !== 'validate');
const prior = endpoint ? await object('catalog/current.json', null, true) : null;
const previous = prior ? JSON.parse(prior) : null;
const cache = await json(state).catch((e) => {
  if (e.code === 'ENOENT') return {};
  throw e;
});
const publishedIds = new Set();
// Only checkpoint locally built pack offsets. Remote catalog entries remain
// in memory and are loaded afresh for each sync, including on resume.
const localRefs = cache.endpoint === endpoint ? cache.refs : {};
const refs = { ...localRefs };
// Rehydrate the last release on a new workstation. A missing pack must be rebuilt.
if (endpoint) {
  if (previous) {
    if (!/^[0-9a-f]{64}$/.test(previous.revision)) throw Error('Invalid current catalog');
    for (const digit of '0123456789abcdef') {
      const shard = await object('catalog/' + previous.revision + '/refs/' + digit + '.json', null, true);
      if (shard) {
        const priorRefs = JSON.parse(shard);
        for (const [digest, ref] of Object.entries(priorRefs)) {
          if (
            !/^[a-f0-9]{64}$/.test(digest) ||
            digest[0] !== digit ||
            !Array.isArray(ref) ||
            ![5, 6].includes(ref.length) ||
            (ref.length === 6 &&
              (!Array.isArray(ref[5]) || ref[5].length !== 2 || !ref[5].every(Number.isFinite))) ||
            !/^[a-f0-9]{64}$/.test(ref[0]) ||
            !ref.slice(1, 4).every((n) => Number.isSafeInteger(n) && n >= 0) ||
            !ref[2] ||
            !ref[3] ||
            !['image/png', 'image/webp'].includes(ref[4])
          )
            throw Error('Invalid remote artwork reference');
          publishedIds.add(digest);
          refs[digest] = ref;
        }
      }
    }
  }
  const stored = new Map();
  let cursor = '';
  do {
    const listing = JSON.parse(
      await object(
        '?prefix=packs%2F&per_page=1000' + (cursor ? '&cursor=' + encodeURIComponent(cursor) : ''),
      ),
    );
    for (const item of listing.result) stored.set(item.key, Number(item.size));
    cursor = listing.result_info?.cursor;
  } while (cursor);
  for (const [id, [pack, offset, preview, bytes]] of Object.entries(refs)) {
    if (!(stored.get('packs/' + pack) >= offset + preview + bytes)) delete refs[id];
  }
}
const legacy = await json(join(config, 'legacy.json'));
const base = await realpath(root);
async function local(key) {
  const path = await realpath(join(base, key)),
    rel = relative(base, path);
  if (rel.startsWith('..') || isAbsolute(rel)) throw Error('Outside export directory');
  return path;
}
const sources = [];
const readIndex = async (name) => {
  const path = await local(name);
  const content = await readFile(path, 'utf8');
  sources.push({ path, content });
  return {
    name: name.split('/').at(-1),
    webkitRelativePath: name,
    size: Buffer.byteLength(content),
    text: async () => content,
  };
};
const configFile = await readIndex('vibes.json');
const registry = JSON.parse(await configFile.text());
const indexes = [configFile];
const sizes = new Map();
for (const { folder } of Object.values(registry.models)) {
  if (!/^[a-z0-9_-]+$/.test(folder)) throw Error('Invalid model folder');
  const file = await readIndex('vibes/' + folder + '/index.json');
  indexes.push(file);
  for (const item of JSON.parse(await file.text()).items) {
    sizes.set(item.key, item.bytes);
    indexes.push({ name: 'still.webp', webkitRelativePath: item.key, size: item.bytes });
  }
}
const { rows, errors } = await indexVibes(indexes, await readWardrobe());
if (errors.length || !rows.length)
  throw Error('Fix export or registry: ' + JSON.stringify(errors.slice(0, 3)));
for (const { file, label, category } of legacy) {
  if (
    !/^(?:(?:headshots|tarot_cards)\/)?[a-zA-Z0-9_-]+\.png$/.test(file) ||
    !label ||
    !['illustration', 'headshot', 'tarot'].includes(category)
  )
    throw Error('Invalid legacy entry');
  rows.push({
    key: 'legacy/' + file,
    group: 'Legacy art',
    model: 'legacy',
    title: label,
    rating: 'unreviewed',
    variant: 'base',
    crop: category,
    vibe: 'legacy',
    pose: category,
    expression: '',
    words: label,
  });
}
if (new Set(rows.map((x) => x.key)).size !== rows.length) throw Error('Duplicate source');
const parents = new Map();
async function original(row) {
  if (row.model === 'legacy') {
    const url = 'https://s3.whykusanagi.xyz/tools/thumbnail-generator/assets/characters/' + row.key.slice(7);
    const res = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(45000) });
    if (
      !res.ok ||
      !res.headers.get('content-type')?.startsWith('image/png') ||
      Number(res.headers.get('content-length')) > 41943040
    )
      throw Error('Legacy artwork unavailable: ' + row.outfit);
    return Buffer.from(await res.arrayBuffer());
  }
  const parent = dirname(row.key);
  if (!parents.has(parent)) parents.set(parent, local(parent));
  const path = join(await parents.get(parent), basename(row.key));
  const data = await readFile(path, { flag: constants.O_RDONLY | (constants.O_NOFOLLOW || 0) });
  if (data.length !== sizes.get(row.key)) throw Error('Incomplete: ' + row.key);
  return data;
}
const inflight = [];
let checkpoint = Promise.resolve();
let pending = [],
  packSize = 0,
  changed = 0,
  processed = 0,
  previews = 0;
async function flush() {
  if (!pending.length) return;
  const group = pending;
  pending = [];
  packSize = 0;
  const task = putGroup(group);
  task.catch(() => {});
  inflight.push(task);
  if (inflight.length >= 4) await inflight.shift();
}
async function putGroup(group) {
  const pack = Buffer.concat(group.flatMap((x) => [x.preview, x.bytes]));
  const digest = hash(pack);
  await upload('packs/' + digest, pack);
  let start = 0;
  for (const { id, preview, bytes, mime } of group) {
    localRefs[id] = [digest, start, preview.length, bytes.length, mime];
    refs[id] = localRefs[id];
    start += preview.length + bytes.length;
  }
  checkpoint = checkpoint.then(async () => {
    await writeFile(state + '.next', JSON.stringify({ endpoint, refs: localRefs }), { mode: 0o600 });
    await rename(state + '.next', state);
  });
  await checkpoint;
  console.log('Verified', processed, 'of', rows.length, '· new images', changed);
}
const seen = new Set();
const manifest = [];
for (let i = 0; i < rows.length; i += 16) {
  const batch = await Promise.all(
    rows.slice(i, i + 16).map(async (row) => {
      const bytes = await original(row);
      if (!bytes.length || bytes.length > 41943040) throw Error('Image too large or empty: ' + row.key);
      const id = hash(bytes);
      if (refs[id] || seen.has(id)) return { id, row };
      const image = sharp(bytes, { limitInputPixels: 50000000, failOn: 'warning' });
      const info = await image.metadata();
      if (!['png', 'webp'].includes(info.format) || info.pages > 1) throw Error('Invalid format: ' + row.key);
      const preview = staging
        ? await image
            .resize(240, 240, { fit: 'inside', withoutEnlargement: true })
            .webp({ quality: 78, effort: 2 })
            .toBuffer()
        : null;
      return { id, row, bytes, preview, mime: 'image/' + info.format };
    }),
  );
  for (const item of batch) {
    const { id, row, bytes, preview } = item;
    const { key, openFile, file, ...metadata } = row;
    manifest.push({ ...metadata, id: 'art-' + id });
    if (!seen.has(id) && !refs[id]) {
      changed++;
      if (preview) {
        if (packSize + bytes.length + preview.length > packLimit) await flush();
        packSize += bytes.length + preview.length;
        previews += preview.length;
        pending.push(item);
      }
    }
    seen.add(id);
    processed++;
  }
}
await flush();
await Promise.all(inflight);
if (mode === 'publish' || mode === 'plan') await retainThumbnails(previous, object, manifest);
console.log({ mode, entries: manifest.length, distinct: seen.size, changed, previews });
if (mode === 'publish' || mode === 'plan') {
  if (mode === 'plan') {
    const counts = {};
    for (const item of manifest) counts[item.model] = (counts[item.model] || 0) + 1;
    console.log('Published counts', previous?.counts ?? {}, 'Next counts', counts);
  } else {
    for (const { path, content } of sources)
      if ((await readFile(path, 'utf8')) !== content)
        throw Error('Export changed during sync. Retry after it finishes.');
    await publish();
  }
}

async function publish() {
  const { catalogFiles } = await import('./studio-catalog.mjs');
  const { revision, files, summary } = catalogFiles(manifest, refs, publishedIds);
  if (previous?.revision === revision) {
    console.log('Catalog unchanged', revision);
    return;
  }
  if (
    previous &&
    Object.entries(previous.counts).some(([model, count]) => (summary.counts[model] ?? 0) < count)
  )
    throw Error('Catalog would shrink. Check the completed exports before publishing.');
  const prefix = 'catalog/' + revision + '/';
  files.set('summary.json', Buffer.from(JSON.stringify(summary)));
  const queue = Array.from(files);
  await Promise.all(
    Array.from({ length: 4 }, async () => {
      while (queue.length) {
        const [key, data] = queue.shift();
        await upload(prefix + key, data);
      }
    }),
  );
  const current = await object('catalog/current.json', null, true);
  if (current?.toString() !== prior?.toString()) throw Error('Catalog changed while syncing. Run again.');
  await upload(
    'catalog/current.json',
    Buffer.from(JSON.stringify({ ...summary, previous: previous?.revision })),
  );
  console.log('Published', revision, summary.counts);
}
