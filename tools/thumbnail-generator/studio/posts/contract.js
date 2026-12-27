export const models = { queen: 'celeste_milltina', princess: 'princess_celeste_chiffon', kuroki: 'kuroki' };
export const thanksFigures = { [models.queen]: 'a30/shot_4', [models.princess]: 'p22/shot_6' };
export const layouts = ['thanks', 'panel', 'stack', 'vertical', 'chopped', 'closeup', 'thirst', 'report'];
export const sections = ['raids', 'gifts', 'bits'];
const panelLimits = {
  thanks: 0,
  report: 0,
  chopped: 0,
  panel: 18,
  vertical: 12,
  stack: 6,
  thirst: 8,
  closeup: 15,
};
const headlineLimit = (layout) => ({ thanks: 2, report: 2, stack: 5 })[layout] ?? 1;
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
const label = (n) => ({ ...str(n), pattern: '^(?=.*\\S)[^\\r\\n\\t]+$' });
const series = (items, minItems, maxItems) => ({ type: 'array', items, minItems, maxItems });
const amount = { type: 'number', minimum: 0, maximum: 999999999 };
const pair = ['label', 'value'];
const chart = object(
  {
    type: { enum: ['horizontal', 'vertical', 'line', 'comparison'] },
    title: label(60),
    previousLabel: label(14),
    currentLabel: label(14),
    points: series(
      object(
        {
          label: label(32),
          previous: int(0, amount.maximum),
          value: { ...amount, minimum: -amount.maximum },
          detail: label(24),
        },
        pair,
      ),
      1,
      8,
    ),
  },
  ['type', 'title', 'points'],
);
chart.if = { properties: { type: { const: 'line' } } };
chart.then = { properties: { points: { minItems: 2 } } };
chart.else = { properties: { points: { items: { properties: { value: { minimum: 0 } } } } } };
chart.allOf = [
  {
    if: { properties: { type: { const: 'comparison' } } },
    then: {
      required: ['previousLabel', 'currentLabel'],
      properties: {
        points: {
          items: {
            required: ['previous'],
            properties: { value: { type: 'integer' }, detail: false },
          },
        },
      },
    },
    else: {
      properties: {
        previousLabel: false,
        currentLabel: false,
        points: { items: { properties: { previous: false } } },
      },
    },
  },
];
const report = object(
  {
    style: { enum: ['compact'] },
    artwork: { enum: ['seal', 'queen', 'catalog'] },
    kicker: label(40),
    date: label(24),
    badge: label(10),
    metrics: series(object({ label: label(32), value: label(16) }, pair), 1, 3),
    charts: series(chart, 1, 3),
    note: object({ title: label(60), text: label(170) }, ['title', 'text']),
  },
  ['charts'],
);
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
    report,
    raids: rows(0),
    gifts: rows(1),
    bits: rows(1),
  },
  ['version', 'model', 'layout', 'seed'],
);
schema.if = { properties: { layout: { const: 'report' } } };
schema.then = {
  required: ['report', 'headline'],
  properties: {
    headline: { pattern: '^[^\\r\\n\\t]*\\S[^\\r\\n\\t]*(?:\\n[^\\r\\n\\t]*\\S[^\\r\\n\\t]*)?$' },
    subtitle: { pattern: '^[^\\r\\n\\t]*$' },
    footer: { pattern: '^[^\\r\\n\\t]*$' },
    lines: { const: '' },
    extra: { const: '' },
    recipe: false,
    back: false,
    raids: false,
    gifts: false,
    bits: false,
  },
  allOf: [
    {
      if: { properties: { report: { required: ['badge'] } } },
      then: {
        required: ['subtitle'],
        properties: { headline: { pattern: '^[^\\n]+$' }, subtitle: { pattern: '\\S' } },
      },
    },
    {
      if: { properties: { report: { required: ['artwork'], properties: { artwork: { const: 'queen' } } } } },
      then: { properties: { model: { const: 'queen' } } },
    },
    {
      if: {
        properties: { report: { required: ['artwork'], properties: { artwork: { const: 'catalog' } } } },
      },
      else: {
        properties: {
          figure: false,
          outfit: false,
          expression: false,
          zoom: { const: 100 },
          x: { const: 0 },
          y: { const: 0 },
        },
      },
    },
  ],
};
schema.else = { properties: { report: false } };

