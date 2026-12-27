import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { schema, resolvePost, openDraft } from '../tools/thumbnail-generator/studio/posts/contract.js';
import { postCapabilities, renderDraft } from '../tools/thumbnail-generator/studio/api.js';
import { totals } from '../tools/thumbnail-generator/studio/posts/render.js';
const read = (name) => JSON.parse(readFileSync('tools/thumbnail-generator/studio/posts/' + name + '.json'));
const example = read('example');
const figures = ['a', 'b', 'c'].map((id, i) => ({
  id,
  outfit: 'gown',
  outfits: ['gown', 'dress'],
  face: i === 2 ? 'happy' : 'smile',
  pose: 'wave',
  review: 'usable',
}));
const pack = {
  name: 'Demo',
  figures,
  posts: [
    {
      id: 'sample',
      template: 'panel',
      palette: 'purple',
      figures: [{ role: 'front', figure: 'c' }],
      recipe: { title: 'News' },
    },
  ],
  palettes: { purple: {} },
};
const catalog = { revision: '1'.repeat(64), models: { celeste_milltina: pack } };
const resolve = (x) => resolvePost(x, catalog);
test('Post contract ships an editable recap and stable replay independent of catalog order', () => {
  assert.deepEqual(schema, read('schema'));
  const input = { ...example, outfit: 'dress', expression: 'smile' };
  const post = resolve(input);
  assert.deepEqual(totals([post.raids, post.gifts, post.bits]), [1, 5, 100]);
  assert.match(post.alt, /Sample supporter/);
  assert.deepEqual(resolve(post), post);
  const alternate = structuredClone(catalog);
  alternate.models.celeste_milltina.figures.reverse();
  assert.deepEqual(resolvePost(input, alternate), post);
  assert.notEqual(resolve({ ...input, seed: 0 }).figure, post.figure);
});
test('Reject silent substitutions, unsupported fields, external resources and invalid totals', async () => {
  for (const changes of [
    { revision: '2'.repeat(64) },
    { seed: -1 },
    { outfit: 'unknown' },
    { figure: 'unknown' },
    { palette: 'toString' },
    { layout: 'panel' },
    { postToX: true },
    { gifts: [{ name: 'A', value: 0 }] },
    { bits: [{ name: ' ', value: 2 }] },
    { raids: [{ name: 'A', value: 'hello', photo: 'https://example.org/one.png' }] },
    { raids: [], gifts: [], bits: [] },
    { headline: 'one\ntwo\nthree' },
    { x: -300 },
    { back: 'a' },
  ])
    assert.throws(() => resolve({ ...example, ...changes }));
  await assert.rejects(renderDraft({ version: 'other' }), /Expected/);
});
test('Recipes resolve editable fields, with explicit input taking priority', () => {
  const input = { version: example.version, model: 'queen', seed: 7, layout: 'panel', recipe: 'sample' };
  const post = resolve(input);
  assert.equal(post.figure, 'c');
  assert.equal(post.headline, 'News');
  assert.equal(resolve({ ...input, headline: 'Update' }).headline, 'Update');
  assert.throws(() => resolve({ ...input, layout: 'stack' }), /recipe/);
  assert.throws(() => resolve({ ...input, lines: 'test\n'.repeat(22) }), /Too many/);
});

test('Alt preserves the announcement but skips unchanged decorative panel copy', () => {
  const data = structuredClone(catalog);
  const recipe = data.models.celeste_milltina.posts[0];
  recipe.alt = 'A handwritten description';
  recipe.recipe.panel = [[['SAMPLE.SYS']]];
  const input = { version: example.version, model: 'queen', seed: 1, layout: 'panel', recipe: 'sample' };
  assert.equal(resolvePost(input, data).alt, recipe.alt);
  const edited = resolvePost({ ...input, headline: 'New day' }, data);
  assert.match(edited.alt, /New day/);
  assert.doesNotMatch(edited.alt, /SYS|handwritten/);
  const lines = 'Community night on Saturday\nChat picks the games\nViewer lobbies open';
  const draft = resolvePost({ ...input, headline: 'New day', lines }, data);
  for (const line of lines.split('\n')) assert.ok(draft.alt.includes(line));
  assert.equal(openDraft({ ...draft, alt: edited.alt }, data).post.alt, draft.alt);
  assert.equal(openDraft({ ...draft, alt: 'Owner copy' }, data).post.alt, 'Owner copy');
  assert.equal(resolvePost({ ...input, lines, alt: 'Custom' }, data).alt, 'Custom');
  const { recipe: unused, ...custom } = input;
  assert.match(resolve({ ...custom, headline: 'News', lines }).alt, /lobbies/);
});

