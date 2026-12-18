import { readFileSync, writeFileSync } from 'node:fs';
import { allPages, cleanUrl, indexablePages } from './lib/pages.mjs';
import { discovery } from './lib/discovery.mjs';
import { layout } from './lib/layout.mjs';

const published = new Set(indexablePages());
const region = /<!-- search -->[\s\S]*?<!-- \/search -->/;
for (const file of allPages()) {
  const source = readFileSync(file, 'utf8');
  let html = layout(source, cleanUrl(file));
  if (published.has(file)) {
    if (!region.test(html)) throw Error('Missing search markers in ' + file);
    html = html.replace(region, () => discovery(file, html));
  }
  if (html !== source) writeFileSync(file, html);
}
