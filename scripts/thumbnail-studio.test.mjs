import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { studioTheme } from './studio-theme.mjs';
import { schema } from '../tools/thumbnail-generator/studio/contract.js';
import { check, portraitId, renderWeek } from '../tools/thumbnail-generator/studio/api.js';
import { times } from '../tools/thumbnail-generator/studio/times.js';
import { builtins, defaultFraming } from '../tools/thumbnail-generator/studio/heroes.js';

const read = (file) => readFileSync('tools/thumbnail-generator/studio/' + file, 'utf8');
const sample = JSON.parse(read('week.json'));
const [first, second, rest] = sample.events;
const week = (...events) => ({ ...sample, events });

test('Studio ships the locked theme, a matching public schema and a usable example', () => {
  for (const [file, source] of Object.entries(studioTheme())) {
    assert.equal(read(file), source, 'Refresh the studio theme with npm run theme:sync');
  }
  assert.deepEqual(JSON.parse(read('schema.json')), schema);
  assert.deepEqual(check(sample), []);
  for (const name of Object.values(builtins)) {
    assert.ok(readFileSync('assets/celeste/' + name + '.webp').length);
  }
  assert.ok(read('contract.txt').includes(schema.properties.version.const));
});

test('Weeks reject ambiguous calendar data and unsafe field values', async () => {
  for (const bad of [
    null,
    week(),
    week(rest),
    week(first, first),
    week(first, { ...second, date: first.date, time: first.time }),
    week(first, { ...rest, date: first.date }),
    { ...sample, timeZone: 'local' },
    { ...sample, weekOf: second.date },
    ...[
      { date: '2026-02-31' },
      { date: '2026-12-28' },
      { id: '../x' },
      { seed: 2 ** 32 },
      { portrait: 'https://example.org/' },
      { time: '24:00' },
      { headline: 'a\nb' },
      { preset: 'bad' },
      { source: 'local' },
    ].map((fields) => week({ ...first, ...fields })),
  ]) {
    assert.ok(check(bad).length);
  }
  await assert.rejects(renderWeek(week(rest)), /at least one stream/);
  assert.deepEqual(check(week(first, { ...second, date: first.date })), []);
});

test('Still IDs use the original bytes and require explicit framing only on custom art', async () => {
  const file = readFileSync('assets/refresh/mark.webp');
  const portrait = await portraitId(new Blob([file]));
  const framing = defaultFraming('cutout');
  assert.equal(portrait, 'art-' + createHash('sha256').update(file).digest('hex'));
  assert.deepEqual(check(week({ ...first, portrait, framing })), []);
  for (const patch of [{ portrait }, { framing }, { portrait, framing: { ...framing, zoom: 401 } }]) {
    assert.ok(check(week({ ...first, ...patch })).length);
  }
  await assert.rejects(renderWeek(week(first), [new Blob(['invalid'])]), /PNG/);
});

test('Untimed drafts have no clocks and confirmed UTC starts cross dates and DST', () => {
  assert.deepEqual(times({ date: first.date }), []);
  assert.deepEqual(
    times(first).map((t) => [t.zone, t.time, t.delta]),
    [
      ['UTC', '01:00', 0],
      ['EST', '20:00', -1],
      ['PST', '17:00', -1],
      ['JST', '10:00', 0],
    ],
  );
  assert.deepEqual(
    times({ date: '2026-07-01', time: '21:00' }).map((t) => [t.zone, t.time, t.delta]),
    [
      ['UTC', '21:00', 0],
      ['EDT', '17:00', 0],
      ['PDT', '14:00', 0],
      ['JST', '06:00', 1],
    ],
  );
});
