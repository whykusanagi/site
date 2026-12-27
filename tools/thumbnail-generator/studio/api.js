import { resolveWeek } from './hosted.js';
export { resolveWeek };
export { indexVibes } from './naming.js';
export { selectVibe, heroCatalog } from './heroes.js';
// Hosted portraits resolve by content ID. Local artwork can still be supplied explicitly.
import { check } from './contract.js';
import { importArt, digest } from './heroes.js';
import { batch } from './render.js';
import { zip } from './zip.js';
import { verifySession } from './session.js';

export { check, digest as portraitId };

export async function renderWeek(manifest, files = []) {
  const week = await resolveWeek(manifest);
  const errors = check(week);
  if (errors.length) throw Error(errors.join('\n'));
  if (new Blob([JSON.stringify(week)]).size > 65536) throw Error('Manifest exceeds 64 KiB');
  for (const file of files) await importArt(file);
  const result = await batch(week);
  return { archive: await zip(result.files), receipt: result.receipt };
}

export { postCatalog, renderPost } from './posts/api.js';
export { studioCapabilities as postCapabilities, graphicSchema } from './graphic-contract.js';
export { previewGraphic } from './graphics.js';
export { resolvePost, schema as postSchema } from './posts/contract.js';

// Strict preview uses the same pinned assets and fit checks as export.
export async function previewPost(input) {
  await verifySession();
  const { compose } = await import('./posts/api.js');
  return compose(input);
}

// Automation always provides its own history. A browser's favorites and
// recent selections must not affect an agent replay.
export async function renderDraft(input, { recentIds = [], files = [] } = {}) {
  if (input?.version === 'studio-graphic/1') return (await import('./graphics.js')).renderGraphic(input, files);
  if (input?.version === 'studio-post/1') return (await import('./posts/api.js')).renderPost(input);
  if (input?.version === 'thumbnail-week/1') return renderWeek(await resolveWeek(input, recentIds), files);
  throw Error('Expected thumbnail-week/1, studio-post/1 or studio-graphic/1');
}
