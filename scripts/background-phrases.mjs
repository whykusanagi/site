// Ship the pinned theme's phrase pools with the static editor. No runtime CDN fetch.
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export function backgroundPhrases() {
  const data = JSON.parse(readFileSync('node_modules/@whykusanagi/corrupted-theme/src/data/phrases.json', 'utf8'));
  const lines = ['// Generated from Corrupted Theme by npm run theme:sync.'];
  for (const key of ['sfw', 'nsfw']) {
    const pool = Object.values(data[key]).flatMap(lang => Object.values(lang).flat());
    if (!pool.length || pool.some(line => typeof line !== 'string' || !line.trim())) {
      throw new Error('Invalid theme phrase pool ' + key);
    }
    lines.push('export const LEWD_PHRASES_' + key.toUpperCase() + ' = ' + JSON.stringify(pool, null, 2) + ';');
  }
  return lines.join('\n') + '\n';
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  writeFileSync('tools/background-generator/phrases.js', backgroundPhrases());
}
