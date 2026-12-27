import { chromium } from 'playwright';
import { fileURLToPath } from 'node:url';
import { writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { builtins } from '../tools/thumbnail-generator/studio/heroes.js';

const base = '/tools/thumbnail-generator/studio/';
const origin = 'https://studio.invalid';
const art = new Set([
  base + 'seal.png',
  '/assets/celeste/abyss.webp',
  '/assets/refresh/church.webp',
  '/assets/refresh/sigil.png',
  ...Object.values(builtins).map((name) => '/assets/celeste/' + name + '.webp'),
]);

// Do not serve the checkout, login form or API routes. Only the bundled code and public artwork are needed.
export async function offlinePage(browser) {
  const page = await browser.newPage({ serviceWorkers: 'block' });
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url()),
      p = url.pathname;
    if (url.origin !== origin || route.request().method() !== 'GET') return route.abort();
    if (p === base)
      return route.fulfill({
        contentType: 'text/html',
        headers: { 'Content-Security-Policy': "img-src 'self' data:" },
        body: '<!doctype html><meta charset="utf-8">',
      });
    if (!art.has(p) && !(p.startsWith(base) && /^(posts\/)?[a-z-]+\.js$/.test(p.slice(base.length))))
      return route.abort();
    return route.fulfill({ path: fileURLToPath(new URL('..' + p, import.meta.url)) });
  });
  await page.goto(origin + base);
  return page;
}
// Keep production exports and preview references on the same canvas backend.
export function studioBrowserOptions(input) {
  // Two legacy headshot slots were originally rasterized with installed Chrome.
  if (input?.layout === 'discord-card') {
    if (input.portrait?.startsWith('art-') && ['nikke-1', 'lostsword-1'].includes(input.card))
      return { channel: 'chrome' };
    return {};
  }
  return input?.layout === 'guide' ? {} : { channel: 'chrome' };
}

export async function previewFile(input, destination, files = []) {
  if (!/\.png$/i.test(destination)) throw Error('Preview requires a new .png destination');
  const browser = await chromium.launch(studioBrowserOptions(input));
  try {
    const page = await offlinePage(browser);
    const picker = await page.evaluateHandle(() =>
      Object.assign(document.createElement('input'), { type: 'file' }),
    );
    if (files.length) await picker.asElement().setInputFiles(files);
    const result = await page.evaluate(
      async ({ draft, picker }) => {
        if (draft.layout === 'discord-card' && draft.portrait?.startsWith('art-') && !picker.files.length)
          throw Error('Supply the original headshot file for offline preview.');
        const { previewGraphic } = await import('./graphics.js');
        const { canvas, issues, alt } = await previewGraphic(draft, picker.files);
        if (issues.length) throw Error(issues.join(' · '));
        return { width: canvas.width, height: canvas.height, alt, data: canvas.toDataURL().split(',')[1] };
      },
      { draft: input, picker },
    );
    const bytes = Buffer.from(result.data, 'base64');
    await writeFile(destination, bytes, { flag: 'wx', mode: 0o600 });
    const sha256 = createHash('sha256').update(bytes).digest('hex');
    return {
      state: 'preview',
      layout: input.layout,
      width: result.width,
      height: result.height,
      sha256,
      alt: result.alt,
      browser: browser.version(),
    };
  } finally {
    await browser.close();
  }
}
