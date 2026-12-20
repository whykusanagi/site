// Dictionary-encode repeated outfit, pose and mood metadata. Preserve row order
// because existing weekly art directions select by seed modulo available rows.
export function compact(rows) {
  const keys = [...new Set(rows.flatMap((row) => Object.keys(row)))];
  const columns = keys.map((key) => {
    if (key === 'id' || key === 'head') return { key, values: rows.map((row) => row[key]) };
    const index = new Map(),
      dictionary = [];
    const values = rows.map((row) => {
      if (row[key] === undefined) return -1;
      const code = JSON.stringify(row[key]);
      if (!index.has(code)) {
        index.set(code, dictionary.length);
        dictionary.push(row[key]);
      }
      return index.get(code);
    });
    return { key, dictionary, values };
  });
  return { entries: rows.length, columns };
}
export function expand({ entries, columns }) {
  const rows = Array.from({ length: entries }, () => ({}));
  for (const { key, dictionary, values } of columns) {
    if (['__proto__', 'prototype', 'constructor'].includes(key)) throw Error('Invalid catalog column');
    values.forEach((v, i) => {
      if (v !== null && v !== -1) rows[i][key] = dictionary ? dictionary[v] : v;
    });
  }
  return rows;
}