test('Only interactive import can stage a prior revision and preserves pinned artwork', () => {
  const old = { ...resolve(example), revision: '2'.repeat(64) };
  const saved = structuredClone(old);
  assert.throws(() => resolve(old), /Load draft/);
  const { post, previous } = openDraft(old, catalog);
  assert.equal(previous, old.revision);
  assert.deepEqual(post, { ...old, revision: catalog.revision });
  assert.deepEqual(old, saved);
  assert.equal(openDraft(post, catalog).previous, null);
  assert.throws(() => openDraft({ ...old, revision: 'invalid' }, catalog), /revision/);
  assert.throws(() => openDraft({ ...old, figure: 'missing' }, catalog), /matching figure/);
  assert.throws(() => openDraft({ ...old, recipe: 'missing' }, catalog), /recipe/);
});

test('Post validation reports field-specific correction options', () => {
  assert.throws(() => resolve({ ...example, gifts: [{ name: 'A', value: 0 }] }), /positive integer/);
  assert.throws(() => resolve({ ...example, bits: [{ name: '  ', value: 1 }] }), /bits\[0\].name.*nonblank/);
  assert.throws(() => resolve({ ...example, palette: 'blue' }), /palette.*pink.*cyan/);
});

const report = read('report');
const dataCatalog = structuredClone(catalog);
const reportPack = dataCatalog.models.celeste_milltina;
reportPack.palettes.pink = {};
reportPack.handle = '@example';
const resolveReport = (input) => resolvePost(input, dataCatalog);
test('Post discovery needs no session and links every chart type to a usable example', () => {
  const run = (flag) =>
    execFileSync(process.execPath, ['scripts/studio-draft.mjs', flag], {
      encoding: 'utf8',
      env: {},
    });
  assert.match(run('--help'), /--capabilities/);
  const info = JSON.parse(run('--capabilities'));
  assert.deepEqual(info, postCapabilities());
  const load = (file) => readFileSync(info.pathsRelativeTo + file, 'utf8');
  assert.match(load(info.contract), /--capabilities/);
  const spec = JSON.parse(load(info.schema));
  assert.deepEqual(
    info.layouts.map((l) => l.layout),
    spec.properties.layout.enum,
  );
  assert.ok(info.layouts.every((l) => l.use && l.maxHeadlineLines > 0 && l.maxPanelLines >= 0));
  assert.deepEqual(info.access, {
    discovery: 'offline',
    catalog: 'authenticated',
    preview: 'authenticated',
    export: 'authenticated',
  });
  const charts = spec.properties.report.properties.charts;
  assert.deepEqual(
    info.report.chartTypes.map((t) => t.type),
    charts.items.properties.type.enum,
  );
  assert.equal(info.report.charts.min, charts.minItems);
  assert.equal(info.report.charts.max, charts.maxItems);
  for (const { type, use, example, minPoints } of info.report.chartTypes) {
    assert.ok(use);
    const draft = resolveReport(JSON.parse(load(example)));
    assert.equal(draft.layout, 'report');
    const chart = draft.report.charts.find((c) => c.type === type);
    assert.ok(chart?.points.length >= minPoints, example + ' must demonstrate ' + type);
    assert.ok(draft.alt.includes(chart.title));
  }
  assert.equal(resolve(JSON.parse(load(info.examples.thanks))).layout, 'thanks');
  assert.deepEqual(info.graphics.guide.size, [1080, 1350]);
  assert.match(info.offline.preview, /--preview/);
  assert.throws(() => resolveReport({ ...report, report: { charts: [] } }), /post.report.charts/);
});
test('Report sample binds metrics, keeps chart order and describes every point on replay', async () => {
  const api = await import('../tools/thumbnail-generator/studio/api.js');
  assert.equal(api.postSchema, schema);
  assert.equal(typeof api.previewPost, 'function');
  const post = resolveReport(report);
  assert.equal(post.figure, undefined);
  assert.deepEqual(
    post.report.charts.map((chart) => chart.type),
    ['horizontal', 'vertical', 'line'],
  );
  assert.match(post.alt, /480 votes for game night/);
  for (const chart of report.report.charts) {
    assert.ok(post.alt.includes(chart.title));
    for (const { label, value, detail } of chart.points) {
      assert.ok(post.alt.includes(label + ': ' + value));
      if (detail) assert.ok(post.alt.includes(detail));
    }
  }
  assert.deepEqual(resolveReport(post), post);
  const edited = structuredClone(report);
  edited.report.metrics[0].value = '521';
  assert.match(resolveReport(edited).alt, /521 votes/);
  const stale = { ...post, alt: 'My words', revision: '0'.repeat(64) };
  assert.throws(() => resolveReport(stale), /Load draft/);
  const opened = openDraft(stale, dataCatalog);
  assert.equal(opened.previous, stale.revision);
  assert.equal(opened.post.alt, 'My words');
  assert.deepEqual(opened.post.report, report.report);
});

