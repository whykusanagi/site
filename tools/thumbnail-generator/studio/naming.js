import { expressionId, expressionLabel } from './labels.js';
// The registry is chosen alongside private stills. Its source names never become URLs.
const collections = { queen: 'Queen', princess: 'Princess' };
const slug = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const valid = (value) => typeof value === 'string' && value.length <= 48 && slug.test(value);
const text = (value) =>
  typeof value === 'string' && value.trim() && value.length <= 160 && !/[\x00-\x1f/\\]/.test(value);
function entries(map, where) {
  if (!map || typeof map !== 'object' || Array.isArray(map) || !Object.keys(map).length)
    throw Error('Expected a nonempty map in ' + where);
  const rows = Object.entries(map);
  if (!rows.every(([id]) => valid(id))) throw Error('Invalid ID in ' + where);
  return rows;
}

export function validateRegistry(data) {
  if (data?.version !== 'thumbnail-vibes/1') throw Error('Expected thumbnail-vibes/1 in vibes.json');
  const folders = new Set();
  for (const [id, model] of entries(data.models, 'models')) {
    const folder = model?.folder;
    if (
      !Object.hasOwn(collections, id) ||
      !text(model?.label) ||
      !text(folder) ||
      !/^[a-z0-9_-]+$/.test(folder) ||
      folders.has(folder)
    )
      throw Error('Check model label and unique folder for ' + id);
    folders.add(folder);
  }
  function checkSources(map, where) {
    for (const [model, source] of entries(map, where))
      if (!Object.hasOwn(data.models, model) || !text(source))
        throw Error('Invalid model or source for ' + where);
  }
  for (const [id, outfit] of entries(data.outfits, 'outfits')) {
    if (!text(outfit?.label)) throw Error('Missing outfit label for ' + id);
    for (const [variant, sources] of entries(outfit.variants, id))
      checkSources(sources, id + ' / ' + variant);
  }
  for (const [id, sources] of entries(data.expressions, 'expressions')) checkSources(sources, id);
  return data;
}

async function readConfig(file, limit) {
  if (file.size > limit * 1024 * 1024) throw Error(file.name + ' exceeds ' + limit + ' MiB');
  const source = await file.text();
  try {
    return JSON.parse(source);
  } catch {
    throw Error('Check the JSON syntax in ' + file.name);
  }
}

function sources(registry, model) {
  const outfits = new Map(),
    expressions = new Map();
  function add(map, key, value) {
    if (!key) return;
    if (map.has(key)) throw Error('Ambiguous source in vibes.json for ' + model + ' / ' + key);
    map.set(key, value);
  }
  for (const [outfit, row] of Object.entries(registry.outfits))
    for (const [variant, roots] of Object.entries(row.variants))
      add(outfits, roots[model], { outfit, variant, outfitLabel: row.label });
  for (const [id, faces] of Object.entries(registry.expressions)) add(expressions, faces[model], id);
  return { outfits, expressions };
}

const component = (value) => typeof value === 'string' && /^[a-zA-Z0-9_-]{1,160}$/.test(value);
const pathOf = (f) => f.webkitRelativePath || f.name;

async function optional(lookup) {
  try {
    return await lookup();
  } catch (error) {
    if (error.name !== 'NotFoundError') throw error;
    return null;
  }
}

async function readFile(dir, name) {
  return (await dir.getFileHandle(name)).getFile();
}

// Stop at each model's index. Never enumerate its mood or outfit folders.
async function directorySources(root) {
  const direct = await optional(() => readFile(root, 'index.json'));
  if (direct) return { indexes: [{ index: direct, dir: root }] };
  const config = await optional(() => readFile(root, 'vibes.json'));
  const parent = (await optional(() => root.getDirectoryHandle('vibes'))) ?? root;
  const indexes = [];
  for await (const dir of parent.values()) {
    if (dir.kind !== 'directory' || dir.name === 'sheets' || !component(dir.name)) continue;
    const index = await optional(() => readFile(dir, 'index.json'));
    if (index) indexes.push({ index, dir });
  }
  return { config, indexes };
}

// Keep compatibility with automation that already supplies a FileList.
function fileSources(files) {
  const input = Array.from(files);
  const configs = input.filter((f) => f.name === 'vibes.json');
  if (configs.length > 1) throw Error('Choose just one vibes.json');
  const handles = new Map(input.map((f) => [pathOf(f), f]));
  const indexes = input
    .filter((f) => f.name === 'index.json' && !pathOf(f).split('/').includes('sheets'))
    .map((index) => ({ index, prefix: pathOf(index).split('/').slice(0, -1) }));
  return { config: configs[0], handles, indexes };
}

