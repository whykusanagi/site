import { resolveWeek } from './hosted.js';
export { resolveWeek };
export { indexVibes } from './naming.js';
export { selectVibe, heroCatalog } from './heroes.js';
// Hosted portraits resolve by content ID. Local artwork can still be supplied explicitly.
import { check } from './contract.js';
import { importArt, digest } from './heroes.js';
import { batch } from './render.js';
import { zip } from './zip.js';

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
