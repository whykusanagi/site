// Exercise the Worker router without network access or Cloudflare credentials.
// Run with node --test scripts/worker.test.mjs or as part of npm test.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import worker from '../src/index.js';

const api = (path, init) => new Request('https://whykusanagi.xyz/api/' + path, init);

test('chat is absent from the Worker, Pages and binding configuration', async t => {
  const upstream = t.mock.method(globalThis, 'fetch', async () => new Response());
  for (const method of ['GET', 'POST', 'OPTIONS']) {
    const response = await worker.fetch(api('chat', { method }), {});
    assert.equal(response.status, 404);
    assert.deepEqual(await response.json(), { error: 'Not found' });
  }
  assert.equal(upstream.mock.callCount(), 0);
  assert.equal(existsSync('functions/api/chat.js'), false);
  assert.doesNotMatch(readFileSync('wrangler.toml', 'utf8'), /CHAT_RATE_LIMITER|CELESTE_AGENT_/);
});

test('health describes the API Worker without requiring or reporting credentials', async () => {
  const response = await worker.fetch(api('health'), {});
  assert.equal(response.status, 200);
  const { timestamp, ...health } = await response.json();
  assert.ok(Number.isFinite(timestamp));
  assert.deepEqual(health, { status: 'ok', service: 'whykusanagi-worker' });
});

test('countdown routes still serve presets and generate countdown links', async t => {
  t.mock.method(globalThis, 'fetch', async input => {
    const file = new URL(input).pathname.split('/').pop();
    return Response.json(file === 'themes.json' ? { neon: {} } : {});
  });
  const presets = await worker.fetch(api('countdown/presets'), {});
  assert.equal(presets.status, 200);
  assert.deepEqual((await presets.json()).themes, { neon: {} });

  const link = await worker.fetch(api('countdown/generate', {
    method: 'POST', body: JSON.stringify({ theme: 'neon' }),
  }), {});
  assert.equal(link.status, 200);
  assert.equal(new URL((await link.json()).url).searchParams.get('theme'), 'neon');
});

test('live status and the subathon bot remain available', async t => {
  t.mock.method(globalThis, 'fetch', async input => {
    const url = new URL(input);
    if (url.hostname === 'decapi.me') return new Response('12 minutes');
    if (url.pathname === '/static/data/subathon.json') return Response.json({ offline_adjustment: 2 });
    if (url.href === 'https://bot.example/api/subathon-points') return Response.json({ points: 8 });
    throw new Error('Unexpected upstream request');
  });
  const live = await worker.fetch(api('twitch-live'), {});
  assert.equal(live.status, 200);
  assert.deepEqual(await live.json(), { live: true, uptime: '12 minutes' });

  const subathon = await worker.fetch(api('subathon'), {
    CELESTE_TTS_BOT_CREDITS_URL: 'https://bot.example/api/credits',
  });
  assert.equal(subathon.status, 200);
  const body = await subathon.json();
  assert.equal(body.source, 'celeste_tts_bot');
  assert.equal(body.subs, 10);
});

function mockCache(t, cache) {
  const previous = globalThis.caches;
  globalThis.caches = { default: cache };
  t.after(() => {
    if (previous === undefined) delete globalThis.caches;
    else globalThis.caches = previous;
  });
}

test('retired thumbnail requests never reach storage or Browser Run', async t => {
  const quickAction = t.mock.fn();
  const match = t.mock.fn();
  mockCache(t, { match });
  for (const method of ['GET', 'HEAD', 'PUT', 'POST', 'OPTIONS']) {
    for (const path of ['thumbnail', 'thumbnail?nocache=1', 'thumbnail/']) {
      const response = await worker.fetch(api(path, { method }), { BROWSER: { quickAction } });
      assert.equal(response.status, 404);
    }
  }
  assert.equal(match.mock.callCount(), 0);
  assert.equal(quickAction.mock.callCount(), 0);
});