export async function vibeFile(row) {
  return row.file ?? row.openFile();
}

async function openStill(dir, vibe, outfit, name, bytes) {
  try {
    const mood = await dir.getDirectoryHandle(vibe);
    const folder = await mood.getDirectoryHandle(outfit);
    const file = await readFile(folder, name);
    if (file.size === bytes) return file;
  } catch (error) {
    if (error.name !== 'NotFoundError') throw error;
  }
  throw Error('Still missing or changed. Refresh after the export finishes.');
}

export async function indexVibes(input, wardrobe) {
  const { config, handles, indexes } =
    input.kind === 'directory' ? await directorySources(input) : fileSources(input);
  const registry = config ? validateRegistry(await readConfig(config, 1)) : null;
  const folders = new Map();
  if (registry)
    for (const [id, profile] of Object.entries(registry.models)) {
      folders.set(profile.folder, { model: id, modelLabel: profile.label, ...sources(registry, id) });
    }
  if (!indexes.length) throw Error('Choose a model folder containing index.json or its parent folder.');
  const models = new Set();
  const rows = [],
    errors = [],
    seen = new Set();
  for (const { index, dir, prefix } of indexes) {
    const data = await readConfig(index, 32);
    const character = data?.character;
    if (!component(character) || !Array.isArray(data.items) || (dir?.name ?? prefix.at(-1)) !== character)
      throw Error('Index character must match its model folder.');
    const profile = folders.get(character);
    if (registry && !profile) throw Error('Add ' + character + ' to vibes.json before loading this folder.');
    const model =
      profile?.model ??
      (/^princess(?:_|$)/.test(character)
        ? 'princess'
        : /^(?:queen|celeste_milltina)$/.test(character)
          ? 'queen'
          : null);
    if (!model) throw Error('Include vibes.json to identify ' + character);
    if (models.has(model)) throw Error('Choose only one index per model.');
    models.add(model);
    const moods = new Map(
      (Array.isArray(data.vibes) ? data.vibes : []).map((v) => [
        v.id,
        typeof v.words === 'string' ? v.words.slice(0, 512) : '',
      ]),
    );
    for (const item of data.items) {
      const { key, vibe, pose, face, crop, outfit, bytes } = item ?? {};
      const parts = typeof key === 'string' ? key.split('/') : [];
      const fail = (message) => errors.push({ key, message });
      if (
        parts.length !== 5 ||
        parts[0] !== 'vibes' ||
        parts[1] !== character ||
        parts[2] !== vibe ||
        ![vibe, pose, face, parts[3]].every(component) ||
        !text(outfit) ||
        !['full', 'bust'].includes(crop) ||
        parts[4] !== pose + '__' + face + (crop === 'bust' ? '__bust' : '') + '.webp'
      ) {
        fail('Invalid path or mismatched pose, expression or crop.');
        continue;
      }
      if (
        (item.w !== undefined || item.h !== undefined) &&
        (![item.w, item.h].every((n) => Number.isSafeInteger(n) && n > 0) || item.w * item.h > 50000000)
      ) {
        fail('Invalid dimensions or over 50 megapixels.');
        continue;
      }
      const file = handles?.get([...prefix, ...parts.slice(2)].join('/'));
      if (
        (!dir && file?.size !== bytes) ||
        !Number.isSafeInteger(bytes) ||
        bytes < 1 ||
        bytes > 40 * 1024 * 1024
      ) {
        fail('Missing, oversized or incomplete still. Check the sync.');
        continue;
      }
      if (seen.has(key)) {
        fail('Repeated image key.');
        continue;
      }
      seen.add(key);
      const match = wardrobe?.forRoot(model, outfit) ?? profile?.outfits.get(outfit);
      const expression = profile?.expressions.get(face);
      if (profile && (!match || !expression)) {
        fail('Add ' + (!match ? outfit : face) + ' to vibes.json for ' + model);
        continue;
      }
      rows.push({
        ...(dir ? { openFile: () => openStill(dir, vibe, parts[3], parts[4], bytes) } : { file }),
        key,
        group: collections[model],
        model,
        modelLabel: profile?.modelLabel,
        ...(match ?? { outfit, variant: 'base' }),
        rating: match?.rating ?? 'unreviewed',
        ...(Array.isArray(item.head) && item.head.length === 2 && item.head.every(Number.isFinite)
          ? { head: item.head }
          : {}),
        expression: expressionId(expression ?? face),
        expressionLabel: expressionLabel(expression ?? face),
        pose,
        poseLabel: text(item.pose_name) ? item.pose_name : pose,
        vibe,
        crop,
        words: moods.get(vibe) || '',
      });
    }
  }
  return { rows, errors, models, registered: !!registry };
}
