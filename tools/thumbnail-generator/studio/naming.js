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
  try {
    return JSON.parse(await file.text());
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

// Resolve only handles from the user's picker. Never fetch an index key.
export async function indexVibes(files) {
  const input = Array.from(files);
  const configs = input.filter((f) => f.name === 'vibes.json');
  if (configs.length > 1) throw Error('Choose just one vibes.json');
  const registry = configs.length ? validateRegistry(await readConfig(configs[0], 1)) : null;
  const folders = new Map();
  if (registry)
    for (const [id, profile] of Object.entries(registry.models)) {
      folders.set(profile.folder, { model: id, modelLabel: profile.label, ...sources(registry, id) });
    }
  const handles = new Map(input.map((f) => [pathOf(f), f]));
  const indexes = input.filter((f) => f.name === 'index.json' && !pathOf(f).split('/').includes('sheets'));
  if (!indexes.length) throw Error('Choose a model folder containing index.json or its parent folder.');
  const models = new Set();
  const rows = [],
    errors = [],
    seen = new Set();
  for (const index of indexes) {
    const data = await readConfig(index, 32);
    const character = data?.character;
    const prefix = pathOf(index).split('/').slice(0, -1);
    if (!component(character) || !Array.isArray(data.items) || prefix.at(-1) !== character)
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
      const file = handles.get([...prefix, ...parts.slice(2)].join('/'));
      if (!file || file.size !== bytes || !bytes || bytes > 40 * 1024 * 1024) {
        fail('Missing, oversized or incomplete still. Check the sync.');
        continue;
      }
      if (seen.has(key)) {
        fail('Repeated image key.');
        continue;
      }
      seen.add(key);
      const match = profile?.outfits.get(outfit);
      const expression = profile?.expressions.get(face);
      if (profile && (!match || !expression)) {
        fail('Add ' + (!match ? outfit : face) + ' to vibes.json for ' + model);
        continue;
      }
      rows.push({
        file,
        key,
        group: collections[model],
        model,
        modelLabel: profile?.modelLabel,
        ...(match ?? { outfit, variant: 'base' }),
        expression: expression ?? face,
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
