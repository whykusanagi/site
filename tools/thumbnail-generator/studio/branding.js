import { swatches, presetId } from './palette.js';
import { brand } from './theme.js';
export { brand, surfaces } from './theme.js';
export const theme = Object.freeze(
  Object.fromEntries(
    Object.entries(swatches).map(([id, grade]) => [id, { ...grade, hex: grade.hex ?? '#ff8ec0' }]),
  ),
);
export function inkFor(key) {
  const id = presetId(key),
    grade = theme[id];
  if (!grade) throw Error('Unknown preset ' + key);
  return {
    ...grade,
    id,
    light:
      {
        amber: brand.magenta2,
        gold: brand.magenta2,
        sapphire: grade.hex,
        jade: grade.hex,
        pearl: swatches.amethyst.hex,
      }[id] ?? brand.purple,
  };
}
