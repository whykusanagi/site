import { expressionId } from './labels.js';
import { expand } from './compact.js';
import { check } from './contract.js';

const idPattern = /^art-[a-f0-9]{64}$/;
async function get(path) {
  const response = await fetch('./api/' + path, {
    credentials: 'same-origin',
    mode: 'same-origin',
    redirect: 'error',
  });
  if (response.status === 401) throw Error('Unlock Studio again to load artwork.');
  if (response.status === 429) throw Error('Too many artwork requests. Try again in a minute.');
  if (response.status === 404 && path.startsWith('original/'))
    throw Error(path.slice(9) + ' is not in the hosted catalog. For loose artwork, add the original file.');
  if (!response.ok) throw Error('Hosted artwork unavailable. For local art, add the original image first.');
  return response;
}
export async function hostedImage(id, preview = false) {
  if (!idPattern.test(id)) throw Error('Invalid artwork ID');
  const res = await get((preview ? 'preview/' : 'original/') + id);
  const blob = await res.blob();
  if (!['image/webp', 'image/png'].includes(blob.type) || blob.size > 41943040)
    throw Error('Invalid hosted image.');
  const file = new File([blob], id + (blob.type === 'image/png' ? '.png' : '.webp'), { type: blob.type });
  const head = res.headers.get('X-Studio-Head');
  if (head) file.head = JSON.parse(head);
  return file;
}

let catalog;
export function hostedRows(refresh = false) {
  if (refresh || !catalog)
    catalog = get('index')
      .then((r) => r.json())
      .then((items) =>
        (Array.isArray(items) ? items : expand(items)).map((item, i) => ({
          ...item,
          expression: expressionId(item.expression),
          hosted: true,
          key: 'hosted/' + i + '/' + item.id,
          openFile: () => hostedImage(item.id),
        })),
      )
      .catch((e) => {
        catalog = null;
        throw e;
      });
  return catalog;
}

const filters = ['model', 'vibe', 'outfit', 'variant', 'expression', 'pose', 'crop', 'rating'];
function validateFilter(obj, allowed = filters) {
  if (
    !obj ||
    typeof obj !== 'object' ||
    Array.isArray(obj) ||
    Object.entries(obj).some(
      ([key, v]) => !allowed.includes(key) || typeof v !== 'string' || !v || v.length > 160,
    )
  )
    throw Error('Invalid art filters. See api/contract.');
}

// Resolve an optional art direction into ordinary, portable thumbnail-week/1 events.
export function chooseArt(input, rows, recent = []) {
  const week = structuredClone(input);
  const { artDirection } = week;
  delete week.artDirection;
  if (
    !artDirection ||
    typeof artDirection !== 'object' ||
    Array.isArray(artDirection) ||
    !Array.isArray(week.events) ||
    week.events.length > 28
  )
    throw Error('Expected artDirection and up to 28 events.');
  const { avoidRecent = true, ...shared } = artDirection;
  validateFilter(shared);
  if (shared.expression) shared.expression = expressionId(shared.expression);
  if (typeof avoidRecent !== 'boolean' || !Array.isArray(recent) || !recent.every((id) => idPattern.test(id)))
    throw Error('Invalid recent portrait list or avoidRecent flag');
  const used = new Set(avoidRecent ? recent : []);
  for (const event of week.events) if (event?.portrait) used.add(event.portrait);
  for (const event of week.events) {
    if (event?.type === 'rest' || event?.portrait) continue;
    if (!event || typeof event !== 'object') throw Error('Invalid stream event');
    const { art = {}, vibe } = event;
    if (art?.vibe && vibe && art.vibe !== vibe) throw Error(event.id + ' conflicts with art.vibe');
    delete event.art;
    delete event.vibe;
    const match = { ...art, ...(vibe === undefined ? {} : { vibe }) };
    validateFilter(art);
    validateFilter(match);
    if (match.expression) match.expression = expressionId(match.expression);
    for (const [key, value] of Object.entries(shared)) {
      if (match[key] && match[key] !== value) throw Error(event.id + ' conflicts with weekly ' + key);
      match[key] = value;
    }
    let compatible = rows;
    for (const k of filters) {
      const v = match[k];
      if (!v) continue;
      const subset = compatible.filter(
        (row) =>
          (k === 'expression' ? expressionId(row[k]) : row[k]) === v ||
          (k === 'outfit' && row.outfitAliases?.includes(v)),
      );
      if (k === 'outfit' && !match.model && new Set(subset.map((row) => row.outfit)).size > 1)
        throw Error(
          'Include model for the ambiguous outfit alias "' + v + '" or choose a canonical outfit ID.',
        );
      if (!subset.length) {
        const values = [...new Set(compatible.map((row) => row[k]).filter(Boolean))].sort();
        throw Error(
          event.id +
            ' has no match for ' +
            k +
            ' "' +
            v +
            '". Available: ' +
            (values.slice(0, 60).join(', ') || 'none') +
            (values.length > 60 ? ' … see api/catalog' : ''),
        );
      }
      compatible = subset;
    }
    const candidates = compatible.filter((row) => !used.has(row.id));
    if (!candidates.length)
      throw Error('No unused matching artwork for ' + event.id + '. Adjust the filters.');
    if (!Number.isSafeInteger(event.seed) || event.seed < 0)
      throw Error('Supply an integer seed for ' + event.id);
    const selected = candidates[event.seed % candidates.length];
    event.portrait = selected.id;
    event.framing ??= { mode: 'cutout', zoom: 100, x: 0, y: 0 };
    used.add(selected.id);
  }
  const errors = check(week);
  if (errors.length) throw Error(errors.join('\n'));
  return week;
}
export function storedIds(key) {
  try {
    const value = JSON.parse(localStorage.getItem('studio.' + key) || '[]');
    return Array.isArray(value) ? value.filter((v) => idPattern.test(v)) : [];
  } catch {
    return [];
  }
}
export async function resolveWeek(input, recent = storedIds('recent')) {
  if (new Blob([JSON.stringify(input)]).size > 65536) throw Error('Manifest exceeds 64 KiB');
  return input?.artDirection !== undefined
    ? chooseArt(input, await hostedRows(), recent)
    : structuredClone(input);
}