test('Reports support zeroes, signed line values, notes and explicit hosted art', () => {
  const points = [
    { label: 'Start', value: -1.25 },
    { label: 'End', value: 0 },
  ];
  const data = {
    charts: [{ title: 'Change', type: 'line', points }],
    note: { title: 'Finding', text: 'Recovered.' },
  };
  const input = { ...report, headline: 'Delta', report: data };
  assert.match(resolveReport(input).alt, /Start: -1.25, End: 0. Finding. Recovered\./);
  const hosted = resolveReport({ ...input, figure: 'c', report: { ...data, artwork: 'catalog' } });
  assert.equal(hosted.figure, 'c');
  assert.match(hosted.alt, /Demo.*happy/);
  assert.deepEqual(resolveReport(hosted), hosted);
  assert.equal(resolveReport({ ...input, report: { ...data, artwork: 'seal' } }).figure, undefined);
});

test('Invalid report fields, axes, point counts and ambiguous artwork are rejected', () => {
  const data = report.report;
  const bar = data.charts[0];
  const point = bar.points[0];
  for (const patch of [
    { report: undefined },
    { layout: 'panel' },
    { headline: '{4} votes' },
    { headline: 'a\n\nb' },
    { footer: '@Example' },
    { subtitle: 'x\ny' },
    { figure: 'b' },
    { expression: 'happy' },
    { x: 10 },
    { recipe: 'sample' },
    { lines: 'ignored' },
    { raids: [] },
    { extra: 'x' },
  ])
    assert.throws(() => resolveReport({ ...report, ...patch }));
  for (const patch of [
    { charts: [] },
    { charts: [...data.charts, bar] },
    { artwork: 'url' },
    { note: { title: 'Incomplete' } },
    { metrics: [] },
    { metrics: [{ label: ' ', value: '1' }] },
    { metrics: [{ label: 'Total', value: 3 }] },
    { metrics: Array(4).fill(data.metrics[0]) },
    { charts: [{ ...bar, type: 'line', points: [point] }] },
    { charts: [{ ...bar, points: Array(9).fill(point) }] },
    { charts: [{ ...bar, type: 'pie' }] },
    ...[NaN, Infinity, -1, '12', null, 1e10].map((value) => ({
      charts: [{ ...bar, points: [{ ...point, value }] }],
    })),
    { charts: [{ ...bar, points: [{ ...point, url: 'https://example.org' }] }] },
  ])
    assert.throws(() => resolveReport({ ...report, report: { ...data, ...patch } }));
});

const night = read('night');
test('End-of-night report preserves paired counts and describes signed changes', () => {
  const draft = resolveReport(night);
  assert.match(draft.alt, /Last time to Tonight.*Peak viewers 200 to 240 \(\+40\)/);
  assert.match(draft.alt, /New followers 28 to 24 \(-4\)/);
  assert.match(draft.alt, /\+20%/);
  assert.deepEqual(resolveReport(draft), draft);
  const zero = structuredClone(night);
  zero.report.charts[0].points = [{ label: 'Raids', previous: 0, value: 0 }];
  assert.match(resolveReport(zero).alt, /Raids 0 to 0 \(0\)/);
});

test('Comparisons reject missing periods, mismatched columns and unreliable count inputs', () => {
  const chart = night.report.charts[0];
  const point = chart.points[0];
  for (const changes of [
    { previousLabel: undefined },
    { currentLabel: chart.previousLabel },
    { type: 'horizontal' },
    ...[
      { previous: undefined },
      { previous: -2 },
      { value: 1.2 },
      { previous: 2.5 },
      { detail: 'extra' },
      { value: -1 },
    ].map((patch) => ({ points: [{ ...point, ...patch }] })),
  ])
    assert.throws(() =>
      resolveReport({ ...night, report: { ...night.report, charts: [{ ...chart, ...changes }] } }),
    );
  assert.throws(() => resolveReport({ ...night, headline: 'Two\nlines' }), /badge/);
  assert.throws(() => resolveReport({ ...night, subtitle: '' }), /badge/);
});

test('Kuroki supports custom posts without recipes and never substitutes another model', () => {
  const input = { ...example, model: 'kuroki', figure: 'a' };
  const all = {
    ...catalog,
    models: { ...catalog.models, kuroki: { ...pack, name: 'Kuroki', posts: [] } },
  };
  assert.throws(() => resolve(input), /Unavailable model/);
  const post = resolvePost(input, all);
  assert.match(post.alt, /^Kuroki in gown/);
  assert.deepEqual(resolvePost(post, all), post);
  assert.throws(() => resolvePost({ ...input, recipe: 'sample' }, all), /Unknown model or recipe/);
  const report = read('report');
  const custom = { ...report, model: 'kuroki', palette: 'purple', figure: 'b' };
  assert.throws(() => resolvePost(custom, all), /requires model queen/);
  custom.report.artwork = 'catalog';
  assert.match(resolvePost(custom, all).alt, /Kuroki/);
});
