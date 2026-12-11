// Run: node --test scripts/celeste-modules.test.mjs
// Checks the public article's seven module sources and both sigil spellings.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

test('all seven Celeste sections own a module, including both Abysslings sigils', () => {
  const html = readFileSync(new URL('../celeste.html', import.meta.url), 'utf8');
  const sections = [...html.matchAll(/<section\b[^>]*data-pose="[^"]+"[^>]*>([\s\S]*?)<\/section>/g)];
  assert.equal(sections.length, 7);
  for (const [, section] of sections) {
    assert.equal([...section.matchAll(/<aside\b[^>]*class="module(?:\s[^"]*)?"/g)].length, 1);
  }
  const abyss = sections.find(([, section]) => section.includes('MY ABYSSLINGS'))[1];
  const module = abyss.match(/<aside\b[^>]*>([\s\S]*?)<\/aside>/)[1];
  assert.ok(module.includes('チホメエネソ'));
  assert.ok(module.includes('チホメ゠エネソ'));
  assert.match(module, /<button\b[^>]*aria-pressed="false"[^>]*>Decode<\/button>/);
});
