import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as envelope from '@whykusanagi/corrupted-theme/lipsync';
import { modelKeys } from '../src/3d/models.js';
import { lines, makeMouth } from '../src/3d/voice.js';

test('every outfit ships a portrait and captioned voice clips', () => {
  assert.deepEqual(Object.keys(lines).sort(), modelKeys().sort());
  for (const key of modelKeys()) {
    const portrait = readFileSync('assets/celeste/' + key + '.webp');
    assert.equal(portrait.toString('ascii', 8, 12), 'WEBP');
    assert.ok(lines[key].length > 1);
    for (const [name, text] of lines[key]) {
      assert.match(name, /^[a-z-]+$/);
      assert.ok(text.trim());
      const data = readFileSync('assets/celeste/' + name + '.mp3');
      assert.ok(data.length > 1024);
      assert.ok(data.toString('ascii', 0, 3) === 'ID3' || data[0] === 255);
    }
  }
});

test('the model responds to speech, keeps its other expressions and settles in silence', () => {
  let input = 0;
  const analyser = { fftSize: 1024, getFloatTimeDomainData: b => b.fill(input) };
  const mouth = makeMouth(analyser, envelope);
  let value;
  const frame = () => mouth({
    setValue(name, weight) {
      assert.equal(name, 'aa');
      assert.ok(weight >= 0 && weight <= 1);
      value = weight;
    },
  }, 1 / 60);
  frame();
  assert.equal(value, 0);
  input = -.2;
  frame();
  const opening = value;
  assert.ok(opening > 0 && opening < 1);
  frame();
  assert.ok(value > opening);
  input = 0;
  for (let i = 0; i < 30; i++) frame();
  assert.ok(value < .001);
});

test('speaking neutralizes every pose without changing the wardrobe or saved face', async () => {
  const { POSES, expressionEntries } = await import('../src/3d/poses.js');
  for (const pose of Object.values(POSES)) {
    const original = Object.entries(pose.expressions);
    assert.deepEqual(expressionEntries(pose.expressions, true),
      original.filter(([name]) => name === 'Skirt OFF'));
    assert.deepEqual(expressionEntries(pose.expressions, false), original);
  }
});