test('Micro GFX still uses the fixed embed and the first requested format', async t => {
  const put = t.mock.fn(async () => {});
  mockCache(t, { match: async () => undefined, put });
  const limit = t.mock.fn(async () => ({ success: true }));
  const quickAction = t.mock.fn(async () => new Response('image'));
  const response = await worker.fetch(
    api('micro-gfx?nocache=1&format=banner&format=card&embed=0'),
    { BROWSER: { quickAction }, GFX_CLIENT_LIMIT: { limit }, GFX_RENDER_LIMIT: { limit } },
    { waitUntil() {} }
  );
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('Content-Type'), 'image/png');
  assert.match(response.headers.get('Cache-Control'), /public/);
  assert.equal(put.mock.calls[0].arguments[0].url, api('micro-gfx?format=banner').url);
  assert.equal(limit.mock.callCount(), 2);
  const [action, options] = quickAction.mock.calls[0].arguments;
  const target = new URL(options.url);
  assert.equal(action, 'screenshot');
  assert.equal(target.pathname, '/tools/micro-gfx/index.html');
  assert.equal(target.searchParams.get('embed'), '1');
  assert.deepEqual(target.searchParams.getAll('format'), ['banner']);
  assert.deepEqual(options.viewport, { width: 1500, height: 500 });
});

test('Micro GFX cache hits still serve existing links without taking a screenshot', async t => {
  const match = t.mock.fn(async () => new Response('cached'));
  mockCache(t, { match });
  const quickAction = t.mock.fn();
  const response = await worker.fetch(api('micro-gfx?seed=42&format=card&nocache=1&unused=1&_cb=random'), { BROWSER: { quickAction } });
  assert.equal(await response.text(), 'cached');
  assert.equal(match.mock.calls[0].arguments[0].url, api('micro-gfx?format=card&seed=42').url);
  assert.equal(quickAction.mock.callCount(), 0);
});

test('Micro GFX rejects writes and invalid input before rendering and never renders HEAD', async t => {
  const match = t.mock.fn(async () => undefined);
  mockCache(t, { match });
  const quickAction = t.mock.fn();
  const env = { BROWSER: { quickAction } };
  for (const method of ['POST', 'PUT', 'DELETE', 'PATCH']) {
    assert.equal((await worker.fetch(api('micro-gfx', { method }), env)).status, 405);
  }
  assert.equal((await worker.fetch(api('micro-gfx?format=constructor'), env)).status, 400);
  assert.equal((await worker.fetch(api('micro-gfx?title=' + 't'.repeat(4097)), env)).status, 414);
  assert.equal(match.mock.callCount(), 0);
  assert.equal((await worker.fetch(api('micro-gfx', { method: 'HEAD' }), env)).status, 200);
  assert.equal((await worker.fetch(api('micro-gfx'), env)).status, 503);
  assert.equal(quickAction.mock.callCount(), 0);
});

test('Micro GFX throttles cold renders at both limits', async t => {
  mockCache(t, { match: async () => undefined });
  const quickAction = t.mock.fn();
  for (const success of [false, true]) {
    const limit = t.mock.fn(async () => ({ success: false }));
    const response = await worker.fetch(api('micro-gfx?seed=123'), {
      BROWSER: { quickAction }, GFX_CLIENT_LIMIT: { limit: async () => ({ success }) },
      GFX_RENDER_LIMIT: { limit },
    });
    assert.equal(response.status, 429);
    assert.equal(response.headers.get('Retry-After'), '60');
    assert.equal(limit.mock.callCount(), Number(success));
  }
  assert.equal(quickAction.mock.callCount(), 0);
});

test('YAP slug cards preserve their cache keys and get a repeatable numeric embed seed', async t => {
  const put = t.mock.fn(async () => {});
  mockCache(t, { match: async () => undefined, put });
  const quickAction = t.mock.fn(async () => new Response('image'));
  const limit = async () => ({ success: true });
  const path = 'micro-gfx?format=card&polarity=dark&seed=stream-01&title=My+show';
  for (const suffix of ['', '&nocache=1&embed=0&title=other']) {
    await worker.fetch(api(path + suffix), {
      BROWSER: { quickAction }, GFX_CLIENT_LIMIT: { limit }, GFX_RENDER_LIMIT: { limit },
    }, { waitUntil() {} });
  }
  for (const call of put.mock.calls) assert.equal(call.arguments[0].url, api(path).url);
  const [a,b] = quickAction.mock.calls.map(call => new URL(call.arguments[1].url));
  assert.match(a.searchParams.get('seed'), /^\d+$/);
  assert.equal(a.href, b.href);
  assert.equal(a.searchParams.get('title'), 'My show');
});
