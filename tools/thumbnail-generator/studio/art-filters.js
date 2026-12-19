// Collection is the parent. Prefer the outfit (which may be locked) if a
// combination from the previous collection isn't available in the new one.
export const filters = ['outfit', 'vibe', 'crop', 'expression'];

export function filterArtwork(rows, group, selection, visible = () => true) {
  const collection = group ? rows.filter((row) => row.group === group) : rows;
  const active = {};
  let compatible = collection;
  for (const key of filters) {
    const value = selection[key];
    if (!value) continue;
    const matching = compatible.filter((row) => row[key] === value);
    if (matching.length) {
      active[key] = value;
      compatible = matching;
    }
  }

  const scoped = collection.filter(visible);
  const options = {};
  for (const key of filters) {
    // Ignore this menu's own selection so its other valid choices remain available.
    const other = Object.keys(active).filter((field) => field !== key);
    const choices = new Map();
    for (const row of scoped) {
      if (!row[key] || other.some((field) => row[field] !== active[field])) continue;
      choices.set(row[key], title(row, key));
    }
    // A search with no hits must not silently change a filter or unlock an outfit.
    if (active[key] && !choices.has(active[key])) choices.set(active[key], title(compatible[0], key));
    options[key] = [...choices].sort((a, b) => a[1].localeCompare(b[1]));
  }
  const keys = Object.keys(active);
  const hits = scoped.filter((row) => keys.every((key) => row[key] === active[key]));
  return { active, options, hits };
}

function title(row, key) {
  return key === 'outfit' ? row.outfitLabel || row.outfit : row[key];
}
