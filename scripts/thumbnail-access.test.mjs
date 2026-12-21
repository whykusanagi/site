import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { randomUUID, timingSafeEqual } from 'node:crypto';
import { onRequest } from '../functions/tools/thumbnail-generator/_middleware.js';

const root = '/tools/thumbnail-generator/studio';
const origin = 'https://example.com';
const base = origin + root + '/';
const password = randomUUID();
const env = { THUMBNAIL_STUDIO_PASSWORD: password, THUMBNAIL_STUDIO_SESSION_KEY: randomUUID() };
const denied = () => assert.fail('Private files must not be fetched before authorization');
const request = (req, overrides = {}) => onRequest({ request: req, env, next: denied, ...overrides });
const get = (file, options, overrides) => request(new Request(base + file, options), overrides);
function submit(fields, options = {}) {
  const body = new URLSearchParams(fields);
  const headers = {
    Origin: origin,
    'Content-Length': String(body.toString().length),
    ...options.headers,
  };
  return get(options.path ?? 'unlock', { method: 'POST', body, headers });
}

// Node's equivalent of the Workers runtime extension.
before(() =>
  Object.defineProperty(crypto.subtle, 'timingSafeEqual', {
    value: timingSafeEqual,
    configurable: true,
  }),
);
after(() => {
  delete crypto.subtle.timingSafeEqual;
});

test('Legacy editor links go directly to Studio without forwarding query settings', async () => {
  const routes = JSON.parse(readFileSync('_routes.json', 'utf8'));
  const old = '/tools/thumbnail-generator';
  const paths = [old, old + '/', old + '/index', old + '/index.html'];
  assert.deepEqual(routes, { version: 1, include: [...paths, root, root + '/*'], exclude: [] });
  for (const path of [...paths, root + '/']) {
    const url = origin + path + '?glowColor=red&bgTheme=tyrant-crimson&warnEnabled=1&warnTop=old';
    for (const method of ['GET', 'HEAD']) {
      const response = await request(new Request(url, { method }));
      assert.equal(response.status, 308);
      assert.equal(response.headers.get('location'), root + '/');
    }
    assert.equal((await request(new Request(url, { method: 'PUT' }))).status, 405);
  }
});

test('The locked editor and downloads show one inline password field without a browser challenge', async () => {
  for (const file of ['', 'posts/', ...readdirSync('.' + root, { recursive: true })]) {
    for (const method of ['GET', 'HEAD']) {
      const response = await get(file ? file + '?v=1' : '', { method });
      assert.equal(response.status, 401);
      assert.equal(response.headers.has('www-authenticate'), false);
      assert.match(response.headers.get('cache-control'), /no-store/);
      const html = await response.text();
      if (
        method === 'GET' &&
        [
          '',
          'index.html',
          'week.json',
          'contract.txt',
          'schema.json',
          'posts/',
          'posts/schema.json',
          'posts/example.json',
          'posts/report.json',
          'posts/night.json',
        ].includes(file)
      ) {
        assert.match(html, /method="post"/);
        assert.equal(html.match(/type="password"/g)?.length, 1);
        assert.doesNotMatch(html, /username|ui\.js/);
        assert.equal(html.includes(password), false);
      } else assert.equal(html, '');
    }
  }
});

test('Missing deployment secrets disable the studio', async () => {
  for (const name of Object.keys(env)) {
    const response = await get('', {}, { env: { ...env, [name]: undefined } });
    assert.equal(response.status, 403);
  }
});

test('Redirect to the HTTPS directory before showing the form', async () => {
  for (const url of [base.slice(0, -1), base.replace('https:', 'http:')]) {
    const response = await request(new Request(url));
    assert.equal(response.status, 308);
    assert.equal(response.headers.get('location'), base);
  }
});

test('Only the same-origin login form can grant access', async () => {
  const bad = await submit({ password: 'wrong' });
  assert.equal(bad.status, 401);
  assert.match(await bad.text(), /Incorrect password/);
  assert.equal(bad.headers.has('set-cookie'), false);
  assert.equal((await submit({ password }, { headers: { Origin: 'https://other.example' } })).status, 403);
  assert.equal((await submit({ password }, { headers: { 'Content-Length': '6000' } })).status, 413);
  assert.equal((await submit({ password }, { headers: { 'Content-Type': 'text/plain' } })).status, 415);
  assert.equal(
    (await submit({ password, file: 'https://other.example' })).headers.get('location'),
    root + '/',
  );
  assert.equal((await get('?password=' + password)).status, 308);
});

