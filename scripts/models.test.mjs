// Tests for the outfit registry and the loader's private model requests.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const {
  MODELS, DEFAULT_MODEL, modelKeys, modelLabel, modelUrl, normalizeModel,
} = await import('../src/3d/models.js');

test('the default is a real model', () => {
  assert.ok(MODELS[DEFAULT_MODEL], `DEFAULT_MODEL "${DEFAULT_MODEL}" is not in MODELS`);
});

test('every model has a label and a file', () => {
  for (const [key, model] of Object.entries(MODELS)) {
    assert.equal(typeof model.label, 'string', `${key} has no label`);
    assert.ok(model.label.length > 0, `${key}'s label is empty`);
    assert.match(model.file, /\.vrm$/, `${key}'s file is not a .vrm`);
  }
});

test('model files are distinct', () => {
  const files = Object.values(MODELS).map((m) => m.file);
  assert.equal(new Set(files).size, files.length, 'two models point at the same file');
});

test('normalizeModel falls back for anything unrecognised', () => {
  // A stored key survives across deploys, so it can outlive the model it
  // named. It can also be edited by hand. Neither may break the page.
  for (const bad of [null, undefined, '', 'nope', '__proto__', 'constructor', 'toString']) {
    assert.equal(normalizeModel(bad), DEFAULT_MODEL, `normalizeModel(${JSON.stringify(bad)})`);
  }
});

test('normalizeModel passes through every real key', () => {
  for (const key of modelKeys()) {
    assert.equal(normalizeModel(key), key);
  }
});

test('every outfit requests a fresh same-origin grant without a public fallback', async t => {
  const upstream = t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(options.method, 'POST');
    assert.equal(options.redirect, 'error');
    assert.equal(options.credentials, 'same-origin');
    return Response.json({ url: url + '?exp=123&sig=test' });
  });
  for (const key of [...modelKeys(), 'nope']) {
    assert.equal(await modelUrl(key), '/api/celeste/models/' + normalizeModel(key) + '?exp=123&sig=test');
  }
  assert.equal(modelLabel('nope'), MODELS[DEFAULT_MODEL].label);
  upstream.mock.mockImplementation(async () => new Response(null, { status: 403 }));
  await assert.rejects(modelUrl('queen'), /403/);
  upstream.mock.mockImplementation(async () => Response.json({ url: 'https://example.org/private' }));
  await assert.rejects(modelUrl('queen'), /Invalid model grant/);
});

test('loopback preview reads only the registered local model', async t => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'location');
  t.after(() => {
    if (original) Object.defineProperty(globalThis, 'location', original);
    else delete globalThis.location;
  });
  Object.defineProperty(globalThis, 'location', { value: new URL('http://127.0.0.1:8100'), configurable: true });
  assert.equal(await modelUrl('queen'), '/models/' + MODELS.queen.file);
  assert.equal(await modelUrl('../'), await modelUrl(DEFAULT_MODEL));
});

test('the page ships the model the registry defaults to', () => {
  // Guards the swap silently changing which model a first-time visitor gets.
  const stage = readFileSync('src/3d/celeste-stage.js', 'utf8');
  assert.match(stage, /import \{[^}]*DEFAULT_MODEL[^}]*\} from '\.\/models\.js'/,
    'celeste-stage.js no longer imports the registry');
  assert.doesNotMatch(stage, /const MODEL_URL\s*=/,
    'a hardcoded MODEL_URL came back — the registry should be the only source');
});

test('the swap tears the old model down before loading the next', () => {
  // Keep only one outfit resident during a swap.
  // Pinning the ORDER, because load-then-swap would still pass a naive test.
  const stage = readFileSync('src/3d/celeste-stage.js', 'utf8');
  const body = stage.slice(stage.indexOf('async setModel('));
  const unload = body.indexOf('this._unloadModel()');
  const load = body.indexOf('await this.load(next)');
  assert.ok(unload !== -1, 'setModel does not unload the current model');
  assert.ok(load !== -1, 'setModel does not load the next model');
  assert.ok(unload < load, 'setModel loads the new model before releasing the old one');
});

test('unloading releases the mixer as well as the scene', () => {
  // stopAllAction alone leaves AnimationActions bound to the old skeleton, so
  // the whole rig stays reachable and the swap leaks it.
  const stage = readFileSync('src/3d/celeste-stage.js', 'utf8');
  const body = stage.slice(stage.indexOf('_unloadModel()'), stage.indexOf('dispose()'));
  assert.match(body, /uncacheRoot/, '_unloadModel does not uncache the mixer root');
  assert.match(body, /deepDispose/, '_unloadModel does not dispose the scene graph');
});