// Layouts exist independently of the optional recipes in each artwork collection.
export function postCapabilities() {
  const uses = {
    thanks: 'Named supporter credits. Supply at least one raid, gift or bits row.',
    panel: 'Character announcement with a side panel.',
    stack: 'Character announcement with a stacked headline.',
    vertical: 'Rotated poster typography. For columns use report with a vertical chart.',
    chopped: 'Character poster without a text panel.',
    closeup: 'Portrait poster with a narrow panel and vertical accent.',
    thirst: 'Paired poster. Select a distinct second figure with back or a recipe.',
    report: 'Metrics and charts. Supply headline and report.charts. Omit recipe and lines.',
  };
  const types = {
    horizontal: 'Category bars. Use nonnegative values.',
    vertical: 'Columns. Use nonnegative values.',
    line: 'Trend over at least two equally spaced observations. Signed values allowed.',
    comparison:
      'Paired bars and signed changes. Set distinct previousLabel and currentLabel. ' +
      'Supply nonnegative integer previous and value on every point. Omit detail.',
  };
  const { charts, artwork } = report.properties;
  const points = chart.properties.points;
  return {
    version: schema.properties.version.const,
    required: [...schema.required],
    models: Object.keys(models),
    pathsRelativeTo: 'tools/thumbnail-generator/studio/',
    contract: 'contract.txt',
    schema: 'posts/schema.json',
    layouts: layouts.map((layout) => ({
      layout,
      use: uses[layout],
      maxHeadlineLines: headlineLimit(layout),
      maxPanelLines: panelLimits[layout],
    })),
    report: {
      required: [...schema.then.required],
      requiredFields: [...report.required],
      artwork: [...artwork.enum],
      portrait: 'For the built-in Queen header set model and report.artwork to queen. Omit figure.',
      charts: { min: charts.minItems, max: charts.maxItems, required: [...chart.required] },
      points: { min: points.minItems, max: points.maxItems, required: [...points.items.required] },
      chartTypes: chart.properties.type.enum.map((type) => ({
        type,
        use: types[type],
        minPoints: type === 'line' ? chart.then.properties.points.minItems : points.minItems,
        example: type === 'comparison' ? 'posts/night.json' : 'posts/report.json',
      })),
    },
    examples: { thanks: 'posts/example.json', report: 'posts/report.json', comparison: 'posts/night.json' },
    comparison: { style: 'compact', example: '--example comparison', size: [1080, 1350] },
    access: {
      discovery: 'offline',
      catalog: 'authenticated',
      preview: 'authenticated',
      export: 'authenticated',
    },
  };
}

