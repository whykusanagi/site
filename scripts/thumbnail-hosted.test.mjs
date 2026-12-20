import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash, timingSafeEqual } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { catalogFiles } from './studio-catalog.mjs';
import { onRequest } from '../functions/tools/thumbnail-generator/_middleware.js';
import { chooseArt, resolveWeek } from '../tools/thumbnail-generator/studio/hosted.js';

const h = (v) => createHash('sha256').update(v).digest('hex');
const pack = Buffer.from('dummyPREVIEWFULLignored');
const id = 'art-' + h('FULL');
const rows = [
  { id, model: 'queen', outfit: 'gown', expression: 'clip-smile1', vibe: 'smug', crop: 'bust' },
  { id: 'art-' + h('other'), model: 'princess', expression: 'clip-smile-1', vibe: 'cozy', crop: 'full' },
];
const ref = [h(pack), 5, 7, 4, 'image/webp'];
const refs = { [h('FULL')]: ref, [h('other')]: ref };
const { files, summary } = catalogFiles(rows, refs);
const origin = 'https://test.invalid/tools/thumbnail-generator/studio/';
const requests = [];
const env = {
  THUMBNAIL_STUDIO_PASSWORD: 'password',
  THUMBNAIL_STUDIO_SESSION_KEY: 'secret',
  THUMBNAIL_ART_READ_TOKEN: 'read',
  STUDIO_ART: {
    async get(key, options) {
      requests.push(key);
      if (key === 'catalog/current.json') return Response.json(summary);
      if (key === 'packs/' + h(pack)) {
        const { offset, length } = options.range;
        return Object.assign(new Response(pack.subarray(offset, offset + length)), { range: options.range });
      }
      if (!key.startsWith('catalog/' + summary.revision + '/')) return null;
      const file = files.get(key.split('/').slice(2).join('/'));
      return file ? new Response(file) : null;
    },
  },
};
async function call(path, method = 'GET', token = 'read') {
  return onRequest({
    env,
    request: new Request(origin + path, { method, headers: { Authorization: 'Bearer ' + token } }),
    next: () => assert.fail('unauthorized fallthrough'),
  });
}
test('private catalog requires authorization before storage and isolates the reader credential', async (t) => {
  Object.defineProperty(crypto.subtle, 'timingSafeEqual', { value: timingSafeEqual, configurable: true });
  t.after(() => {
    delete crypto.subtle.timingSafeEqual;
  });
  for (const route of ['catalog', 'manifest', 'search', 'original/' + id, 'preview/' + id, 'contract']) {
    assert.equal((await call('api/' + route, 'GET', 'deny')).status, 401);
    for (const method of ['POST', 'DELETE', 'PUT'])
      assert.equal((await call('api/' + route, method)).status, 405);
  }
  assert.equal((await call('api.js')).status, 401);
  assert.equal((await call('api/packs/' + h(pack))).status, 404);
  assert.equal(requests.length, 0);
  const resp = await call('api/manifest');
  assert.deepEqual(JSON.parse(gunzipSync(await resp.arrayBuffer())), rows);
  assert.match(resp.headers.get('cache-control'), /no-store/);
  const catalog = await (await call('api/catalog')).json();
  assert.equal(catalog.entries, 2);
  assert.deepEqual(catalog.facets.expression, ['clip-smile-1']);
  assert.equal(catalog.expressionAliases['clip-smile1'], 'clip-smile-1');
  for (const expression of ['clip-smile1', 'clip-smile-1']) {
    const match = await (await call('api/search?expression=' + expression)).json();
    assert.equal(match.total, 2);
    assert.ok(match.items.every((row) => row.expression === 'clip-smile-1'));
  }
  const empty = await call('api/search?rating=safe');
  assert.equal(empty.status, 200);
  assert.deepEqual(await empty.json(), { revision: summary.revision, items: [], total: 0, next: null });
  assert.equal((await call('api/search?rating=bad')).status, 400);
  assert.equal((await call('api/search?rating=safe&limit=100')).status, 400);
  assert.equal((await call('api/contract').then((r) => r.json())).review, 'needs_review');
  assert.equal((await call('api/search?model=queen&outfit=gown').then((r) => r.json())).items[0].id, id);
  assert.equal((await call('api/search?limit=1').then((r) => r.json())).next, 1);
  for (const query of ['vibe=../', 'url=bad', 'model=queen&model=queen', 'limit=50', 'offset=-1'])
    assert.equal((await call('api/search?' + query)).status, 400);
  for (const [kind, bytes] of [
    ['preview', 'PREVIEW'],
    ['original', 'FULL'],
  ]) {
    assert.equal(await (await call('api/' + kind + '/' + id)).text(), bytes);
    assert.equal(await (await call('api/' + kind + '/' + id, 'HEAD')).text(), '');
  }
  assert.equal((await call('api/original/art-' + h('unknown'))).status, 404);
});
test('catalog revision is repeatable and incomplete packs cannot publish', () => {
  assert.equal(catalogFiles(rows, refs).revision, summary.revision);
  assert.throws(() => catalogFiles(rows, {}), /Missing verified/);
  assert.notEqual(catalogFiles(rows.slice(0, 1), refs).revision, summary.revision);
});
test('weekly direction yields replayable events, preserves rest days and rejects conflicts', async () => {
  const sample = JSON.parse(readFileSync('tools/thumbnail-generator/studio/week.json'));
  const { portrait, time, ...stream } = sample.events[0];
  const plan = {
    ...sample,
    artDirection: { model: 'queen', outfit: 'gown' },
    events: [{ ...stream, vibe: 'smug', art: { crop: 'bust' } }, sample.events[2]],
  };
  const result = chooseArt(plan, rows);
  assert.equal(result.events[0].portrait, id);
  const aliased = structuredClone(plan);
  aliased.artDirection.expression = 'clip-smile-1';
  aliased.events[0].art.expression = 'clip-smile1';
  assert.deepEqual(chooseArt(aliased, rows), result);
  assert.equal(result.events[0].framing.mode, 'cutout');
  assert.deepEqual(result.events[1], plan.events[1]);
  assert.deepEqual(await resolveWeek(result), result);
  assert.equal(plan.events[0].portrait, undefined);
  assert.throws(() => chooseArt(plan, rows, [id]), /No unused/);
  assert.throws(
    () => chooseArt({ ...plan, artDirection: { model: 'queen', vibe: 'cozy' } }, rows),
    /conflicts/,
  );
  assert.throws(() => chooseArt({ ...plan, artDirection: { url: 'bad' } }, rows), /Invalid/);
  assert.throws(
    () => chooseArt({ ...plan, events: [plan.events[0], { ...plan.events[0], id: 'two' }] }, rows),
    /No unused/,
  );
});

test('recut keeps the old portrait available by ID only', () => {
  const old = h('FULL');
  const next = catalogFiles(rows.slice(1), refs, [old]);
  assert.deepEqual(JSON.parse(next.files.get('refs/' + old[0] + '.json'))[old], ref);
  assert.equal(next.summary.entries, 1);
  assert.deepEqual(JSON.parse(gunzipSync(next.files.get('manifest.json.gz'))), rows.slice(1));
  assert.equal(catalogFiles(rows, refs, [old]).revision, summary.revision);
});
