import { decodeState, DEFAULTS } from '../../tools/micro-gfx/state.js';

// Only the public Micro GFX embed needs a server-side screenshot.
// Keep these dimensions in sync with MicroGfx.formats (test-micro-gfx.mjs).
export const MICRO_GFX = {
  url: 'https://whykusanagi.xyz/tools/micro-gfx/index.html?embed=1',
  ready: 'body[data-gfx-ready]',
  defaultSize: 'card',
  sizes: {
    card:     { width: 1200, height: 630  },
    banner:   { width: 1500, height: 500  },
    poster:   { width: 1080, height: 1350 },
    portrait: { width: 1080, height: 1920 },
    square:   { width: 1080, height: 1080 },
  },
};

function json(body, status) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

// Use the same bounded inputs as the editor. A slug from YAP gets a stable
// numeric seed instead of a random pattern on every cold render.
function renderParams(query) {
  const state = decodeState(query, Object.keys(MICRO_GFX.sizes), ['magenta', 'violet', 'mono', 'void']);
  const raw = query.get('seed');
  if (raw && state.seed === undefined) {
    let seed = 0;
    for (const c of raw) seed = (Math.imul(seed, 31) + c.codePointAt(0)) >>> 0;
    state.seed = seed;
  }
  const params = new URLSearchParams({ format: state.format ?? MICRO_GFX.defaultSize });
  for (const [key, value] of Object.entries(state)) {
    if (value !== DEFAULTS[key]) params.set(key, key === 'nsfw' ? '1' : String(value));
  }
  params.sort();
  return params;
}

export async function handleMicroGfx(request, env, ctx) {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return new Response(null, { status: 405, headers: { Allow: 'GET, HEAD' } });
  }
  const url = new URL(request.url);
  if (url.search.length > 4096) return json({ error: 'Query too long' }, 414);
  const format = url.searchParams.get('format') ?? MICRO_GFX.defaultSize;
  if (!Object.hasOwn(MICRO_GFX.sizes, format)) {
    return json({ error: 'Unknown format', supported: Object.keys(MICRO_GFX.sizes) }, 400);
  }

  const params = renderParams(url.searchParams);
  const cache = caches.default;
  // Keep existing YAP cache entries warm while normalizing the embed seed.
  const cacheParams = new URLSearchParams(params);
  const slug = url.searchParams.get('seed');
  if (/^[a-z0-9]+(-[a-z0-9]+)+$/.test(slug) && slug.length <= 128) cacheParams.set('seed', slug);
  const cacheKey = new Request(`${url.origin}/api/micro-gfx?${cacheParams}`);
  const hit = await cache.match(cacheKey);
  if (request.method === 'HEAD') {
    return new Response(null, { headers: hit?.headers ?? { 'Content-Type': 'image/png', 'Cache-Control': 'no-store' } });
  }
  if (hit) return hit;

  // Only cache misses spend Browser Run time. Keep enough room for a cold
  // YAP archive (25 cards) and bound bursts from many different clients.
  if (!env.BROWSER || !env.GFX_CLIENT_LIMIT || !env.GFX_RENDER_LIMIT) {
    return json({ error: 'Rendering is not configured' }, 503);
  }
  const key = request.headers.get('CF-Connecting-IP') || 'unknown';
  if (!(await env.GFX_CLIENT_LIMIT.limit({ key })).success ||
      !(await env.GFX_RENDER_LIMIT.limit({ key: 'micro-gfx' })).success) {
    return new Response(null, { status: 429, headers: { 'Retry-After': '60', 'Cache-Control': 'no-store' } });
  }
  const viewport = MICRO_GFX.sizes[format];
  const target = new URL(MICRO_GFX.url);
  for (const [k, v] of params) target.searchParams.set(k, v);

  // quickAction("screenshot", ...) takes the same options as the REST
  // /screenshot endpoint and returns a Response whose body is the image.
  let rendered;
  try {
    rendered = await env.BROWSER.quickAction('screenshot', {
      url: target.toString(),
      viewport,
      // Wait for the embed to finish loading its assets before capturing.
      waitForSelector: { selector: MICRO_GFX.ready, timeout: 55000 },
      screenshotOptions: { type: 'png' },
      gotoOptions: { waitUntil: 'domcontentloaded', timeout: 55000 },
    });
  } catch (err) {
    console.error('Browser Rendering failed', err?.name);
    return json({ error: 'Render failed' }, 502);
  }

  if (!rendered.ok) {
    console.error('Browser Rendering failed:', rendered.status);
    return json({ error: 'Render failed', status: rendered.status }, 502);
  }

  const response = new Response(rendered.body, {
    headers: {
      'Content-Type': 'image/png',
      'Content-Disposition': `inline; filename="micro-gfx-${format}.png"`,
      'Cache-Control': 'public, max-age=2592000',
    },
  });

  ctx.waitUntil(cache.put(cacheKey, response.clone()));
  return response;
}