test('Signed access is scoped to this host and studio, expires and can be cleared', async (t) => {
  const res = await submit({ password, file: 'contract.txt' });
  assert.equal(res.status, 303);
  assert.equal(res.headers.get('location'), root + '/contract.txt');
  const header = res.headers.get('set-cookie');
  assert.match(
    header,
    /Path=\/tools\/thumbnail-generator\/studio\/; Max-Age=43200; HttpOnly; Secure; SameSite=Lax/,
  );
  assert.equal(header.includes(password), false);
  const cookie = header.split(';')[0];
  const options = { headers: { Cookie: cookie } };
  const ok = await get('contract.txt', options, {
    next: async (req) => {
      assert.equal(req.headers.has('cookie'), false);
      assert.equal(req.url, base + 'contract.txt');
      return new Response('guide', {
        headers: { 'Cache-Control': 'public', 'X-Frame-Options': 'SAMEORIGIN' },
      });
    },
  });
  assert.equal(await ok.text(), 'guide');
  assert.equal(ok.headers.get('cache-control'), 'private, no-store');
  assert.equal(ok.headers.get('x-frame-options'), 'SAMEORIGIN');
  assert.equal(
    (await request(new Request(base.replace('example.com', 'other.example'), options))).status,
    401,
  );
  assert.equal(
    (await get('week.json', options, { env: { ...env, THUMBNAIL_STUDIO_PASSWORD: randomUUID() } })).status,
    401,
  );
  const lock = await submit({}, { path: 'lock', headers: options.headers });
  assert.match(lock.headers.get('set-cookie'), /Max-Age=0/);
  const future = Date.now() + 13 * 60 * 60 * 1000;
  t.mock.method(Date, 'now', () => future);
  assert.equal((await get('week.json', options)).status, 401);
});

test('The studio files remain read-only, even with a session', async () => {
  const cookie = (await submit({ password })).headers.get('set-cookie').split(';')[0];
  for (const method of ['PUT', 'POST', 'PATCH', 'DELETE']) {
    for (const headers of [{}, { Cookie: cookie }]) {
      const response = await get('week.json', { method, headers });
      assert.equal(response.status, 405);
      assert.equal(response.headers.get('allow'), 'GET, HEAD');
    }
  }
});

test('Post assets are private to the browser session and constrained to catalog ranges', async () => {
  const path = 'api/posts/',
    id = 'a'.repeat(64);
  const login = await submit({ password, file: 'posts/' });
  assert.equal(login.headers.get('Location'), root + '/posts/');
  const Cookie = login.headers.get('set-cookie').split(';')[0];
  const bucket = {
    async get(key, opts) {
      if (key === 'posts/current.json')
        return Response.json({ revision: 'test', refs: { [id]: ['pack', 3, 4, 5] } });
      if (key === 'posts/test.json.gz') return new Response('fixture');
      assert.equal(key, 'posts/packs/pack');
      const { offset, length } = opts.range;
      return Object.assign(new Response('xxxTINYWHOLEtail'.slice(offset, offset + length)), {
        range: opts.range,
      });
    },
  };
  const session = (key) => get(path + key, { headers: { Cookie } }, { env: { ...env, STUDIO_ART: bucket } });
  for (const key of ['catalog', 'image/' + id, 'preview/' + id]) {
    assert.equal((await get(path + key)).status, 401);
    assert.equal(
      (
        await get(
          path + key,
          { headers: { Authorization: 'Bearer read' } },
          { env: { ...env, THUMBNAIL_ART_READ_TOKEN: 'read' } },
        )
      ).status,
      401,
    );
    assert.equal((await get(path + key, { method: 'PUT', headers: { Cookie } })).status, 405);
  }
  const catalog = await session('catalog');
  assert.equal(catalog.headers.get('x-studio-revision'), 'test');
  assert.match(catalog.headers.get('cache-control'), /no-store/);
  assert.equal(await (await session('image/' + id)).text(), 'WHOLE');
  assert.equal(await (await session('preview/' + id)).text(), 'TINY');
  for (const key of ['image/' + id + 'x', 'image/' + 'f'.repeat(64), 'packs/pack', 'current.json'])
    assert.equal((await session(key)).status, 404);
});
