// Render against the production editor so CLI and manual drafts use identical assets.
import { chromium } from 'playwright';
import { open, writeFile } from 'node:fs/promises';

const [source, destination, ...files] = process.argv.slice(2);
if (!source || !destination)
  throw Error('Usage: npm run studio:draft -- <draft.json|--catalog> <new-output-file> [local portraits...]');
const catalog = source === '--catalog';
const password = process.env.THUMBNAIL_STUDIO_PASSWORD;
if (!password) throw Error('Set THUMBNAIL_STUDIO_PASSWORD privately.');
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
  if (input.version !== 'thumbnail-week/1' && files.length)
    throw Error('Loose images require a thumbnail week');
}
const url = 'https://whykusanagi.xyz/tools/thumbnail-generator/studio/';
const browser = await chromium.launch({ channel: 'chrome' });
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
