export const models = { queen: 'celeste_milltina', princess: 'princess_celeste_chiffon' };
export const layouts = ['thanks', 'panel', 'stack', 'vertical', 'chopped', 'closeup', 'thirst'];
export const sections = ['raids', 'gifts', 'bits'];
const str = (maxLength) => ({ type: 'string', maxLength });
const int = (minimum, maximum) => ({ type: 'integer', minimum, maximum });
const object = (properties, required = []) => ({
  type: 'object',
  additionalProperties: false,
  properties,
  required,
});
const rows = (n) => ({
  type: 'array',
  maxItems: 20,
  items: object(
    {
      name: { ...str(45), pattern: '\\S' },
      value: n ? int(1, 9999999) : str(45),
      photo: { ...str(100000), pattern: '^data:image/(webp|png);base64,[a-zA-Z0-9+/=]+$' },
    },
    ['name', 'value'],
  ),
});
export const schema = object(
  {
    version: { const: 'studio-post/1' },
    model: { enum: Object.keys(models) },
    layout: { enum: layouts },
    seed: int(0, 4294967295),
    revision: { ...str(64), pattern: '^[0-9a-f]{64}$' },
    recipe: str(160),
    figure: str(160),
    back: str(160),
    outfit: str(200),
    expression: str(100),
    palette: { enum: ['pink', 'purple', 'magenta', 'white', 'night', 'cyan'] },
    headline: str(90),
    subtitle: str(110),
    footer: str(100),
    lines: str(500),
    extra: str(50),
    caption: str(4000),
    alt: str(2000),
    zoom: int(60, 150),
    x: int(-260, 260),
    y: int(-260, 260),
    raids: rows(0),
    gifts: rows(1),
    bits: rows(1),
  },
  ['version', 'model', 'layout', 'seed'],
);
function validate(v, s, path = 'post') {
  const fail = () => {
    throw Error('Invalid ' + path + '. Check posts/schema.json.');
  };
  if (s.const && v !== s.const) fail();
  if (s.enum && !s.enum.includes(v)) throw Error(path + ' must be one of ' + s.enum.join(', ') + '.');
  if (path.endsWith('.name') && (typeof v !== 'string' || !v.trim()))
    throw Error(path + ' must contain a nonblank supporter name.');
  if (s.type === 'object') {
    if (!v || typeof v !== 'object' || Array.isArray(v)) fail();
    for (const key of s.required) if (!Object.hasOwn(v, key)) throw Error('Missing ' + path + '.' + key);
    for (const [k, value] of Object.entries(v)) {
      if (!Object.hasOwn(s.properties, k)) throw Error('Unknown field in ' + path);
      validate(value, s.properties[k], path + '.' + k);
    }
  }
  if (s.type === 'array') {
    if (!Array.isArray(v) || v.length > s.maxItems) fail();
    v.forEach((item, i) => validate(item, s.items, path + '[' + i + ']'));
  }
  if (s.type === 'integer' && (!Number.isInteger(v) || v < s.minimum || v > s.maximum))
    throw Error(
      path +
        ' must be ' +
        (s.minimum === 1 ? 'a positive integer' : 'an integer') +
        ' from ' +
        s.minimum +
        ' to ' +
        s.maximum +
        '.',
    );
  if (
    s.type === 'string' &&
    (typeof v !== 'string' || v.length > s.maxLength || (s.pattern && !new RegExp(s.pattern).test(v)))
  )
    fail();
}
const plain = (line) => (line || []).map((x) => x[0]).join('');
export function defaults(recipe, layout) {
  const r = recipe?.recipe || {};
  const thanks = layout === 'thanks';
  return {
    headline: thanks ? 'THANK YOU\nABYSS 感謝' : r.lines?.join('\n') || r.title || r.big || '',
    subtitle: r.sub || r.script || '',
    lines: (r.panel || r.chip || []).map(plain).join('\n'),
    extra: layout === 'thirst' ? plain(r.lock?.[0]) : r.column || '',
    footer: thanks ? 'CELESTE.SYS : SIGNAL END  //  感謝 ♥' : plain(r.footer),
    caption: recipe?.caption || '',
    zoom: 100,
    x: 0,
    y: 0,
  };
}
export function describe(post, pack, f, includePanel = true) {
  const recipe = pack.posts.find((r) => r.id === post.recipe);
  const base = defaults(recipe, post.layout);
  if (recipe?.alt) {
    const role = (key) => recipe.figures.find((f) => f.role === key)?.figure;
    if (
      role('front') === post.figure &&
      role('back') === post.back &&
      ['headline', 'subtitle', 'extra', 'lines', 'footer'].every((k) => post[k] === base[k])
    )
      return recipe.alt;
  }
  const content =
    post.layout === 'thanks'
      ? sections.map((key, i) =>
          post[key]?.length
            ? ['Raids', 'Gifted subs', 'Bits'][i] +
              ': ' +
              post[key].map((a) => a.name + ' (' + a.value + ')').join(', ')
            : '',
        )
      : includePanel && post.lines && post.lines !== base.lines
        ? post.lines.split('\n').map((line) => line.trim())
        : [];
  return [
    pack.name + ' in ' + (pack.wardrobe?.[post.outfit]?.outfitLabel || post.outfit),
    (f.pose_name || f.pose) + ' (' + f.face + ')',
    post.headline,
    post.subtitle,
    ...content,
  ]
    .filter(Boolean)
    .join('. ')
    .replaceAll('\n', ' ');
}
// Only the interactive editor may stage a different revision for owner review.
// Keep every supplied asset constraint, including both figures in paired drafts.
export function openDraft(input, catalog) {
  validate(input, schema);
  const previous = input.revision && input.revision !== catalog.revision ? input.revision : null;
  const post = resolvePost(previous ? { ...input, revision: catalog.revision } : input, catalog, true);
  // Older exports stored the generated description without the announcement.
  // Upgrade only that exact default, preserving handwritten descriptions.
  if (input.alt && post.lines) {
    const pack = catalog.models[models[post.model]];
    const figure = pack.figures.find((f) => f.id === post.figure);
    if (input.alt === describe(post, pack, figure, false)) post.alt = describe(post, pack, figure);
  }
  return { post, previous };
}

