// Only called after the Studio middleware authenticates the request.
// The public API cannot select an R2 key, revision or byte range.
const filters = ['model', 'vibe', 'outfit', 'variant', 'expression', 'pose', 'crop'];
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
  for (const [key, value] of params) {
    if (params.getAll(key).length !== 1) return invalid();
    if (key === 'limit' || key === 'offset') continue;
    if (!filters.includes(key) || !catalog.facets[key].includes(value)) return invalid();
    conditions.push([key, value]);
  }
  const limit = Number(params.get('limit') ?? 12),
    offset = Number(params.get('offset') ?? 0);
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 48 || !Number.isSafeInteger(offset) || offset < 0)
    return invalid();
  const items = [];
  let skipped = 0;
  for (const vibe of params.has('vibe') ? [params.get('vibe')] : catalog.facets.vibe) {
    const part = await bucket.get(prefix + 'search/' + vibe + '.json');
    if (!part) return unavailable();
    for (const row of await part.json()) {
      if (!conditions.every(([field, value]) => row[field] === value)) continue;
      if (skipped++ < offset) continue;
      if (items.length === limit)
        return Response.json({ revision: catalog.revision, items, next: offset + limit });
      items.push(row);
    }
  }
  return Response.json({ revision: catalog.revision, items, next: null });
}

export async function serveArt(request, bucket, path) {
  if (!bucket) return unavailable();
  if (limited(request)) return new Response(null, { status: 429, headers: { 'Retry-After': '60' } });
  if (path.startsWith('posts/')) return servePost(bucket, path);
  const image = /^(original|preview)\/art-([a-f0-9]{64})$/.exec(path);
  if (!image && !['contract', 'catalog', 'manifest', 'search'].includes(path)) return missing();
  const pointer = await bucket.get('catalog/current.json');
  if (!pointer) return unavailable();
  const catalog = await pointer.json();
  const prefix = 'catalog/' + catalog.revision + '/';
  if (path === 'catalog') return Response.json(catalog);
  if (path === 'search') return search(bucket, prefix, catalog, new URL(request.url).searchParams);
  if (!image) {
    const compressed = path === 'manifest';
    const file = await bucket.get(prefix + (compressed ? 'manifest.json.gz' : 'contract.json'));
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
    headers: { 'Content-Type': preview ? 'image/webp' : type, 'Content-Length': String(length) },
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
