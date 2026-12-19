// Publisher runs on a machine with read access to Unity's export directory.
// Keep state outside the website. Only validated image bytes and catalog data go to R2.
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { homedir } from 'node:os';
import { constants } from 'node:fs';
import { dirname, basename, join, resolve, relative, isAbsolute } from 'node:path';
import { readFile, writeFile, rename, realpath } from 'node:fs/promises';
import { setTimeout as pause } from 'node:timers/promises';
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
const wrangler = (...args) =>
  JSON.parse(
    execFileSync(process.execPath, [resolve('node_modules/wrangler/bin/wrangler.js'), ...args, '--json'], {
      encoding: 'utf8',
    }),
  );
const bucket = 'whykusanagi-thumbnail-studio';
let endpoint, token;
if (mode !== 'validate') {
  const accounts = wrangler('whoami').accounts;
  const account = process.env.CLOUDFLARE_ACCOUNT_ID || (accounts.length === 1 && accounts[0].id);
  if (!account) throw Error('Select the publishing account');
  token = wrangler('auth', 'token').token;
  endpoint =
    'https://api.cloudflare.com/client/v4/accounts/' + account + '/r2/buckets/' + bucket + '/objects/';
}
async function object(key, body, optional = false) {
  for (let attempt = 0; ; attempt++) {
    try {
      const url = key.startsWith('?') ? endpoint.slice(0, -1) + key : endpoint + key;
      const res = await fetch(url, {
        method: body ? 'PUT' : 'GET',
        body,
        redirect: 'error',
        signal: AbortSignal.timeout(120000),
        headers: {
          Authorization: 'Bearer ' + token,
          'Content-Type': key.endsWith('.json') ? 'application/json' : 'application/octet-stream',
        },
      });
      if (optional && res.status === 404) return null;
      if (!res.ok) throw Error('R2 ' + (body ? 'write' : 'read') + ' ' + key + ' HTTP ' + res.status);
      return Buffer.from(await res.arrayBuffer());
    } catch (e) {
      if (attempt === 4) throw e;
      console.warn(e.message, 'retrying');
      await pause(1500 * 2 ** attempt);
    }
  }
}
async function upload(key, data) {
  await object(key, data);
  const read = await object(key);
  if (!read.equals(data)) throw Error('Verification failed for ' + key);
}
const prior = endpoint ? await object('catalog/current.json', null, true) : null;
const previous = prior ? JSON.parse(prior) : null;
const cache = await json(state).catch((e) => {
  if (e.code === 'ENOENT') return {};
  throw e;
});
const publishedIds = new Set();
const refs = cache.endpoint === endpoint ? cache.refs : {};
// Rehydrate the last release on a new workstation. A missing pack must be rebuilt.
if (endpoint) {
  if (previous) {
    if (!/^[0-9a-f]{64}$/.test(previous.revision)) throw Error('Invalid current catalog');
    for (const digit of '0123456789abcdef') {
      const shard = await object('catalog/' + previous.revision + '/refs/' + digit + '.json', null, true);
      if (shard) {
        const priorRefs = JSON.parse(shard);
        for (const digest of Object.keys(priorRefs)) publishedIds.add(digest);
        Object.assign(refs, priorRefs);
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
const { rows, errors } = await indexVibes(indexes);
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
    outfit: file.split('/').at(-1).slice(0, -4).replaceAll('_', '-').toLowerCase(),
    outfitLabel: label,
    variant: 'base',
    crop: category,
    vibe: 'legacy',
    pose: category,
    expression: category === 'headshot' ? label.toLowerCase() : '',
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
    refs[id] = [digest, start, preview.length, bytes.length, mime];
    start += preview.length + bytes.length;
  }
  checkpoint = checkpoint.then(async () => {
    await writeFile(state + '.next', JSON.stringify({ endpoint, refs }), { mode: 0o600 });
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
