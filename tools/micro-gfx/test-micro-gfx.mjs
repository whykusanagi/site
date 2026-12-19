/**
 * micro-gfx: URL round-trip and registry-drift checks.
 *
 * Run: node tools/micro-gfx/test-micro-gfx.mjs
 *
 * state.js is a real module with no DOM dependency, so it imports directly —
 * no scraping functions out of index.html.
 */
import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { MicroGfx } from '@whykusanagi/corrupted-theme/micro-gfx';
import { DEFAULTS, MAX_TEXT, encodeState, decodeState } from './state.js';

const HERE = dirname(fileURLToPath(import.meta.url));

const FORMATS = Object.keys(MicroGfx.formats);
const THEMES = MicroGfx.themes;
const decode = p => decodeState(p, FORMATS, THEMES);

// 1. Round-trip: every field set to a non-default survives encode -> decode
//    with its type intact.
{
  const s = {
    seed: 4242, format: 'poster', theme: 'void', polarity: 'paper',
    warp: 0.55, erode: 0.3, grain: 0.22,
    eyebrow: 'EYEBROW', title: 'TITLE', serial: 'SERIAL', nameplate: 'NAMEPLATE',
    nsfw: true,
  };
  const back = decode(encodeState(s));
  assert.deepEqual(back, s, 'full round-trip must preserve every field');
  assert.equal(typeof back.nsfw, 'boolean', 'booleans must survive as booleans');
  assert.equal(typeof back.warp, 'number', 'numbers must survive as numbers');
  assert.equal(typeof back.seed, 'number', 'seed must survive as a number');
}

// 2. Defaults are omitted so shared links stay short — but seed is always
//    emitted, because a link that re-rolls is not a link to the artwork.
{
  const p = encodeState({ ...DEFAULTS, seed: 7 });
  assert.equal(p.toString(), 'seed=7', 'only seed should be emitted for a default state');
}

// 3. Invalid values are dropped, leaving the page's defaults in place, rather
//    than throwing or reaching MicroGfx.generate.
{
  const p = new URLSearchParams({
    seed: 'abc', format: 'nope', theme: '<script>', polarity: 'sideways',
    warp: '99', erode: '-1', grain: 'NaN', nsfw: 'maybe',
  });
  assert.deepEqual(decode(p), {}, 'every invalid param must be dropped');
}

// 4. An out-of-range seed is rejected rather than wrapping silently.
{
  assert.deepEqual(decode(new URLSearchParams('seed=-1')), {});
  assert.deepEqual(decode(new URLSearchParams('seed=4294967296')), {});
  assert.deepEqual(decode(new URLSearchParams('seed=0')), { seed: 0 }, 'seed 0 is valid');
}

// 5. Text is length-capped at decode, so a hostile link cannot push a
//    megabyte of text into the SVG.
{
  const p = new URLSearchParams();
  p.set('title', 'x'.repeat(10000));
  assert.equal(decode(p).title.length, MAX_TEXT);
}

// 5b. Empty-value params are skipped, not coerced. Number('') is 0, so an
//     unguarded `?seed=` would silently pin the artwork to seed 0.
{
  assert.deepEqual(decode(new URLSearchParams('seed=')), {});
  assert.deepEqual(decode(new URLSearchParams('warp=&erode=&grain=')), {});
}

// 5c. nsfw='0' must decode to false, not be dropped as invalid — an explicit
//     opt-out has to survive the round trip.
{
  assert.deepEqual(decode(new URLSearchParams('nsfw=0')), { nsfw: false });
  assert.equal(typeof decode(new URLSearchParams('nsfw=0')).nsfw, 'boolean');
}

// 6. Registry drift: the size table in render-api.js must match the theme's
//    own format table. A mismatch produces letterboxed or cropped PNGs rather
//    than an error, so nothing else would catch it.
{
  const { MICRO_GFX } = await import('../../src/lib/render-api.js');
  const registry = MICRO_GFX.sizes;
  assert.deepEqual(
    Object.keys(registry).sort(), FORMATS.slice().sort(),
    'registry must list exactly the theme\'s formats',
  );
  for (const [name, { w, h }] of Object.entries(MicroGfx.formats)) {
    assert.deepEqual(
      registry[name], { width: w, height: h },
      `registry size for "${name}" must match MicroGfx.formats`,
    );
  }

  // 6a. defaultSize / DEFAULTS.format coupling: encodeState omits `format`
  //     when it equals the default, so the API URL for a default-format
  //     state relies on these two agreeing. A divergence silently
  //     letterboxes that URL's render.
  assert.equal(
    MICRO_GFX.defaultSize, DEFAULTS.format,
    'MICRO_GFX.defaultSize must equal DEFAULTS.format',
  );
  assert.ok(
    Object.hasOwn(MicroGfx.formats, DEFAULTS.format),
    'DEFAULTS.format must be a real MicroGfx format',
  );
  assert.ok(
    MicroGfx.themes.includes(DEFAULTS.theme),
    'DEFAULTS.theme must be a real MicroGfx theme',
  );

  // The embed must set the ready attribute used by Browser Run.
  const match = MICRO_GFX.ready.match(/^body\[data-([a-z0-9-]+)\]$/);
  assert.ok(match, 'Expected a body data attribute selector');
  const key = match[1].replace(/-([a-z])/g, (_, c) => c.toUpperCase());
  const html = readFileSync(join(HERE, 'index.html'), 'utf8');
  assert.match(html, new RegExp(`dataset\\.${key}\\s*=`));
}

console.log('✅ micro-gfx url round-trip + registry OK');
