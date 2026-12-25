// Read the exporter in place. Publish only allowlisted metadata and verified WebPs.
// npm run post-sync -- validate|publish <export root>. Keep the previous pointer
// active until every pack and the new catalog have been read back successfully.
import { readFile, realpath } from 'node:fs/promises';
import { join, relative, isAbsolute } from 'node:path';
import { createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import sharp from 'sharp';
import { readWardrobe } from './studio-wardrobe.mjs';
import { retainPosts } from './studio-supplements.mjs';
import { studioStorage } from './studio-storage.mjs';

const [mode, root] = process.argv.slice(2);
if (!root || !['validate', 'publish'].includes(mode))
  throw Error('Expected validate|publish and an export root');
const base = await realpath(root);
const publish = mode === 'publish';
const { object, upload } = studioStorage(publish);
const pointer = 'posts/current.json';
const prior = publish ? await object(pointer, null, true) : null;
const previous = prior ? JSON.parse(prior) : { refs: {} };
const hash = (b) => createHash('sha256').update(b).digest('hex');
async function read(key) {
  const path = await realpath(join(base, key)),
    rel = relative(base, path);
  if (rel.startsWith('..') || isAbsolute(rel)) throw Error('Invalid asset path');
  return readFile(path);
}
const wardrobe = await readWardrobe();
const models = {},
  refs = {},
  sources = new Map();
const pick = (row, names) => Object.fromEntries(names.split(' ').map((k) => [k, row[k]]));
let batch = [],
  size = 0,
  uploaded = 0;
async function flush() {
  if (!size) return;
  const bytes = Buffer.concat(batch.flatMap((x) => [x.preview, x.full])),
    pack = hash(bytes);
  if (publish) {
    const key = 'posts/packs/' + pack;
    const exists = await object(key, null, true);
    if (!exists?.equals(bytes)) await upload(key, bytes);
    uploaded += bytes.length;
    console.log('Verified MiB', Math.round(uploaded / 1048576));
  }
  let pos = 0;
  for (const { id, preview, full } of batch) {
    refs[id] = [pack, pos, preview.length, full.length];
    pos += preview.length + full.length;
  }
  batch = [];
  size = 0;
}
for (const model of ['celeste_milltina', 'princess_celeste_chiffon']) {
  const prefix = 'post_assets/' + model + '/';
  const contractKey = prefix + 'contract.json',
    raw = await read(contractKey),
    c = JSON.parse(raw);
  sources.set(contractKey, hash(raw));
  if (c.contract !== 'celeste-post-assets' || c.character !== model || !/^1\.\d+\.\d+$/.test(c.version))
    throw Error('Unsupported post contract');
  async function meta(key) {
    const bytes = await read(prefix + key);
    if (hash(bytes) !== c.files[key]) throw Error('Incomplete export ' + key);
    sources.set(prefix + key, hash(bytes));
    return JSON.parse(bytes);
  }
  const { figures } = await meta('manifest.json'),
    { posts } = await meta('posts.json'),
    engine = await meta('engine.json');
  const ids = new Set(figures.map((f) => f.id));
  if (
    !figures.length ||
    !posts.length ||
    figures.length !== c.figures ||
    posts.length !== c.posts ||
    ids.size !== figures.length ||
    new Set(posts.map((p) => p.id)).size !== posts.length ||
    posts.some((p) => p.figures.some((f) => !ids.has(f.figure)))
  )
    throw Error('Invalid post index');
  const pack = (models[model] = {
    wardrobe: wardrobe?.forPosts(
      model === 'celeste_milltina' ? 'queen' : 'princess',
      figures.flatMap((f) => f.outfits),
    ),
    version: c.version,
    generated: c.generated,
    name: c.name,
    handle: engine.handle,
    palettes: engine.palettes,
    figures: [],
    posts: [],
  });
  for (const [list, kind, key] of [
    [figures, 'figures', 'key'],
    [posts, 'finals', 'final'],
  ]) {
    for (let n = 0; n < list.length; n += 6) {
      const rows = await Promise.all(
        list.slice(n, n + 6).map(async (row) => {
          const file = row[key];
          if (!file.startsWith(prefix + kind + '/') || file.includes('..') || !file.endsWith('.webp'))
            throw Error('Bad asset key');
          const full = await read(file),
            id = hash(full);
          const im = sharp(full, { limitInputPixels: 25000000 }),
            m = await im.metadata();
          if (
            m.format !== 'webp' ||
            m.pages > 1 ||
            full.length > 16000000 ||
            (key === 'key' && (m.width !== row.size[0] || m.height !== row.size[1]))
          )
            throw Error('Unexpected dimensions ' + row.id);
          const preview =
            key === 'key'
              ? await im.resize(160, 192, { fit: 'inside' }).webp({ quality: 72 }).toBuffer()
              : Buffer.alloc(0);
          return { id, preview, full, row };
        }),
      );
      for (const item of rows) {
        const { row, id, preview, full } = item;
        if (key === 'key')
          pack.figures.push({
            ...pick(row, 'id outfit outfits pose pose_name pose_kind face head face_box review xrisk'),
            uses: row.used_by.length,
            key: id,
          });
        else
          pack.posts.push({
            ...pick(
              row,
              'id outfit template palette figures caption alt review xrisk nudity handwritten recipe',
            ),
            final: id,
          });
        if (previous.refs[id]) refs[id] = previous.refs[id];
        if (refs[id] || batch.some((x) => x.id === id)) continue;
        if (size + preview.length + full.length > 16 * 1024 * 1024) await flush();
        batch.push(item);
        size += full.length + preview.length;
      }
    }
  }
  console.log(model, figures.length, posts.length);
}
await flush();
for (const [key, digest] of sources)
  if (hash(await read(key)) !== digest) throw Error('Export changed during sync');
if (publish) await retainPosts(previous, object, models, refs);
const catalog = Buffer.from(JSON.stringify(models)),
  revision = hash(catalog);
if (publish) {
  await upload('posts/' + revision + '.json.gz', gzipSync(catalog));
  const now = await object(pointer, null, true);
  if ((now || '').toString() !== (prior || '').toString()) throw Error('Catalog changed during sync');
  await upload(pointer, Buffer.from(JSON.stringify({ revision, refs })));
}
console.log(mode, revision, Object.keys(refs).length);
