import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { allPages, cleanUrl } from './lib/pages.mjs';
import { layout } from './lib/layout.mjs';

// These surfaces are embedded in captures or streaming software.
const renderTargets = new Set([
  'subathon-tracker.html',
]);
const links = (markup) => [...markup.matchAll(/<a\b[^>]*\bhref="([^"]+)"/g)].map((m) => m[1]);
for (const file of allPages()) {
  if (renderTargets.has(file)) continue;
  test(file + ' has accessible static navigation and policy links', () => {
    const html = readFileSync(file, 'utf8');
    assert.ok(layout(html, cleanUrl(file)) === html, 'Run npm run og-cards to refresh the layout');
    const header = html.match(/<header data-site-nav[\s\S]*?<\/header>/g) ?? [];
    const footer = html.match(/<footer data-site-footer[\s\S]*?<\/footer>/g) ?? [];
    assert.equal(header.length, 1);
    assert.equal(footer.length, 1);
    assert.deepEqual(links(header[0]), [
      '/',
      '/',
      '/celeste',
      '/tools',
      '/music',
      '/wallpapers',
      '/doujin',
      '/blog/',
      '/links',
    ]);
    for (const path of ['/privacy', '/terms', '/dmca', '/refunds'])
      assert.ok(links(footer[0]).includes(path), path);
    const skip = html.match(/<a class="skip" href="#([^"]+)"/)?.[1];
    assert.ok(skip && html.includes('id="' + skip + '"'), 'Skip link must reach its target');
    assert.ok(/src="\/assets\/js\/(nav|refresh)\.js"/.test(html), 'Mobile menu script');
    assert.ok(html.includes('href="/assets/css/navigation.css"'));
  });
}

test('Homepage pins link to the featured public projects listed in the directory', () => {
  const repos = (html) =>
    new Set(
      links(html)
        .filter((href) => href.startsWith('https://github.com/whykusanagi/'))
        .map((url) => url.split('/')[4]),
    );
  const pins = repos(readFileSync('index.html', 'utf8'));
  const directory = repos(readFileSync('tools.html', 'utf8'));
  assert.deepEqual(
    pins,
    new Set([
      'celeste-cli',
      'celeste-for-claude',
      'corrupted-theme',
      'zero-context-validation',
      'nikke_malware',
      'VTuberHub',
    ]),
  );
  for (const pin of pins) assert.ok(directory.has(pin), pin);
});

test('Background generator uses the pinned theme phrase pools offline', async () => {
  const { backgroundPhrases } = await import('./background-phrases.mjs');
  assert.equal(readFileSync('tools/background-generator/phrases.js', 'utf8'), backgroundPhrases());
});