export function resolvePost(input, { revision, models: packages }, preview = false) {
  if (new Blob([JSON.stringify(input)]).size > 3000000) throw Error('Post exceeds 3 MB');
  validate(input, schema);
  if (input.revision !== undefined && input.revision !== revision)
    throw Error('Artwork revision changed. Use Posts > Load draft to review and save a new copy.');
  const pack = packages[models[input.model]],
    t = input.layout;
  if (!pack) throw Error('Unavailable model');
  if (input.outfit !== undefined && pack.wardrobe && !Object.hasOwn(pack.wardrobe, input.outfit)) {
    const aliases = Object.entries(pack.wardrobe).filter(
      ([, entry]) =>
        entry.outfit === input.outfit ||
        entry.outfitLabel === input.outfit ||
        entry.outfitAliases?.includes(input.outfit),
    );
    if (aliases.length > 1)
      throw Error('Choose a specific outfit variant: ' + aliases.map(([name]) => name).join(', '));
    if (aliases.length) input = { ...input, outfit: aliases[0][0] };
  }
  const recipe =
    input.recipe === undefined ? null : pack.posts.find((r) => r.id === input.recipe && r.template === t);
  if (recipe === undefined) throw Error('Unknown model or recipe for this layout');
  if (recipe && (recipe.handwritten || !Object.hasOwn(pack.palettes, recipe.palette)))
    throw Error('Reference only. Choose a complete recipe.');
  if (t !== 'thanks' && sections.some((k) => input[k]?.length))
    throw Error('Supporters require the thanks layout');
  if (t !== 'thirst' && input.back !== undefined) throw Error('Second figure requires the paired layout');
  const role = (key) => recipe?.figures.find((f) => f.role === key)?.figure;
  const requested = input.figure ?? (input.outfit || input.expression ? null : role('front'));
  const candidates = pack.figures.filter(
    (f) =>
      (requested == null || f.id === requested) &&
      (input.outfit === undefined || f.outfits.includes(input.outfit)) &&
      (input.expression === undefined || input.expression === f.face),
  );
  const preferred = candidates.filter((f) => f.review === 'usable' && !f.xrisk);
  const pool = (preferred.length ? preferred : candidates).sort((a, b) =>
    a.id < b.id ? -1 : a.id > b.id ? 1 : 0,
  );
  const fallback =
    t === 'thanks' && !input.outfit && !input.expression && requested == null
      ? pool.find((f) => f.id === (input.model === 'queen' ? 'a30/shot_4' : 'p22/shot_6'))
      : null;
  const f = fallback || pool[input.seed % pool.length];
  if (!f) throw Error('No matching figure. Check model, outfit, expression and ID.');
  const post = {
    ...defaults(recipe, t),
    palette: recipe?.palette || 'purple',
    ...input,
    revision,
    figure: f.id,
    outfit: input.outfit ?? f.outfit,
  };
  if (!Object.hasOwn(pack.palettes, post.palette)) throw Error('Unknown palette');
  if (t === 'thirst') {
    const other = input.back ?? role('back');
    const back = pack.figures.find((b) => b.id === other && b.id !== f.id);
    if (!back) throw Error('Choose a distinct second figure');
    post.back = back.id;
  }
  if (t === 'thanks') {
    if (!preview && !sections.some((k) => post[k]?.length)) throw Error('Add at least one supporter');
    if (post.lines || post.extra) throw Error('Use supporter rows for the thanks layout');
  }
  if (!post.headline.trim()) throw Error('Supply a headline or a complete starting recipe');
  if (post.headline.split('\n').length > (t === 'thanks' ? 2 : t === 'stack' ? 5 : 1))
    throw Error('Too many headline lines');
  if (
    post.lines.split('\n').filter(Boolean).length >
    { thanks: 0, chopped: 0, panel: 18, vertical: 12, stack: 6, thirst: 8, closeup: 15 }[t]
  )
    throw Error('Too many panel lines for this layout');
  if (t === 'closeup' && Array.from(post.extra).length > 12) throw Error('Shorten the vertical accent');
  if (post.extra && !['closeup', 'thirst'].includes(t)) throw Error('Accent requires closeup or thirst');
  post.alt ||= describe(post, pack, f);
  validate(post, schema);
  return post;
}
