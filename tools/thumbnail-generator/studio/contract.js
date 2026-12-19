import { presets, aliases } from './palette.js';
export const dateAt = (iso, i) =>
  new Date(Date.parse(iso + 'T00:00Z') + i * 86400000).toISOString().slice(0, 10);
export const day = (d) =>
  new Date(d + 'T00:00Z').toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' });
const obj = (properties) => ({
  type: 'object',
  additionalProperties: false,
  required: Object.keys(properties),
  properties,
});
const date = { type: 'string', format: 'date', pattern: '^20[0-9]{2}-[0-9]{2}-[0-9]{2}$' };
const text = (maxLength) => ({
  type: 'string',
  minLength: 1,
  maxLength,
  pattern: '^[!-~](?:[ -~]*[!-~])?$',
});
const shared = { id: { type: 'string', pattern: '^[a-z0-9][a-z0-9_-]{0,47}$' }, date };
const active = obj({
  ...shared,
  type: { enum: ['stream', 'special', 'subathon'] },
  time: {
    type: 'string',
    description: 'Optional 24-hour UTC start, HH:MM. Omit until confirmed.',
    pattern: '^([01][0-9]|2[0-3]):[0-5][0-9]$',
  },
  headline: text(30),
  series: text(22),
  portraitSide: { enum: ['left', 'right'] },
  portrait: {
    type: 'string',
    pattern: '^(queen|bodycon|bunny|art-[a-f0-9]{64})$',
    maxLength: 68,
    description: 'Built-in portrait or art- followed by SHA-256 of a local image',
  },
  preset: {
    enum: [...presets, ...Object.keys(aliases)],
    description:
      'Use ' + presets.join(', ') + '. Accepted for older drafts only: eclipse, frost, flare.',
  },
  seed: { type: 'integer', minimum: 0, maximum: 4294967295 },
});
active.required = active.required.filter((key) => key !== 'time');
const frame = obj({
  mode: { enum: ['cutout', 'illustration'] },
  zoom: { type: 'integer', minimum: 60, maximum: 400 },
  x: { type: 'integer', minimum: -100, maximum: 100 },
  y: { type: 'integer', minimum: -200, maximum: 100 },
});
active.properties.framing = frame;
active.if = { properties: { portrait: { pattern: '^art-', type: 'string' } } };
active.then = { required: ['framing'] };
active.else = { not: { required: ['framing'] } };
const rest = obj({ ...shared, type: { const: 'rest' } });
export const schema = {
  $schema: 'http://json-schema.org/draft-07/schema#',
  ...obj({
    version: { const: 'thumbnail-week/1' },
    weekOf: date,
    timeZone: {
      const: 'UTC',
      description:
        'All dates and times are UTC, including weekOf. Convert the source instant before selecting its date.',
    },
    events: {
      type: 'array',
      minItems: 1,
      maxItems: 28,
      items: { oneOf: [active, rest] },
      contains: active,
    },
  }),
};
export function check(w) {
  const errors = [],
    ids = new Set(),
    slots = new Set(),
    off = new Set(),
    activeDays = new Set();
  function test(s, v, k) {
    const error = (m) => errors.push(k + ' ' + m);
    if (s.const !== undefined && s.const !== v) error('must be ' + s.const);
    if (s.enum && !s.enum.includes(v)) error('choose ' + s.enum.join(', '));
    if (s.type === 'object') {
      if (!v || typeof v !== 'object' || Array.isArray(v)) return error('expected an object');
      for (const x of Object.keys(v)) if (!Object.hasOwn(s.properties, x)) error('unknown field ' + x);
      for (const [x, f] of Object.entries(s.properties))
        if (!Object.hasOwn(v, x)) {
          if (s.required.includes(x)) error('missing ' + x);
        } else test(f, v[x], k + '.' + x);
    }
    if (s.type === 'string') {
      if (
        typeof v !== 'string' ||
        v.length < (s.minLength ?? 1) ||
        v.length > (s.maxLength ?? 64) ||
        /[\r\n]/.test(v) ||
        (s.pattern && !new RegExp(s.pattern).test(v))
      )
        return error(
          k.endsWith('.portrait')
            ? 'unknown portrait ID'
            : s.maxLength
              ? 'use 1–' + s.maxLength + ' printable ASCII characters and trim spaces'
              : 'invalid value',
        );
      if (s.format === 'date' && (!Number.isFinite(Date.parse(v)) || dateAt(v, 0) !== v))
        error('invalid calendar date');
    }
    if (s.type === 'integer' && (!Number.isInteger(v) || v < s.minimum || v > s.maximum))
      error('expected integer between ' + s.minimum + ' and ' + s.maximum);
    if (s.type === 'array') {
      if (!Array.isArray(v) || !v.length || v.length > s.maxItems) return error('expected 1–28 entries');
      v.forEach((e, i) => test(e?.type === 'rest' ? rest : active, e, k + '[' + i + ']'));
    }
  }
  test(schema, w, 'week');
  if (errors.length) return errors;
  if (day(w.weekOf) !== 'Mon') errors.push('weekOf must be a Monday');
  w.events.forEach((e, i) => {
    const err = (m) => errors.push('events[' + i + '] ' + m);
    if (e.type !== 'rest' && e.portrait.startsWith('art-') !== Object.hasOwn(e, 'framing'))
      err('framing is required for local artwork only');
    if (e.date < w.weekOf || e.date > dateAt(w.weekOf, 6)) err('outside week');
    if (ids.has(e.id)) err('duplicate id');
    ids.add(e.id);
    const slot = e.date + '-' + (e.time ?? (e.type === 'rest' ? 'rest' : 'draft-' + e.id));
    if (slots.has(slot)) err('duplicate slot');
    slots.add(slot);
    if (e.type === 'rest') off.add(e.date);
    else activeDays.add(e.date);
  });
  if (!activeDays.size) errors.push('include at least one stream');
  for (const d of off) if (activeDays.has(d)) errors.push('rest conflicts with stream on ' + d);
  return errors;
}
