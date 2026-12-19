import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { randomUUID, timingSafeEqual } from 'node:crypto';
import { onRequest } from '../functions/tools/thumbnail-generator/studio/_middleware.js';

const root = '/tools/thumbnail-generator/studio';
const base = 'https://example.com' + root;
const password = randomUUID();
const env = { THUMBNAIL_STUDIO_PASSWORD: password };
const basic = (value) => 'Basic ' + btoa('studio:' + value);
const denied = () => assert.fail('Private files must not be fetched before authorization');

test('Only the studio and its files run the Pages login', () => {
  const routes = JSON.parse(readFileSync('_routes.json', 'utf8'));
  assert.deepEqual(routes, { version: 1, include: [root, root + '/*'], exclude: [] });
});

test('Unauthenticated studio requests cannot return cached content', async () => {
  const files = ['', ...readdirSync('.' + root)];
  for (const file of files) {
    for (const method of ['GET', 'HEAD']) {
      const request = new Request(base + '/' + file + '?v=1', { method });
      const response = await onRequest({ request, env, next: denied });
      assert.equal(response.status, 401);
      assert.match(response.headers.get('www-authenticate'), /^Basic realm=/);
      assert.match(response.headers.get('cache-control'), /no-store/);
    }
  }
});

test('A missing secret disables the studio even with a supplied credential', async () => {
  const request = new Request(base + '/', { headers: { Authorization: basic('undefined') } });
  const response = await onRequest({ request, env: {}, next: denied });
  assert.equal(response.status, 403);
  assert.equal(response.headers.has('www-authenticate'), false);
});

test('The browser is challenged only on HTTPS under the studio directory', async () => {
  for (const url of [base, base.replace('https:', 'http:') + '/']) {
    const response = await onRequest({ request: new Request(url), env, next: denied });
    assert.equal(response.status, 308);
    assert.equal(response.headers.get('location'), base + '/');
    assert.equal(response.headers.has('www-authenticate'), false);
  }
});

test('Verify credentials and strip them before serving private assets', async (t) => {
  // Node's equivalent of the Workers runtime extension.
  Object.defineProperty(crypto.subtle, 'timingSafeEqual', {
    value: timingSafeEqual,
    configurable: true,
  });
  t.after(() => delete crypto.subtle.timingSafeEqual);
  const request = (value) => new Request(base + '/week.json', { headers: { Authorization: value } });
  for (const value of [
    'Bearer token',
    'Basic !!!',
    basic(''),
    basic(randomUUID()),
    'Basic ' + btoa('nobody:' + password),
  ]) {
    const result = await onRequest({ request: request(value), env, next: denied });
    assert.equal(result.status, 401);
  }
  const response = await onRequest({
    request: request(basic(password)),
    env,
    next: async (req) => {
      assert.equal(req.headers.has('authorization'), false);
      assert.equal(req.url, base + '/week.json');
      return Response.json(
        { ok: true },
        { headers: { 'Cache-Control': 'public', 'X-Frame-Options': 'SAMEORIGIN' } },
      );
    },
  });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { ok: true });
  assert.equal(response.headers.get('cache-control'), 'private, no-store');
  assert.equal(response.headers.get('x-frame-options'), 'SAMEORIGIN');
});

test('Write methods are never served, even with credentials', async () => {
  for (const method of ['PUT', 'POST', 'PATCH', 'DELETE']) {
    for (const headers of [{}, { Authorization: basic(password) }]) {
      const request = new Request(base + '/week.json', { method, headers });
      const response = await onRequest({ request, env, next: denied });
      assert.equal(response.status, 405);
      assert.equal(response.headers.get('allow'), 'GET, HEAD');
    }
  }
});
