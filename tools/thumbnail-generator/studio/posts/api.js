import { models, sections, resolvePost } from './contract.js';
import { renderReport } from './report.js';
import { render, totals } from './render.js';
import { verifySession } from '../session.js';
import { sha256 } from '../heroes.js';
import { zip } from '../zip.js';
const base = new URL('../api/posts/', import.meta.url);
let catalog;
async function get(path) {
  const res = await fetch(new URL(path, base), { mode: 'same-origin', redirect: 'error' });
  if (!res.ok)
    throw Error(
      res.status === 401 ? 'Unlock Studio again.' : 'Post artwork unavailable (' + res.status + ').',
    );
  return res;
}
export function postCatalog() {
  return (catalog ??= get('catalog')
    .then(async (r) => ({ revision: r.headers.get('X-Studio-Revision'), models: await r.json() }))
    .catch((e) => {
      catalog = null;
      throw e;
    }));
}
export function imageURL(key, preview = false) {
  if (!/^[0-9a-f]{64}$/.test(key)) throw Error('Invalid artwork key');
  return new URL((preview ? 'preview/' : 'image/') + key, base).href;
}
const cache = new Map();
async function image(key) {
  if (!key) return null;
  if (!cache.has(key)) {
    if (cache.size >= 12) cache.delete(cache.keys().next().value);
    cache.set(
      key,
      (async () => {
        const img = new Image();
        if (key.startsWith('data:image/')) img.src = key;
        else {
          const blob = await (await get('image/' + key)).blob();
          if ((await sha256(blob)) !== key) throw Error('Artwork changed. Refresh Studio.');
          return createImageBitmap(blob);
        }
        await img.decode();
        return img;
      })().catch((e) => {
        cache.delete(key);
        throw e;
      }),
    );
  }
  return cache.get(key);
}
export async function compose(input, preview = false) {
  const catalog = await postCatalog();
  const post = resolvePost(input, catalog, preview),
    pack = catalog.models[models[post.model]];
  const figure = pack.figures.find((f) => f.id === post.figure),
    back = pack.figures.find((f) => f.id === post.back);
  const recipe = pack.posts.find((p) => p.id === post.recipe);
  const groups = sections.map((k) => post[k] || []);
  const flags = [figure, back]
    .filter(Boolean)
    .flatMap((f) => [f.xrisk ? 'Check pose' : null, f.review !== 'usable' ? 'Review ' + f.id : null])
    .filter(Boolean);
  if (recipe?.nudity) flags.push('Sensitive reference');
  const [art, secondary, photos] = await Promise.all([
    image(figure?.key),
    image(back?.key),
    Promise.all(groups.map((g) => Promise.all(g.map((a) => image(a.photo))))),
    document.fonts.ready,
  ]);
  if (post.layout === 'report') {
    const result = await renderReport(post, pack, figure, art);
    return { ...result, post, flags, counts: totals(groups) };
  }
  const result = render(
    {
      ...post,
      figure,
      back,
      groups,
      handle: pack.handle,
      palette: pack.palettes[post.palette],
      lines: post.lines.split('\n').filter(Boolean),
      motif: recipe?.recipe?.motif || 'moon',
      strips: recipe?.recipe?.strips,
    },
    art,
    secondary,
    photos,
  );
  return { ...result, post, flags, counts: totals(groups) };
}
export async function renderPost(input) {
  await verifySession();
  const { post, canvas, issues, flags, counts } = await compose(input);
  if (issues.length) throw Error(issues.join(' · '));
  const png = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!png) throw Error('PNG export failed');
  const receipt = {
    version: post.version,
    renderer: 'post-studio/1',
    state: 'needs_review',
    revision: post.revision,
    layout: post.layout,
    figure: post.figure,
    seed: post.seed,
    flags,
    ...(post.report && {
      charts: post.report.charts.map(({ type, points }) => ({ type, count: points.length })),
    }),
    inherited: post.recipe
      ? ['headline', 'subtitle', 'lines', 'footer', 'extra', 'caption', 'palette'].filter(
          (k) => post[k] && !Object.hasOwn(input, k),
        )
      : [],
    totals: Object.fromEntries(sections.map((k, i) => [k, counts[i]])),
    width: canvas.width,
    height: canvas.height,
    sha256: await sha256(png),
  };
  const json = (v) => new Blob([JSON.stringify(v, null, 2)]);
  const archive = await zip([
    ['post.png', png],
    ['post.json', json(post)],
    ['caption.txt', new Blob([post.caption])],
    ['alt.txt', new Blob([post.alt])],
    ['receipt.json', json(receipt)],
  ]);
  return { archive, receipt, post, png };
}
