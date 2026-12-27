import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import {
  graphics,
  examples,
  comparisonExample,
  validateGraphic,
  graphicSchema,
} from '../tools/thumbnail-generator/studio/graphic-contract.js';
import { resolvePost, resolveBuiltinReport } from '../tools/thumbnail-generator/studio/posts/contract.js';
import { studioBrowserOptions } from './studio-preview.mjs';

test('Guide replay uses bundled Chromium while catalog, reports and landscape exports use Chrome', () => {
  assert.deepEqual(studioBrowserOptions(examples.guide), {});
  for (const input of [undefined, comparisonExample, examples.thumbnail, examples.yap, examples.discord])
    assert.deepEqual(studioBrowserOptions(input), { channel: 'chrome' });
});

function offline(...args) {
  return JSON.parse(
    execFileSync(process.execPath, ['scripts/studio-draft.mjs', ...args], { env: {}, encoding: 'utf8' }),
  );
}
test('Public examples can be discovered from a checkout without a login or artwork catalog', () => {
  const info = offline('--capabilities');
  assert.deepEqual(info.graphics, graphics);
  assert.deepEqual(offline('--graphic-schema'), graphicSchema);
  for (const [key, spec] of Object.entries(info.graphics)) {
    const sample = offline(...spec.example.split(' '));
    assert.deepEqual(validateGraphic(sample), examples[key]);
    assert.equal(sample.layout, key);
    assert.ok(spec.required.every((k) => Object.hasOwn(sample, k)));
  }
  const example = offline('--example', 'comparison');
  assert.deepEqual(example, comparisonExample);
  const resolved = resolveBuiltinReport(example);
  assert.deepEqual(
    resolved.report.charts.map((c) => c.type),
    ['comparison', 'comparison'],
  );
  assert.match(resolved.alt, /Friday 80 to 70 \(-10\)/);
  assert.ok(!Object.hasOwn(resolved, 'revision'));
});
test('Offline previews never accept revision pins or hosted artwork, or weaken normal report validation', () => {
  const c = comparisonExample;
  for (const draft of [
    { ...c, revision: 'f'.repeat(64) },
    { ...c, report: { ...c.report, artwork: 'catalog' } },
    { ...c, figure: 'x' },
    { ...c, report: { ...c.report, charts: [c.report.charts[0]] } },
    { ...c, report: { ...c.report, metrics: [{ label: 'test', value: '1' }] } },
    { ...c, layout: 'closeup' },
  ])
    assert.throws(() => resolveBuiltinReport(draft));
  const models = { celeste_milltina: { palettes: { pink: {} }, handle: '@example' } };
  assert.throws(() => resolvePost(c, { models }), /revision/);
  const saved = resolvePost(c, { models, revision: 'a'.repeat(64) });
  assert.equal(saved.report.style, 'compact');
  assert.throws(() => resolvePost(saved, { models, revision: 'b'.repeat(64) }), /Load draft/);
});
test('Standalone graphics reject incompatible options and preserve literal code and alt text', () => {
  const { guide, thumbnail, yap, discord } = examples;
  for (const d of [
    { ...guide, revision: 'f'.repeat(64) },
    { ...guide, steps: [] },
    { ...guide, locale: 'invalid' },
    { ...guide, steps: guide.steps.map((s) => ({ ...s, title: 'Step 1: duplicate' })) },
    { ...discord, headline: 'unwanted' },
    { ...thumbnail, date: '2026-01-01' },
    { ...thumbnail, seed: -1 },
    { ...yap, headline: 'a\nb\nc' },
    { ...yap, portrait: 'art-' + 'f'.repeat(64) },
  ])
    assert.throws(() => validateGraphic(d));
  const copy = structuredClone(guide);
  copy.alt = 'Handwritten';
  copy.steps[2].code = [String.raw`C:\Program Files\example`, '  --flag value'];
  assert.deepEqual(validateGraphic(JSON.parse(JSON.stringify(copy))), copy);
});

test('Discord message slots are discoverable, reproducible and distinct from server art', () => {
  const card = offline('--capabilities').graphics['discord-card'];
  assert.deepEqual(card.size, [1080, 320]);
  assert.deepEqual(graphics.discord.size, [1920, 1080]);
  assert.deepEqual(offline('--example', 'discord-card'), card.cards['nikke-1']);
  assert.deepEqual(offline('--example', 'discord-card', 'live-2'), card.cards['live-2']);
  assert.equal(Object.keys(card.cards).length, 25);
  for (const [id, draft] of Object.entries(card.cards)) {
    assert.equal(draft.card, id);
    assert.equal(validateGraphic(draft).layout, 'discord-card');
    assert.deepEqual(studioBrowserOptions(draft), {});
    const custom = { ...draft, portrait: 'art-' + 'a'.repeat(64) };
    assert.equal(validateGraphic(custom).portrait, custom.portrait);
    assert.deepEqual(
      studioBrowserOptions(custom),
      ['nikke-1', 'lostsword-1'].includes(id) ? { channel: 'chrome' } : {},
    );
  }
  const d = card.cards['live-1'];
  for (const patch of [
    { card: 'live-3' },
    { card: '../live-1' },
    { status: ' ' },
    { headline: 'a\nb' },
    { kicker: 'x'.repeat(27) },
    { portrait: 'art-123' },
    { portrait: 'https://example.org/file.png' },
    { layout: 'discord' },
    { variant: 1 },
    { status: undefined },
  ]) {
    assert.throws(() => validateGraphic({ ...d, ...patch }));
  }
  const { status, ...incomplete } = d;
  assert.throws(() => validateGraphic(incomplete), /Missing graphic.status/);
});
