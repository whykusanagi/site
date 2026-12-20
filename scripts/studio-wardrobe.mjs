// Optional private wardrobe CSV. Only public labels, identifiers and explicit
// review decisions go into the catalogs. Never upload raw roots or working notes.
import { readFile } from 'node:fs/promises';
import { parse } from 'csv-parse/sync';
import { ratings } from '../tools/thumbnail-generator/studio/labels.js';

export async function readWardrobe(file = process.env.STUDIO_WARDROBE) {
  if (!file) return null;
  return parseWardrobe(await readFile(file, 'utf8'));
}

export function parseWardrobe(text) {
  const roots = new Map(),
    posts = new Map(),
    ids = new Set(),
    aliases = new Map();
  const rows = parse(text, { columns: true, bom: true, skip_empty_lines: true, trim: true });
  const slug = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
  const put = (table, key, value) => {
    if (table.has(key)) throw Error('Duplicate wardrobe mapping for ' + key);
    table.set(key, value);
  };
  if (!rows.length) throw Error('Empty wardrobe');
  for (const [i, row] of rows.entries()) {
    const {
      model,
      unity_root: root,
      outfit_id: outfit,
      variant,
      public_name: label,
      post_alias: post,
      old_id: old,
      rating = 'unreviewed',
    } = row;
    if (
      !['queen', 'princess'].includes(model) ||
      !root ||
      !label ||
      !outfit ||
      !variant ||
      !slug.test(outfit) ||
      !slug.test(variant) ||
      label.length > 160 ||
      /[\r\n]/.test(label) ||
      (old && !slug.test(old)) ||
      !ratings.includes(rating)
    )
      throw Error('Check wardrobe row ' + (i + 2));
    const key = model + '/' + outfit + '/' + variant;
    if (ids.has(key)) throw Error('Ambiguous wardrobe identity ' + key);
    ids.add(key);
    const value = { outfit, variant, outfitLabel: label, rating };
    if (old && old !== outfit) {
      value.outfitAliases = [old];
      put(aliases, model + '/' + old + '/' + variant, key);
    }
    if (row.status === 'owner' && row.mmd_key) {
      if (!/^[a-z0-9_]+$/.test(row.mmd_key)) throw Error('Invalid MMD key on row ' + (i + 2));
      value.outfitAliases = [...new Set([...(value.outfitAliases || []), row.mmd_key])];
    }
    put(roots, model + '/' + root, value);
    if (post) put(posts, model + '/' + post, value);
  }
  for (const key of aliases.keys()) if (ids.has(key)) throw Error('Conflicting wardrobe alias ' + key);
  return {
    forRoot(model, root) {
      const row = roots.get(model + '/' + root);
      if (!row) throw Error('Add Unity root to the wardrobe for ' + model + ' / ' + root);
      return row;
    },
    forPosts(model, names) {
      return Object.fromEntries(
        [...new Set(names)].map((name) => {
          const row = posts.get(model + '/' + name);
          if (!row) throw Error('Add post alias to the wardrobe for ' + model + ' / ' + name);
          return [name, row];
        }),
      );
    },
  };
}
