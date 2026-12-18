#!/usr/bin/env node
/** After deployment, check each public social image against the released file. */
import { readFileSync } from 'node:fs';
import { indexablePages, ORIGIN } from './lib/pages.mjs';

const urls = new Set();
for (const file of indexablePages()) {
  const html = readFileSync(file, 'utf8');
  const image = html.match(/<meta property="og:image" content="([^"]+)"/)?.[1];
  if (!image?.startsWith(ORIGIN + '/assets/share/')) throw Error('Missing share image on ' + file);
  urls.add(image);
}

for (const url of urls) {
  try {
    const res = await fetch(url);
    if (!res.ok || !res.headers.get('content-type')?.startsWith('image/jpeg')) {
      throw Error('Unexpected response ' + res.status);
    }
    const bytes = Buffer.from(await res.arrayBuffer());
    if (!bytes.equals(readFileSync(new URL(url).pathname.slice(1)))) throw Error('Unexpected image bytes');
    console.log('OK', url);
  } catch (err) {
    console.error('ERR', url, err.message);
    process.exitCode = 1;
  }
}
