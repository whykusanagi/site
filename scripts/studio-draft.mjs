// Render against the production editor so CLI and manual drafts use identical assets.
import {
  studioCapabilities,
  examples,
  comparisonExample,
  graphicSchema,
} from '../tools/thumbnail-generator/studio/graphic-contract.js';
import { cardExamples } from '../tools/thumbnail-generator/studio/card-presets.js';
import { open, writeFile } from 'node:fs/promises';

// Wait for pipe consumers even when the full catalog of examples exceeds a pipe buffer.
async function printJson(value) {
  await new Promise((resolve, reject) =>
    process.stdout.write(JSON.stringify(value, null, 2) + '\n', (error) =>
      error ? reject(error) : resolve(),
    ),
  );
}
const preview = process.argv[2] === '--preview';
const [source, destination, ...files] = process.argv.slice(preview ? 3 : 2);
const help = `From the site checkout, choose a layout before selecting artwork.
  npm run --silent studio:draft -- --capabilities   Post layouts, charts and samples as JSON (offline)
  npm run --silent studio:draft -- --example <comparison|guide|thumbnail|yap|discord|discord-card>
  npm run --silent studio:draft -- --example discord-card [slot, e.g. live-2]
  npm run --silent studio:draft -- --graphic-schema
  npm run studio:draft -- --preview <draft.json> <new.png>   [card headshot] (offline)
  npm run studio:draft -- --catalog <new.json>      Private artwork and recipes (authenticated)
  npm run studio:draft -- <draft.json> <new.zip> [week portraits or one card headshot]
Use layout report for charts, including paired bars. Recipes are optional.
See tools/thumbnail-generator/studio/contract.txt for access, preview and review.`;
if (source === '--help' || source === '-h' || !source) {
  console.log(help);
  process.exit(source ? 0 : 1);
}
if (source === '--example' || source === '--graphic-schema') {
  if (source === '--example' && destination === 'discord-card' && files.length) {
    if (files.length !== 1 || !Object.hasOwn(cardExamples, files[0]))
      throw Error('Choose a card: ' + Object.keys(cardExamples).join(', '));
    await printJson(cardExamples[files[0]]);
    process.exit(0);
  }
  const sample =
    source === '--graphic-schema'
      ? graphicSchema
      : destination === 'comparison'
        ? comparisonExample
        : Object.hasOwn(examples, destination)
          ? examples[destination]
          : null;
  if (!sample) throw Error(help);
  await printJson(sample);
  process.exit(0);
}
if (source === '--capabilities') {
  await printJson(studioCapabilities());
  process.exit(0);
}
if (!destination) throw Error(help);
const catalog = source === '--catalog';
const password = process.env.THUMBNAIL_STUDIO_PASSWORD;
if (catalog && (preview || files.length)) throw Error(help);
if (!preview && !password)
  throw Error('Set THUMBNAIL_STUDIO_PASSWORD privately. For offline discovery use --capabilities.');
delete process.env.THUMBNAIL_STUDIO_PASSWORD;
let input;
if (!catalog) {
  const file = await open(source, 'r');
  try {
    const data = Buffer.alloc(3000001);
    let length = 0;
    while (length < data.length) {
      const { bytesRead } = await file.read(data, length, data.length - length);
      if (!bytesRead) break;
      length += bytesRead;
    }
    if (length === data.length) throw Error('Draft too large');
    input = JSON.parse(data.toString('utf8', 0, length));
  } finally {
    await file.close();
  }
  if (
    files.length &&
    (preview || input.version !== 'thumbnail-week/1') &&
    (input.version !== 'studio-graphic/1' || input.layout !== 'discord-card' || files.length !== 1)
  )
    throw Error(
      'Only one headshot is supported for a Discord message card. Other loose artwork requires a hosted thumbnail week.',
    );
}
if (preview) {
  const { previewFile } = await import('./studio-preview.mjs');
  console.log(JSON.stringify(await previewFile(input, destination, files)));
  process.exit(0);
}
const url = 'https://whykusanagi.xyz/tools/thumbnail-generator/studio/';
const { chromium } = await import('playwright');
const { studioBrowserOptions } = await import('./studio-preview.mjs');
const browser = await chromium.launch(studioBrowserOptions(input));
try {
  const page = await browser.newPage();
  const response = await page.goto(url);
  if (
    page.url() !== url ||
    response?.status() !== 401 ||
    (await page.locator('form').first().getAttribute('action')) !== new URL('unlock', url).pathname
  )
    throw Error('Expected the Studio login');
  const unlock = await page.request.post(url + 'unlock', {
    form: { password, file: '' },
    headers: { Origin: new URL(url).origin },
    maxRedirects: 0,
  });
  if (unlock.status() !== 303 || unlock.headers().location !== new URL(url).pathname)
    throw Error('Studio access denied');
  const login = await page.goto(url);
  if (page.url() !== url || !login?.ok()) throw Error('Studio session unavailable');
  const picker = await page.evaluateHandle(() =>
    Object.assign(document.createElement('input'), { type: 'file', multiple: true }),
  );
  if (files.length) await picker.asElement().setInputFiles(files);
  const receipt = await page.evaluate(
    async ({ input, catalog, picker }) => {
      const api = await import('./api.js');
      let archive, receipt;
      if (catalog) {
        const response = await fetch('./api/catalog');
        if (!response.ok) throw Error('Thumbnail catalog unavailable');
        const data = { posts: await api.postCatalog(), thumbnails: await response.json() };
        if (api.postCapabilities) data.postCapabilities = api.postCapabilities();
        archive = new Blob([JSON.stringify(data)]);
        receipt = { state: 'catalog', revision: data.posts.revision };
      } else {
        ({ archive, receipt } = await api.renderDraft(input, { files: picker.files }));
      }
      const link = document.createElement('a');
      link.download = catalog ? 'catalog.json' : 'draft.zip';
      link.href = URL.createObjectURL(archive);
      window.downloadDraft = () => link.click();
      return receipt;
    },
    { input, catalog, picker },
  );
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.evaluate(() => window.downloadDraft()),
  ]);
  await writeFile(destination, await download.createReadStream(), { flag: 'wx', mode: 0o600 });
  console.log(JSON.stringify(receipt));
} finally {
  await browser.close();
}
