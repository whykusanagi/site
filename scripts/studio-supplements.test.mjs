import test from 'node:test';
import assert from 'node:assert/strict';
import { gzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import { retainThumbnails, retainPosts } from './studio-supplements.mjs';

test('A Unity refresh keeps standalone poses and excludes superseded Unity rows', async () => {
  const saved = { model: 'kuroki', crop: 'full' };
  const rows = [{ model: 'queen' }];
  const read = async () => gzipSync(JSON.stringify([{ model: 'princess' }, saved]));
  const previous = { counts: { kuroki: 1 }, revision: 'a'.repeat(64) };
  await retainThumbnails(previous, read, rows);
  assert.deepEqual(rows, [{ model: 'queen' }, saved]);
  await assert.rejects(retainThumbnails(previous, read, rows), /Inconsistent/);
  await assert.rejects(retainThumbnails({ counts: { kuroki: 2 } }, read, []), /Inconsistent/);
});

test('A post refresh keeps only referenced standalone images and fails closed on loss', async () => {
  const key = 'b'.repeat(64);
  const kuroki = { figures: [{ key }], posts: [] };
  const data = JSON.stringify({ kuroki, celeste_milltina: {} });
  const read = async () => gzipSync(data);
  const previous = {
    revision: createHash('sha256').update(data).digest('hex'),
    refs: { [key]: ['a'.repeat(64), 0, 12, 123], unused: [] },
  };
  const models = { celeste_milltina: { name: 'New' } };
  const refs = {};
  await retainPosts(previous, read, models, refs);
  assert.deepEqual(models, { celeste_milltina: { name: 'New' }, kuroki });
  assert.deepEqual(refs, { [key]: previous.refs[key] });
  await assert.rejects(retainPosts({ ...previous, refs: {} }, read, {}, {}), /Missing/);
  await assert.rejects(retainPosts(previous, async () => gzipSync('{}'), {}, {}), /integrity/);
});
