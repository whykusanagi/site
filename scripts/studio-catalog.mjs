import { createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import { compact } from '../tools/thumbnail-generator/studio/compact.js';
import { schema } from '../tools/thumbnail-generator/studio/contract.js';

const encode = (value) => Buffer.from(JSON.stringify(value));
const fields = ['model', 'vibe', 'outfit', 'variant', 'expression', 'pose', 'crop', 'rating'];
const unique = (rows, field) => [...new Set(rows.map((r) => r[field]).filter(Boolean))].sort();

export function catalogFiles(rows, refs, publishedIds = []) {
  const files = new Map();
  const counts = {};
  const shards = new Map();
  for (const row of rows) {
    const digest = row.id.slice(4);
    const ref = refs[digest];
    if (
      !/^art-[a-f0-9]{64}$/.test(row.id) ||
      !ref ||
      !/^[a-f0-9]{64}$/.test(ref[0]) ||
      !ref.slice(1, 4).every((n) => Number.isSafeInteger(n) && n >= 0) ||
      !ref[2] ||
      !ref[3] ||
      !['image/png', 'image/webp'].includes(ref[4])
    )
      throw Error('Missing verified asset: ' + row.id);
    const prefix = digest[0];
    if (!shards.has(prefix)) shards.set(prefix, {});
    shards.get(prefix)[digest] = row.head ? [...ref.slice(0, 5), row.head] : ref;
    counts[row.model] = (counts[row.model] || 0) + 1;
  }
  // Recuts leave earlier drafts replayable without adding stale results to search.
  for (const digest of publishedIds) {
    if (!refs[digest]) throw Error('Previously published artwork is missing from storage.');
    const prefix = digest[0];
    if (!shards.has(prefix)) shards.set(prefix, {});
    shards.get(prefix)[digest] ??= refs[digest];
  }
  for (const [prefix, data] of shards) files.set('refs/' + prefix + '.json', encode(data));
  const facets = Object.fromEntries(fields.map((field) => [field, unique(rows, field)]));
  for (const vibe of facets.vibe) {
    if (!/^[a-zA-Z0-9_-]+$/.test(vibe)) throw Error('Invalid vibe');
    files.set('search/' + vibe + '.json', encode(rows.filter((r) => r.vibe === vibe)));
  }
  files.set('index.json.gz', gzipSync(encode(compact(rows))));
  files.set('manifest.json.gz', gzipSync(encode(rows)));
  const contract = {
    version: 'thumbnail-art/1',
    review: 'needs_review',
    methods: ['GET', 'HEAD'],
    routes: ['contract', 'catalog', 'index', 'manifest', 'search', 'preview/{id}', 'original/{id}'],
    search: {
      exact: fields,
      limit: [1, 48],
      offset: 'Zero-based match index',
      order: 'vibe, then source order',
    },
    usage:
      'Use item.id for event.portrait with framing. Call renderWeek in the authenticated Studio browser. All content is for human review before posting.',
    schema,
  };
  files.set('contract.json', encode(contract));
  const hash = createHash('sha256');
  for (const [key, bytes] of files) hash.update(key).update(bytes);
  const revision = hash.digest('hex');
  const aliasTargets = new Map();
  for (const row of rows)
    for (const alias of row.outfitAliases || []) {
      if (!aliasTargets.has(alias)) aliasTargets.set(alias, new Set());
      aliasTargets.get(alias).add(row.outfit);
    }
  const summary = {
    version: contract.version,
    revision,
    entries: rows.length,
    compact: true,
    expressionLabels: Object.fromEntries(
      rows.filter((r) => r.expression && r.expressionLabel).map((r) => [r.expression, r.expressionLabel]),
    ),
    distinct: new Set(rows.map((row) => row.id)).size,
    outfitAliases: [...aliasTargets.keys()],
    ambiguousOutfits: [...aliasTargets].filter(([, ids]) => ids.size > 1).map(([alias]) => alias),
    counts,
    facets,
    review: contract.review,
  };
  return { revision, files, summary };
}
