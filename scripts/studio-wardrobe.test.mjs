import test from 'node:test';
import assert from 'node:assert/strict';
import { gunzipSync } from 'node:zlib';
import { readFileSync } from 'node:fs';
import { parseWardrobe } from './studio-wardrobe.mjs';
import { catalogFiles } from './studio-catalog.mjs';
import { expand } from '../tools/thumbnail-generator/studio/compact.js';
import { resolvePost } from '../tools/thumbnail-generator/studio/posts/contract.js';
import { checkPortrait } from '../tools/thumbnail-generator/studio/heroes.js';
import { chooseArt } from '../tools/thumbnail-generator/studio/hosted.js';
const csv = [
  'model,unity_root,outfit_id,variant,public_name,post_alias,old_id,rating,note',
  'queen,source A,evening,base,Evening Dress,"Dress, long",old-a,unreviewed,internal',
  'princess,source B,evening,base,Evening Dress,Dress,old-b,suggestive,internal',
].join('\n');
const wardrobe = parseWardrobe('\uFEFF' + csv);
const sample = (name) => JSON.parse(readFileSync('tools/thumbnail-generator/studio/' + name + '.json'));
const hash = '1'.repeat(64);
const row = {
  id: 'art-' + hash,
  ...wardrobe.forRoot('queen', 'source A'),
  model: 'queen',
  vibe: 'hype',
  head: [103, 125],
};
test('Wardrobe maps raw Unity roots and post aliases separately for each character', () => {
  const plan = sample('week');
  const { portrait, ...stream } = plan.events[0];
  plan.events = [stream];
  for (const outfit of ['evening', 'old-a']) {
    assert.equal(chooseArt({ ...plan, artDirection: { outfit } }, [row]).events[0].portrait, row.id);
  }
  assert.throws(() => chooseArt({ ...plan, artDirection: { outfit: 'old-b' } }, [row]), /outfit.*evening/);
  assert.throws(() => chooseArt({ ...plan, artDirection: { rating: 'safe' } }, [row]), /rating.*unreviewed/);
  for (const [model, name, alias] of [
    ['queen', 'Dress, long', 'old-a'],
    ['princess', 'Dress', 'old-b'],
  ]) {
    const pack = {
      name: 'Demo',
      wardrobe: wardrobe.forPosts(model, [name]),
      figures: [{ id: 'foo', outfit: name, outfits: [name], face: 'smile', pose: 'wave' }],
      palettes: { purple: {} },
      posts: [],
    };
    const catalog = { revision: hash, models: { celeste_milltina: pack, princess_celeste_chiffon: pack } };
    for (const outfit of ['evening', alias, 'Evening Dress', name]) {
      const post = resolvePost({ ...sample('posts/example'), model, outfit }, catalog);
      assert.equal(post.outfit, name);
      assert.match(post.alt, /Demo in Evening Dress/);
    }
  }
});
test('Incomplete and ambiguous mapping changes stop the sync', () => {
  assert.throws(() => parseWardrobe(csv.replace('suggestive', 'auto')), /wardrobe row/);
  assert.throws(() => parseWardrobe(csv.replace('princess', 'queen')), /Ambiguous/);
  assert.throws(() => wardrobe.forRoot('queen', 'source B'), /Unity root/);
  assert.throws(() => wardrobe.forPosts('princess', ['Unknown']), /post alias/);
});
test('Packed index preserves order, head coordinates and unique counts without private CSV fields', () => {
  const entries = [row, { ...row, vibe: 'warm' }];
  const { files, summary } = catalogFiles(entries, { [hash]: [hash, 0, 10, 50, 'image/webp'] }, [hash]);
  assert.equal(summary.entries, 2);
  assert.equal(summary.distinct, 1);
  assert.deepEqual(JSON.parse(files.get('refs/1.json'))[hash][5], row.head);
  const data = gunzipSync(files.get('index.json.gz')).toString();
  assert.deepEqual(expand(JSON.parse(data)), entries);
  assert.doesNotMatch(data, /source A|internal/);
});
test('The portrait check follows mirrored framing and rejects hidden cutouts', () => {
  for (const left of [true, false]) {
    const shot = {
      left,
      cx: left ? 460 : 1460,
      top: 0,
      width: 1000,
      height: 1080,
      head: [500, 200],
      factor: 1,
      visiblePixels: 10000,
    };
    assert.equal(checkPortrait(shot), '');
    assert.match(checkPortrait({ ...shot, visiblePixels: 0 }), /hidden/);
    assert.match(checkPortrait({ ...shot, top: -300 }), /cropped/);
    const moved = { ...shot, width: 2600, height: 2808, factor: 2.6, cx: left ? 1390 : 530 };
    assert.match(checkPortrait(moved), /reset/);
    assert.match(checkPortrait({ ...moved, head: null }), /reset/);
  }
});
test('A historical alias with different meanings requires a model', () => {
  const plan = sample('week');
  const { portrait, ...stream } = plan.events[0];
  plan.events = [stream];
  const alternate = { ...row, model: 'princess', outfit: 'other', id: 'art-' + '2'.repeat(64) };
  const rows = [row, alternate];
  plan.artDirection = { outfit: 'old-a' };
  assert.throws(() => chooseArt(plan, rows), /Include model/);
  assert.equal(
    chooseArt({ ...plan, artDirection: { model: 'queen', outfit: 'old-a' } }, rows).events[0].portrait,
    row.id,
  );
  assert.equal(
    chooseArt({ ...plan, artDirection: { model: 'princess', outfit: 'old-a' } }, rows).events[0].portrait,
    alternate.id,
  );
});
