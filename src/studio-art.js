import { expressionAliases, expressionId, ratings } from '../tools/thumbnail-generator/studio/labels.js';

// Only called after the Studio middleware authenticates the request.
// The public API cannot select an R2 key, revision or byte range.
const filters = ['model', 'vibe', 'outfit', 'variant', 'expression', 'pose', 'crop', 'rating'];
const invalid = () => Response.json({ error: 'Invalid search. Check api/contract.' }, { status: 400 });
const missing = () => new Response(null, { status: 404 });
const unavailable = () => new Response('Artwork unavailable', { status: 503 });
const windows = new Map();

// Burst guard per isolate. Keep this bounded even when clients change IPs.
function limited(request) {
  const ip = request.headers.get('CF-Connecting-IP') || 'local';
  const now = Date.now();
  let state = windows.get(ip);
  if (!state || now >= state.until) {
    if (windows.size >= 2048) windows.delete(windows.keys().next().value);
    state = { count: 0, until: now + 60000 };
    windows.set(ip, state);
  }
  return ++state.count > 600;
}

async function search(bucket, prefix, catalog, params) {
  const conditions = [];
  if (!params.has('model') && catalog.ambiguousOutfits?.includes(params.get('outfit')))
    return Response.json(
      { error: 'This outfit alias has multiple meanings. Include model or choose a canonical outfit ID.' },
      { status: 400 },
    );
  for (const [key, raw] of params) {
    const value = key === 'expression' ? expressionId(raw) : raw;
    if (params.getAll(key).length !== 1) return invalid();
    if (key === 'limit' || key === 'offset') continue;
    if (!filters.includes(key)) return invalid();
    if (
      !catalog.facets[key]?.includes(value) &&
      !(key === 'rating' && ratings.includes(value)) &&
      !(key === 'outfit' && catalog.outfitAliases?.includes(value))
    )
      return Response.json(
        { error: 'Unknown ' + key, available: key === 'rating' ? ratings : catalog.facets[key] || [] },
        { status: 400 },
      );
    conditions.push([key, value]);
  }
  const limit = Number(params.get('limit') ?? 12),
    offset = Number(params.get('offset') ?? 0);
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 48 || !Number.isSafeInteger(offset) || offset < 0)
    return invalid();
  if (params.has('rating') && !catalog.facets.rating?.includes(params.get('rating')))
    return Response.json({ revision: catalog.revision, items: [], total: 0, next: null });
  const items = [];
  let skipped = 0;
  for (const vibe of params.has('vibe') ? [params.get('vibe')] : catalog.facets.vibe) {
    const part = await bucket.get(prefix + 'search/' + vibe + '.json');
    if (!part) return unavailable();
    for (const row of await part.json()) {
      if (row.expression) row.expression = expressionId(row.expression);
      if (
        !conditions.every(
          ([field, value]) =>
            row[field] === value || (field === 'outfit' && row.outfitAliases?.includes(value)),
        )
      )
        continue;
      if (skipped++ < offset) continue;
      if (items.length < limit) items.push(row);
    }
  }
  return Response.json({
    revision: catalog.revision,
    items,
    total: skipped,
    next: skipped > offset + limit ? offset + limit : null,
  });
}

export async function serveArt(request, bucket, path) {
  if (!bucket) return unavailable();
  if (limited(request)) return new Response(null, { status: 429, headers: { 'Retry-After': '60' } });
  if (path.startsWith('posts/')) return servePost(bucket, path);
  const image = /^(original|preview)\/art-([a-f0-9]{64})$/.exec(path);
  if (!image && !['contract', 'catalog', 'manifest', 'index', 'search'].includes(path)) return missing();
  const pointer = await bucket.get('catalog/current.json');
  if (!pointer) return unavailable();
  const catalog = await pointer.json();
  const prefix = 'catalog/' + catalog.revision + '/';
  // Normalize read views without rewriting immutable exports or changing art IDs.
  if ((path === 'catalog' || path === 'search') && catalog.facets.expression) {
    catalog.facets.expression = [...new Set(catalog.facets.expression.map(expressionId))].sort();
    catalog.expressionAliases = expressionAliases;
    catalog.expressionLabels = Object.fromEntries(
      Object.entries(catalog.expressionLabels || {}).map(([key, label]) => [expressionId(key), label]),
    );
  }
  if (path === 'catalog') return Response.json({ ...catalog, ratings });
  if (path === 'search') return search(bucket, prefix, catalog, new URL(request.url).searchParams);
  if (!image) {
    const compressed = path === 'manifest' || path === 'index';
    const index = path === 'index' && catalog.compact ? 'index.json.gz' : 'manifest.json.gz';
    const file = await bucket.get(prefix + (compressed ? index : 'contract.json'));
    if (!file) return unavailable();
    return new Response(file.body, {
      headers: { 'Content-Type': 'application/json', ...(compressed ? { 'Content-Encoding': 'gzip' } : {}) },
      encodeBody: 'manual',
    });
  }
  const [, kind, id] = image;
  const shard = await bucket.get(prefix + 'refs/' + id[0] + '.json');
  if (!shard) return missing();
  const ref = (await shard.json())[id];
  if (!ref) return missing();
  const [pack, start, tiny, size, type] = ref;
  const preview = kind === 'preview';
  const offset = preview ? start : start + tiny,
    length = preview ? tiny : size;
  const file = await bucket.get('packs/' + pack, { range: { offset, length } });
  if (!file || file.range?.offset !== offset || file.range?.length !== length) return unavailable();
  return new Response(file.body, {
    headers: {
      'Content-Type': preview ? 'image/webp' : type,
      'Content-Length': String(length),
      ...(!preview && ref[5] ? { 'X-Studio-Head': JSON.stringify(ref[5]) } : {}),
    },
  });
}

// Posts use their own revision pointer. A request can only address an asset
// listed in the current signed-in catalog, never an arbitrary object or range.
async function servePost(bucket, path) {
  const image = /^posts\/(preview|image)\/([a-f0-9]{64})$/.exec(path);
  if (!image && path !== 'posts/catalog') return missing();
  const pointer = await bucket.get('posts/current.json');
  if (!pointer) return unavailable();
  const { revision, refs } = await pointer.json();
  if (!image) {
    const file = await bucket.get('posts/' + revision + '.json.gz');
    if (!file) return unavailable();
    return new Response(file.body, {
      headers: {
        'Content-Type': 'application/json',
        'Content-Encoding': 'gzip',
        'X-Studio-Revision': revision,
      },
      encodeBody: 'manual',
    });
  }
  const ref = refs[image[2]];
  if (!ref) return missing();
  const [pack, start, tiny, size] = ref;
  const preview = image[1] === 'preview',
    offset = preview ? start : start + tiny,
    length = preview ? tiny : size;
  if (!length) return missing();
  const file = await bucket.get('posts/packs/' + pack, { range: { offset, length } });
  if (!file || file.range?.offset !== offset || file.range?.length !== length) return unavailable();
  return new Response(file.body, {
    headers: { 'Content-Type': 'image/webp', 'Content-Length': String(length) },
  });
}
