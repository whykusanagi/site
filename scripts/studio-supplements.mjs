// The Unity export does not own standalone shoots. Keep their current rows and
// pack references when rebuilding either catalog, in the same selection order.
import { createHash } from 'node:crypto';
import { gunzipSync } from 'node:zlib';

export async function retainThumbnails(previous, object, rows) {
  if (!previous?.counts?.kuroki) return;
  const data = await object('catalog/' + previous.revision + '/manifest.json.gz');
  const saved = JSON.parse(gunzipSync(data)).filter((row) => row.model === 'kuroki');
  if (saved.length !== previous.counts.kuroki || rows.some((row) => row.model === 'kuroki'))
    throw Error('Inconsistent standalone thumbnail collection');
  rows.push(...saved);
}

export async function retainPosts(previous, object, models, refs) {
  if (!previous.revision) return;
  if (!/^[a-f0-9]{64}$/.test(previous.revision)) throw Error('Invalid post revision');
  const data = gunzipSync(await object('posts/' + previous.revision + '.json.gz'));
  if (createHash('sha256').update(data).digest('hex') !== previous.revision)
    throw Error('Post catalog integrity check failed');
  const { kuroki } = JSON.parse(data);
  if (!kuroki) return;
  const ids = [...kuroki.figures.map((f) => f.key), ...kuroki.posts.map((p) => p.final)];
  for (const id of ids) {
    if (!/^[a-f0-9]{64}$/.test(id) || !previous.refs[id])
      throw Error('Missing standalone post artwork');
    refs[id] = previous.refs[id];
  }
  models.kuroki = kuroki;
}