export function validate(v, s, path = 'post') {
  const fail = () => {
    throw Error(
      'Invalid ' +
        path +
        (path.startsWith('graphic') ? '. Check the graphic schema.' : '. Check posts/schema.json.'),
    );
  };
  if (s.oneOf) {
    const matches = s.oneOf.filter((option) => {
      try {
        validate(v, option, path);
        return true;
      } catch {
        return false;
      }
    });
    if (matches.length !== 1) throw Error('Invalid ' + path + '. Check the example and field types.');
    return;
  }
  if (s.const && v !== s.const) fail();
  if (s.enum && !s.enum.includes(v)) throw Error(path + ' must be one of ' + s.enum.join(', ') + '.');
  if (path.endsWith('.name') && (typeof v !== 'string' || !v.trim()))
    throw Error(path + ' must contain a nonblank supporter name.');
  if (s.type === 'object') {
    if (!v || typeof v !== 'object' || Array.isArray(v)) fail();
    for (const key of s.required) if (!Object.hasOwn(v, key)) throw Error('Missing ' + path + '.' + key);
    for (const [k, value] of Object.entries(v)) {
      if (!Object.hasOwn(s.properties, k)) throw Error('Unknown field ' + path + '.' + k);
      validate(value, s.properties[k], path + '.' + k);
    }
  }
  if (s.type === 'array') {
    if (!Array.isArray(v) || v.length < (s.minItems ?? 0) || v.length > s.maxItems)
      throw Error(path + ' needs ' + (s.minItems ?? 0) + ' to ' + s.maxItems + ' items.');
    v.forEach((item, i) => validate(item, s.items, path + '[' + i + ']'));
  }
  if (s.type === 'number' && (!Number.isFinite(v) || v < s.minimum || v > s.maximum))
    throw Error(path + ' must be a number from ' + s.minimum + ' to ' + s.maximum + '.');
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
// Let the headline reuse a displayed metric without copying its number.
export function reportHeadline({ headline, report }) {
  return headline.replace(/\{(\d+)\}/g, (_, index) => {
    const metric = report.metrics?.[Number(index) - 1];
    if (!metric) throw Error('Headline refers to missing metric ' + index + '.');
    return metric.value;
  });
}

export function changeLabel({ previous, value }) {
  const delta = value - previous;
  return delta > 0 ? '+' + delta : String(delta);
}

export function describe(post, pack, f, includePanel = true) {
  if (post.layout === 'report') {
    const { kicker, date, metrics, charts, note, artwork } = post.report;
    const list = (rows) =>
      rows
        ?.map(({ label, value, detail }) => label + ': ' + value + (detail ? ' (' + detail + ')' : ''))
        .join(', ');
    return [
      kicker,
      date,
      reportHeadline(post).replaceAll('\n', ' '),
      post.subtitle,
      post.report.badge,
      list(metrics),
      ...charts.map(({ type, title, points, previousLabel, currentLabel }) =>
        type === 'comparison'
          ? title +
            ', ' +
            previousLabel +
            ' to ' +
            currentLabel +
            ': ' +
            points
              .map((p) => p.label + ' ' + p.previous + ' to ' + p.value + ' (' + changeLabel(p) + ')')
              .join(', ')
          : title + ': ' + list(points),
      ),
      note?.title,
      note?.text,
      post.footer,
      artwork === 'queen' && 'Celeste in front of the Abyss seal',
      artwork === 'catalog' && pack.name + ' (' + (f.pose_name || f.pose) + ', ' + f.face + ')',
    ]
      .filter(Boolean)
      .join('. ')
      .replace(/([.!?])\. /g, '$1 ');
  }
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

export function resolvePost(input, catalog, preview = false) {
  return resolve(input, catalog, preview, false);
}

// Local previews never issue an artwork revision or open a saved catalog draft.
export function resolveBuiltinReport(input) {
  if (
    input?.version !== 'studio-post/1' ||
    input.layout !== 'report' ||
    input.model !== 'queen' ||
    input.revision !== undefined ||
    input.report?.artwork === 'catalog' ||
    (input.palette ?? 'pink') !== 'pink'
  )
    throw Error(
      'Offline reports need a new pink Queen or seal draft. Open pinned or catalog drafts in Post Studio.',
    );
  const pack = { handle: '@whyKusanagi', palettes: { pink: {} } };
  return resolve(input, { models: { [models.queen]: pack } }, false, true);
}

function resolve(input, { revision, models: packages }, preview, offline) {
  if (new Blob([JSON.stringify(input)]).size > 3000000) throw Error('Post exceeds 3 MB');
  validate(input, schema);
  if (input.revision !== undefined && input.revision !== revision)
    throw Error('Artwork revision changed. Use Posts > Load draft to review and save a new copy.');
  const pack = packages[models[input.model]],
    t = input.layout;
  if (!pack) throw Error('Unavailable model');
  if (t === 'report') {
    const data = input.report;
    if (!data) throw Error('Add post.report with at least one chart.');
    if (data.badge && (!input.subtitle?.trim() || input.headline?.includes('\n')))
      throw Error('A report badge needs a one-line headline and a subtitle.');
    if (data.style === 'compact') {
      if (
        data.artwork !== 'queen' ||
        (input.palette ?? 'pink') !== 'pink' ||
        !data.badge ||
        data.metrics ||
        data.note ||
        data.charts.length !== 2 ||
        data.charts.some((c) => c.type !== 'comparison')
      )
        throw Error(
          'Compact needs the pink Queen header, a badge and two comparison charts without metrics or a note.',
        );
    }
    data.charts.forEach(({ type, points, previousLabel, currentLabel }, i) => {
      const path = 'post.report.charts[' + i + '].points';
      if (type === 'comparison') {
        if (!previousLabel || !currentLabel || previousLabel.trim() === currentLabel.trim())
          throw Error('Chart ' + (i + 1) + ' needs distinct previousLabel and currentLabel.');
        points.forEach((point, j) => {
          if (point.previous === undefined || !Number.isInteger(point.value) || point.detail !== undefined)
            throw Error(path + '[' + j + '] needs integer previous and value counts without detail.');
        });
      } else if (previousLabel || currentLabel || points.some((p) => p.previous !== undefined))
        throw Error('Use the comparison chart for previous counts and period labels.');
      if (type === 'line' && points.length < 2) throw Error(path + ' needs at least two line points.');
      if (type !== 'line' && points.some((p) => p.value < 0))
        throw Error(path + ' needs nonnegative bar values.');
    });
    if (
      input.lines ||
      input.extra ||
      ['recipe', 'back', ...sections].some((key) => Object.hasOwn(input, key))
    )
      throw Error('Use report fields for this layout. Remove recipes, panels, second poses and supporters.');
    if (pack.handle && input.footer?.toLowerCase().includes(pack.handle.toLowerCase()))
      throw Error('The handle is automatic. Use the footer for a source.');
    if (
      !input.headline ||
      input.headline.split('\n').length > 2 ||
      input.headline.split('\n').some((line) => !line.trim()) ||
      /[\r\t]/.test(input.headline) ||
      /[\r\n\t]/.test((input.subtitle || '') + (input.footer || ''))
    )
      throw Error('Use one or two headline lines and single-line subtitle and footer fields.');
    reportHeadline(input);
    if (data.artwork === 'queen' && input.model !== 'queen')
      throw Error('The built-in Queen portrait requires model queen.');
    if (data.artwork !== 'catalog') {
      if (
        ['figure', 'outfit', 'expression'].some((key) => Object.hasOwn(input, key)) ||
        input.x ||
        input.y ||
        (input.zoom !== undefined && input.zoom !== 100)
      )
        throw Error('Set report.artwork to catalog to select or frame artwork.');
      const post = { ...defaults(null, t), palette: 'pink', ...input };
      if (!offline) post.revision = revision;
      if (!Object.hasOwn(pack.palettes, post.palette)) throw Error('Unknown palette');
      post.alt ||= describe(post, pack);
      validate(post, schema);
      return post;
    }
  } else if (input.report) throw Error('Report data requires the report layout.');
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
      ? pool.find((f) => f.id === thanksFigures[models[input.model]])
      : null;
  const f = fallback || pool[input.seed % pool.length];
  if (!f) throw Error('No matching figure. Check model, outfit, expression and ID.');
  const post = {
    ...defaults(recipe, t),
    palette: recipe?.palette || (t === 'report' ? 'pink' : 'purple'),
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
  if (post.headline.split('\n').length > headlineLimit(t)) throw Error('Too many headline lines');
  if (post.lines.split('\n').filter(Boolean).length > panelLimits[t])
    throw Error('Too many panel lines for this layout');
  if (t === 'closeup' && Array.from(post.extra).length > 12) throw Error('Shorten the vertical accent');
  if (post.extra && !['closeup', 'thirst'].includes(t)) throw Error('Accent requires closeup or thirst');
  post.alt ||= describe(post, pack, f);
  validate(post, schema);
  return post;
}
