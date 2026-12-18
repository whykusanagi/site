import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/index.js';
import { MODELS } from '../src/3d/models.js';

const site = 'https://whykusanagi.xyz';
const path = '/api/celeste/models/';
function setup(t) {
  const env = {
    CELESTE_MODEL_SIGNING_KEY: crypto.randomUUID(),
    CELESTE_MODEL_LIMIT: { limit: t.mock.fn(async () => ({ success: true })) },
    CELESTE_MODELS: { get: t.mock.fn(async () => ({ size: 4, body: new Blob(['glTF']).stream() })) },
  };
  function call(url, method = 'GET', headers = {}) {
    return worker.fetch(new Request(site + url, { method, headers: {
      'Sec-Fetch-Site': 'same-origin', 'Sec-Fetch-Dest': 'empty',
      'CF-Connecting-IP': '192.0.2.1', ...(method === 'POST' ? { Origin: site } : {}), ...headers,
    } }), env);
  }
  async function issue(id) {
    const result = await call(path + id, 'POST');
    assert.equal(result.status, 200);
    assert.match(result.headers.get('Cache-Control'), /no-store/);
    const cookie = result.headers.get('Set-Cookie');
    assert.match(cookie, /^__Host-.+; Path=\/; Secure; HttpOnly; SameSite=Strict$/);
    return { url: (await result.json()).url, Cookie: cookie.split(';')[0] };
  }
  return { env, call, issue };
}

test('only a signed request reads the selected model and streams uncached bytes', async t => {
  const { env, call, issue } = setup(t);
  for (const [id, model] of Object.entries(MODELS)) {
    const { url, Cookie } = await issue(id);
    assert.ok(!url.includes(model.file));
    const res = await call(url, 'GET', { Cookie });
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('Content-Length'), '4');
    assert.equal(res.headers.get('Cross-Origin-Resource-Policy'), 'same-origin');
    assert.equal(res.headers.get('Access-Control-Allow-Origin'), null);
    assert.match(res.headers.get('Cache-Control'), /no-store/);
    assert.equal(await res.text(), 'glTF');
    assert.deepEqual(env.CELESTE_MODELS.get.mock.calls.at(-1).arguments, [model.file]);
  }
});

test('links expire at 60 seconds and are bound to one session, model and signing key', async t => {
  const { env, call, issue } = setup(t);
  const clock = t.mock.method(Date, 'now', () => 1800000000000);
  const { url, Cookie } = await issue('queen');
  const other = await issue('queen');
  assert.equal(new URL(url, site).searchParams.get('exp'), '1800000060');
  for (const candidate of [path + 'queen', url.replace('queen','bunny'), url + '&exp=1800000010',
    url.replace('1800000060','1800000059'), url.slice(0,-1), url.replace(/.$/, c => c === 'a' ? 'b' : 'a')]) {
    assert.equal((await call(candidate, 'GET', { Cookie })).status, 403);
  }
  assert.equal((await call(url)).status, 403);
  assert.equal((await call(url, 'GET', { Cookie: other.Cookie })).status, 403);
  assert.equal((await call(url, 'GET', { Cookie, 'Sec-Fetch-Site': 'cross-site' })).status, 403);
  clock.mock.mockImplementation(() => 1800000060000);
  assert.equal((await call(url, 'GET', { Cookie })).status, 403);
  clock.mock.mockImplementation(() => 1800000000000);
  env.CELESTE_MODEL_SIGNING_KEY = crypto.randomUUID();
  assert.equal((await call(url, 'GET', { Cookie })).status, 403);
  assert.equal(env.CELESTE_MODELS.get.mock.callCount(), 0);
});

test('restricted routes fail closed before touching storage', async t => {
  const { env, call, issue } = setup(t);
  for (const name of ['constructor', 'unknown', 'a/b', 'queen%2Ftest']) {
    assert.equal((await call(path + name,'POST')).status,404);
  }
  for (const headers of [{ Origin: 'https://example.org' }, { 'Sec-Fetch-Site': 'same-site' },
    { 'Sec-Fetch-Dest': 'document' }, { 'Sec-Fetch-Site': '' }]) {
    assert.equal((await call(path + 'queen', 'POST', headers)).status, 403);
  }
  assert.equal((await call(path + 'queen', 'PUT')).status, 405);
  const { url, Cookie } = await issue('queen');
  env.CELESTE_MODEL_LIMIT.limit.mock.mockImplementation(async () => ({ success: false }));
  assert.equal((await call(path + 'queen', 'POST')).status, 429);
  assert.equal((await call(url, 'GET', { Cookie })).status, 429);
  for (const name of Object.keys(env)) {
    const original = env[name];
    delete env[name];
    assert.equal((await call(path + 'queen', 'POST')).status, 503);
    env[name] = original;
  }
  assert.equal(env.CELESTE_MODELS.get.mock.callCount(), 0);
});
