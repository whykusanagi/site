import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { schema, resolvePost } from '../tools/thumbnail-generator/studio/posts/contract.js';
import { renderDraft } from '../tools/thumbnail-generator/studio/api.js';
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

test('Unedited recipe alt is preserved and edited posts omit terminal text',()=>{
 const data=structuredClone(catalog);
 data.models.celeste_milltina.posts[0].alt='A handwritten description';
 const input={version:example.version,model:'queen',seed:1,layout:'panel',recipe:'sample'};
 assert.equal(resolvePost(input,data).alt,'A handwritten description');
 const edited=resolvePost({...input,headline:'New day',lines:'SAMPLE.SYS'},data);
 assert.match(edited.alt,/New day/);
 assert.doesNotMatch(edited.alt,/SYS|handwritten/);
 assert.throws(()=>resolve({...example,gifts:[{name:'A',value:0}]}),/positive integer/);
});
