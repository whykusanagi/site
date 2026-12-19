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

export async function handleMicroGfx(request, env, ctx) {
  if (!env.BROWSER) {
    return json({ error: 'Rendering is not configured' }, 503);
  }

  const url = new URL(request.url);
  const params = new URLSearchParams(url.search);

  // A refresh must bypass both the edge cache and the browser screenshot cache.
  const bust = params.has('nocache');
  params.delete('nocache');
  params.sort(); // canonical key: callers passing params in any order share an entry
  const cache = caches.default;
  const cacheKey = new Request(`${url.origin}/api/micro-gfx?${params}`);
  if (!bust) {
    const hit = await cache.match(cacheKey);
    if (hit) return hit;
  }

  const size = params.get('format') || MICRO_GFX.defaultSize;
  // Only named formats from the table may select a viewport.
  const viewport = Object.hasOwn(MICRO_GFX.sizes, size) ? MICRO_GFX.sizes[size] : undefined;
  if (!viewport) {
    return json({
      error: 'Unknown format',
      supported: Object.keys(MICRO_GFX.sizes),
    }, 400);
  }

  // Keep embed=1 first. The page and the viewport lookup both use the
  // first occurrence of a key, including when callers provide duplicates.
  const target = new URL(MICRO_GFX.url);
  for (const [k, v] of params) target.searchParams.append(k, v);

  if (bust) {
    target.searchParams.set('_cb', Date.now().toString(36) + Math.random().toString(36).slice(2, 8));
  }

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
    console.error('Browser Rendering binding threw:', err?.stack || err);
    return json({ error: 'Render failed', detail: String(err) }, 502);
  }

  if (!rendered.ok) {
    // Body may be JSON or text depending on where it failed; log verbatim.
    console.error('Browser Rendering failed:', rendered.status, await rendered.clone().text());
    return json({ error: 'Render failed', status: rendered.status }, 502);
  }

  const response = new Response(rendered.body, {
    headers: {
      'Content-Type': 'image/png',
      'Content-Disposition': `inline; filename="micro-gfx-${size}.png"`,
      // Keep previews fast for social crawlers, but never cache a forced refresh.
      'Cache-Control': bust ? 'no-store' : 'public, max-age=2592000',
    },
  });

  if (!bust) {
    ctx.waitUntil(cache.put(cacheKey, response.clone()));
  }
  return response;
}
