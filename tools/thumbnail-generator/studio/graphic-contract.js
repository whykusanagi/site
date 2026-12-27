import { cardExamples } from './card-presets.js';
import { presets } from './palette.js';
import { validate, postCapabilities } from './posts/contract.js';

export const graphicVersion = 'studio-graphic/1';
const base = { version: graphicVersion, seed: 421, portrait: 'queen' };
export const examples = {
  thumbnail: {
    ...base,
    layout: 'thumbnail',
    series: 'Story night',
    headline: 'Into the abyss',
    portraitSide: 'right',
    preset: 'corrupted',
  },
  yap: {
    ...base,
    layout: 'yap',
    kicker: 'YAP · Design notes',
    headline: 'Building a\nbetter overlay',
    subtitle: 'Keeping chat readable on a busy stream',
  },
  discord: { ...base, layout: 'discord' },
  'discord-card': cardExamples['nikke-1'],
  guide: {
    ...base,
    layout: 'guide',
    locale: 'en',
    kicker: 'Studio · Quick start',
    headline: 'Export a',
    subtitle: 'thumbnail',
    summary: [
      'Use a single image for an unscheduled video.',
      'Pick a portrait and write a short title that fits on two lines.',
      ['Save the editable draft. ', { style: 'accent', text: 'Check it at feed size.' }],
    ],
    steps: [
      {
        title: 'Choose the thumbnail template',
        lines: ['In Graphics, select Thumbnail.', [{ style: 'choice', text: 'Start with the example.' }]],
      },
      {
        title: 'Edit the title and series',
        lines: ['Use a short headline and a clear series label.', [{ style: 'code', text: 'Story night' }]],
      },
      {
        title: 'Check the draft settings',
        code: ['portrait: queen', 'preset: corrupted', 'portraitSide: right'],
      },
      {
        title: 'Review the preview and export',
        lines: ['Check the full image, then download the draft ZIP.'],
      },
    ],
    note: [
      [{ style: 'accent', text: 'Before posting, ' }, 'check the title, portrait and contrast.'],
      'Keep the original JSON so you can edit it later.',
    ],
    footer: 'Thumbnail Studio',
    source: 'whykusanagi.xyz',
  },
};
export const comparisonExample = {
  version: 'studio-post/1',
  layout: 'report',
  model: 'queen',
  seed: 421,
  palette: 'pink',
  headline: '240 votes',
  subtitle: 'Up from 200 last week',
  footer: 'Sample poll · Votes per round',
  report: {
    style: 'compact',
    artwork: 'queen',
    kicker: 'Community poll',
    date: 'Round 2',
    badge: '+20%',
    charts: [
      ['By game', ['Racing', 90, 100], ['Puzzle', 70, 90], ['Rhythm', 40, 50]],
      ['By day', ['Friday', 80, 70], ['Saturday', 60, 100], ['Sunday', 60, 70]],
    ].map(([title, ...rows]) => ({
      type: 'comparison',
      title,
      previousLabel: 'Week 1',
      currentLabel: 'Week 2',
      points: rows.map(([label, previous, value]) => ({ label, previous, value })),
    })),
  },
};
const text = (maxLength) => ({ type: 'string', maxLength, pattern: '^(?=.*\\S)[^\\x00-\\x1f]+$' });
const obj = (properties, required = Object.keys(properties)) => ({
  type: 'object',
  additionalProperties: false,
  properties,
  required,
});
const arr = (items, minItems, maxItems) => ({ type: 'array', items, minItems, maxItems });
const labels = { caption: { type: 'string', maxLength: 4000 }, alt: { type: 'string', maxLength: 2000 } };
const span = {
  oneOf: [text(150), obj({ style: { enum: ['bold', 'accent', 'choice', 'code'] }, text: text(150) })],
};
const line = { oneOf: [text(150), arr(span, 1, 12)] };
const stepTitle = {
  ...text(100),
  pattern: '^(?![Ss][Tt][Ee][Pp]\\s*\\d+\\s*[:.)])(?=.*\\S)[^\\x00-\\x1f]+$',
};
const standardStep = obj({ title: stepTitle, lines: arr(line, 1, 2) });
const step = { oneOf: [standardStep, obj({ title: stepTitle, code: arr(text(120), 1, 3) })] };
const fields = {
  thumbnail: {
    headline: text(30),
    series: text(22),
    preset: { enum: presets },
    portraitSide: { enum: ['left', 'right'] },
  },
  yap: {
    kicker: text(42),
    headline: { type: 'string', maxLength: 80, pattern: '^[^\\r\\n\\t]+(\\n[^\\r\\n\\t]+)?$' },
    subtitle: text(95),
  },
  discord: {},
  'discord-card': {
    card: { enum: Object.keys(cardExamples) },
    portrait: {
      oneOf: [
        { enum: ['queen', 'bunny', 'bodycon'] },
        { type: 'string', maxLength: 68, pattern: '^art-[0-9a-f]{64}$' },
      ],
    },
    kicker: text(26),
    headline: text(32),
    status: text(24),
  },
  guide: {
    locale: { enum: ['en', 'ja-JP', 'ko-KR', 'es'] },
    kicker: text(45),
    headline: text(40),
    subtitle: text(50),
    summary: arr(line, 1, 3),
    steps: { ...arr(step, 4, 4), prefixItems: [standardStep, standardStep, step, standardStep] },
    note: arr(line, 1, 2),
    footer: text(80),
    source: text(80),
  },
};
export const graphicSchema = {
  oneOf: Object.entries(fields).map(([layout, spec]) => {
    const props = {
      version: { const: graphicVersion },
      layout: { const: layout },
      seed: { type: 'integer', minimum: 0, maximum: 4294967295 },
      portrait: { enum: layout === 'guide' ? ['queen', 'seal'] : ['queen', 'bodycon', 'bunny'] },
      ...spec,
    };
    return obj({ ...props, ...labels }, Object.keys(props));
  }),
};
export const graphics = Object.fromEntries(
  Object.keys(fields).map((layout, i) => [
    layout,
    {
      version: graphicVersion,
      ...(layout === 'discord-card'
        ? {
            cards: cardExamples,
            purpose: 'Discord message header, reset, live alert or schedule. One card per slot.',
          }
        : {}),
      size:
        layout === 'discord-card'
          ? [1080, 320]
          : layout === 'guide'
            ? [1080, 1350]
            : layout === 'yap'
              ? [1200, 630]
              : [1920, 1080],
      required: graphicSchema.oneOf[i].required,
      example: '--example ' + layout,
    },
  ]),
);
export function validateGraphic(draft) {
  const spec = graphicSchema.oneOf.find((s) => s.properties.layout.const === draft?.layout);
  if (!spec) throw Error('Choose a graphic layout: ' + Object.keys(graphics).join(', '));
  if (
    draft.layout === 'guide' &&
    Array.isArray(draft.steps) &&
    draft.steps.some((s) => /^step\s*\d+\s*[:.)]/i.test(s?.title))
  )
    throw Error('Step numbers are automatic. Remove the Step N prefix from each title.');
  validate(draft, spec, 'graphic');
  if (draft.layout === 'yap' && draft.headline.split('\n').some((s) => !s.trim()))
    throw Error('Supply one or two headline lines.');
  if (draft.layout === 'guide' && draft.steps.some((s, i) => s.code && i !== 2))
    throw Error('The code block belongs in step 3. Use inline code elsewhere.');
  return draft;
}

export function studioCapabilities() {
  return {
    ...postCapabilities(),
    graphics,
    weekly: { version: 'thumbnail-week/1', size: [1920, 1080], example: 'week.json' },
    offline: {
      preview: '--preview draft.json new.png',
      schema: '--graphic-schema',
      supported:
        'Standalone graphics (provide the matching file for a custom card) and pink Queen reports with built-in Queen or seal. No saved revisions, catalog art or private credentials.',
    },
  };
}
