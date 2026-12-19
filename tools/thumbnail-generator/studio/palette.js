import { grades } from './theme.js';
export const swatches = Object.freeze({
  corrupted: { name: 'Corrupted', label: 'Brand' },
  ...Object.fromEntries(grades.map((grade) => [grade.name.toLowerCase(), grade])),
});
export const aliases = Object.freeze({ eclipse: 'orchid', frost: 'sapphire', flare: 'gold' });
export function presetId(key) {
  return Object.hasOwn(aliases, key) ? aliases[key] : key;
}
export const presets = Object.keys(swatches);
