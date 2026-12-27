import { verifySession } from './session.js';
import { createFrameClock } from './theme.js';
import { times, startUTC } from './times.js';
import { check, day } from './contract.js';
import { builtins as paths, isLocal, readArt, placeArt, sha256 } from './heroes.js';
import { inkFor, brand, surfaces } from './branding.js';
const images = new Map();
async function load(url) {
  if (!images.has(url)) {
    let img = new Image();
    img.src = url;
    images.set(
      url,
      img
        .decode()
        .then(() => img)
        .catch(() => {
          images.delete(url);
          throw Error('Asset failed ' + url);
        }),
    );
  }
  return images.get(url);
}
const canvas = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });
export async function draw(e) {
  const { id, hex: accent, light } = inkFor(e.preset);
  const [background, seal, mark] = await Promise.all(
    [
      '/assets/' + (id === 'sapphire' ? 'refresh/church' : 'celeste/abyss') + '.webp',
      new URL('seal.png', import.meta.url).href,
      '/assets/refresh/sigil.png',
    ].map(load),
  );
  const local = isLocal(e.portrait);
  const art = local
    ? await readArt(e.portrait)
    : await load('/assets/celeste/' + paths[e.portrait] + '.webp');
  const c = canvas(1920, 1080),
    x = c.getContext('2d', { willReadFrequently: true }),
    left = e.portraitSide === 'left';
  const rng = createFrameClock({ seed: e.seed }).rngAt('stars');
  const rect = (col, a, b, w, h) => {
    x.fillStyle = col;
    x.fillRect(a, b, w, h);
  };
  const line = (col, x1, y1, x2, y2, n) => {
    x.strokeStyle = col;
    x.lineWidth = n;
    x.beginPath();
    x.moveTo(x1, y1);
    x.lineTo(x2, y2);
    x.stroke();
  };
  const star = (a, b, r, col) => {
    x.save();
    x.translate(a, b);
    x.beginPath();
    x.moveTo(0, -r);
    for (let k = 0; k < 4; k++) {
      x.quadraticCurveTo(r * 0.11, -r * 0.11, r, 0);
      x.rotate(Math.PI / 2);
    }
    x.fillStyle = col;
    x.fill();
    x.restore();
  };
  const { purple, magenta2 } = brand,
    base = '#0d0b16',
    white = '#fff9ff',
    gold = '#ffe0aa';
  const serif = 'Georgia,"Times New Roman",serif';
  x.imageSmoothingQuality = 'high';
  x.textRendering = 'geometricPrecision';
  rect(base, 0, 0, 1920, 1080);
  const scale = Math.max(1920 / background.width, 1080 / background.height);
  x.globalAlpha = 0.72;
  x.drawImage(
    background,
    (1920 - background.width * scale) / 2,
    (1080 - background.height * scale) / 2,
    background.width * scale,
    background.height * scale,
  );
  x.globalAlpha = 1;
  const center = left ? 465 : 1450;
  let g = x.createRadialGradient(center, 410, 20, center, 410, 1290);
  g.addColorStop(0, light + 'ac');
  g.addColorStop(0.5, light + '50');
  g.addColorStop(1, base + 'b0');
  rect(g, 0, 0, 1920, 1080);
  x.save();
  x.globalCompositeOperation = 'screen';
  x.globalAlpha = 0.65;
  x.drawImage(seal, center - 747, -190, 1494, 1494);
  x.restore();
  for (let i = 0; i < 150; i++) {
    let a = rng() * 1920,
      b = rng() * 1080,
      r = 1 + rng() * 3;
    if (i % 16) rect(white + '77', a, b, r, r);
    else star(a, b, r * 4, white + 'cc');
  }
  g = x.createLinearGradient(left ? 1920 : 0, 150, left ? 500 : 1420, 350);
  g.addColorStop(0, base + 'fa');
  g.addColorStop(0.56, base + 'd7');
  g.addColorStop(1, base + '00');
  rect(g, 0, 0, 1920, 1080);
  // Keep the byline and title clear. Constellation accents hug the seal.
  x.save();
  x.shadowColor = gold + 'aa';
  x.shadowBlur = 18;
  for (const [a, b, r] of [
    [-404, 188, 30],
    [-447, 235, 11],
    [370, 170, 22],
    [408, 210, 10],
    [-386, 789, 17],
  ]) {
    star(center + (left ? -a : a), b, r, gold);
  }
  x.restore();
  if (local) {
    try {
      c.fitIssue = placeArt(x, art, e, accent);
    } finally {
      art.close();
    }
  } else {
    let h = e.portrait === 'bunny' ? 1430 : 1450,
      w = (h * art.width) / art.height;
    x.save();
    x.shadowBlur = 43;
    x.shadowColor = accent + 'cc';
    x.drawImage(art, (left ? 432 : 1470) - w / 2, -25, w, h);
    x.restore();
  }
  g = x.createLinearGradient(0, 810, 0, 1080);
  g.addColorStop(0, base + '00');
  g.addColorStop(1, base + 'dd');
  rect(g, 0, 0, 1920, 1080);
  x.save();
  if (left) x.translate(861, 0);
  // Use a single scale for both axes, preserving the original transparent margins.
  const badge = canvas(164, 164),
    bx = badge.getContext('2d'),
    ratio = 164 / Math.max(mark.naturalWidth, mark.naturalHeight);
  const mw = ratio * mark.naturalWidth,
    mh = ratio * mark.naturalHeight;
  bx.imageSmoothingQuality = 'high';
  bx.drawImage(mark, (164 - mw) / 2, (164 - mh) / 2, mw, mh);
  bx.globalCompositeOperation = 'source-in';
  bx.fillStyle = accent;
  bx.fillRect(0, 0, 164, 164);
  x.drawImage(badge, 57, 32);
  x.save();
  const wordmark = 'whyKusanagi';
  x.font = '700 82px ' + serif;
  x.letterSpacing = '-2px';
  x.strokeStyle = accent;
  x.lineWidth = 3;
  x.lineJoin = 'round';
  x.strokeText(wordmark, 236, 139);
  x.fillStyle = white;
  x.fillText(wordmark, 236, 139);
  x.restore();
  // Keep the high-contrast series tag and block headline readable at feed size.
  x.save();
  x.transform(1, 0, -0.095, 1, 112, 0);
  x.font = 'bold 52px Arial';
  let label = e.series.toUpperCase();
  let labelSize = 52;
  while (labelSize >= 39 && x.measureText(label).width > 845) x.font = 'bold ' + --labelSize + 'px Arial';
  if (labelSize < 39) throw Error(e.id + ' • Series too wide. Shorten the label.');
  let span = x.measureText(label).width + 82;
  x.beginPath();
  x.moveTo(0, 245);
  x.lineTo(span, 245);
  x.lineTo(span, 312);
  x.lineTo(span - 19, 331);
  x.lineTo(0, 331);
  x.closePath();
  x.fillStyle = accent;
  x.fill();
  x.fillStyle = base;
  x.fillText(label, 37, 306);
  for (let j = 0; j < 3; j++)
    line(j === 0 ? white : accent, span + 19 + 22 * j, 322, span + 42 + 22 * j, 245, 11);
  let text = e.headline.toUpperCase(),
    words = text.split(' '),
    rows = [text],
    best = Infinity;
  const font = (size) => {
    x.font = '900 ' + size + 'px "Impact","Arial Black",sans-serif';
    x.letterSpacing = '-3px';
  };
  font(240);
  const measure = (t) => x.measureText(t).width;
  for (let n = 1; n < words.length; n++) {
    let pair = [words.slice(0, n).join(' '), words.slice(n).join(' ')],
      score = Math.max(...pair.map(measure));
    if (score < best) {
      best = score;
      rows = pair;
    }
  }
  let size = Math.floor(Math.min(249, (240 * 956) / Math.max(...rows.map(measure))));
  font(size);
  while (size >= 108 && Math.max(...rows.map(measure)) > 960) font(--size);
  if (size < 108) throw Error(e.id + ' • Headline too wide. Use a shorter hook.');
  rows.forEach((t, i) => {
    const y = 600 + size * 0.93 * (i - (rows.length - 1) / 2) + size * 0.36;
    const color = i ? accent : white;
    x.save();
    x.shadowBlur = 18;
    x.shadowColor = base;
    x.shadowOffsetY = 9;
    x.fillStyle = color;
    x.fillText(t, 0, y);
    x.restore();
    // Two fine displaced edges, with the actual letterforms left intact.
    for (const [f, delta, ink] of [
      [0.61, 10, purple],
      [0.24, -9, magenta2],
    ]) {
      x.save();
      x.beginPath();
      x.rect(-14, y - size * f, measure(t) + 28, Math.max(3, size * 0.026));
      x.clip();
      x.fillStyle = ink;
      x.fillText(t, delta, y);
      x.fillStyle = color;
      x.fillText(t, 0, y);
      x.restore();
    }
  });
  x.restore();
  if (e.date) {
    // Standalone thumbnails omit the date. Scheduled events keep the date even without a time.
    const month = new Date(e.date + 'T00:00Z').toLocaleDateString('en-US', {
      month: 'short',
      timeZone: 'UTC',
    });
    const weekday = day(e.date).toUpperCase();
    const date = e.date.slice(-2) + ' ' + month.toUpperCase();
    x.font = 'bold 68px Arial';
    x.letterSpacing = '1px';
    const separator = 76 + x.measureText(weekday).width + 42;
    const end = separator + 42 + x.measureText(date).width;
    const rule = x.createLinearGradient(76, 0, end, 0);
    rule.addColorStop(0, gold + '88');
    rule.addColorStop(1, gold);
    x.save();
    x.setLineDash([26, 12]);
    line(rule, 77, 863, end - 41, 863, 5);
    x.restore();
    star(end - 14, 863, 23, gold);
    x.shadowColor = base;
    x.shadowBlur = 12;
    x.fillStyle = white;
    x.fillText(weekday, 76, 966);
    line(accent, separator - 11, 967, separator + 11, 915, 8);
    x.fillText(date, separator + 42, 966);
  }
  x.restore();
  const trim = x.createLinearGradient(left ? 1920 : 0, 0, left ? 0 : 1920, 0);
  trim.addColorStop(0, accent);
  trim.addColorStop(0.45, accent);
  trim.addColorStop(0.9, purple + '44');
  rect(trim, 0, 1075, 1920, 5);
  return c;
}
const blob = (c, format = 'image/jpeg') =>
  new Promise((resolve, reject) =>
    c.toBlob((b) => (b ? resolve(b) : reject(Error('Encoding failed'))), format, 0.92),
  );
export const active = (w) =>
  w.events
    .filter((e) => e.type !== 'rest')
    .sort((a, b) => (a.date + (a.time ?? '99:99')).localeCompare(b.date + (b.time ?? '99:99')));
export async function batch(w) {
  let errors = check(w);
  if (errors.length) throw Error(errors.join('\n'));
  await verifySession();
  const events = active(w),
    files = [],
    items = [],
    sheet = canvas(1024, 60 + Math.ceil(events.length / 3) * 230),
    s = sheet.getContext('2d');
  s.fillStyle = surfaces.bgSecondary;
  s.fillRect(0, 0, sheet.width, sheet.height);
  s.fillStyle = brand.magenta2;
  s.font = 'bold 17px Menlo,monospace';
  s.fillText(w.weekOf + '   /   ' + w.timeZone + '   /   320 × 180', 16, 34);
  for (let [i, e] of events.entries()) {
    const c = await draw(e);
    if (c.fitIssue) throw Error(e.id + ' · ' + c.fitIssue);
    const b = await blob(c),
      file = e.date + '_' + e.id + '.jpg',
      bit = await createImageBitmap(b);
    c.width = 0;
    if (bit.width !== 1920 || bit.height !== 1080 || b.type !== 'image/jpeg' || b.size >= 2000000) {
      bit.close();
      throw Error('Output failed ' + e.id + ' (expected a 1920 × 1080 JPEG under 2 MB)');
    }
    let a = 16 + 336 * (i % 3),
      y = 56 + 230 * Math.floor(i / 3);
    s.imageSmoothingQuality = 'high';
    s.drawImage(bit, a, y, 320, 180);
    bit.close();
    s.fillStyle = 'white';
    s.font = '15px Menlo, monospace';
    s.fillText(day(e.date) + ' ' + e.date + '  ' + e.id, a, y + 24 + 180, 320);
    files.push([file, b]);
    items.push({
      id: e.id,
      file,
      bytes: b.size,
      sha256: await sha256(b),
      width: 1920,
      height: 1080,
      date: e.date,
      ...(e.time ? { startUTC: startUTC(e), times: times(e) } : {}),
      seed: e.seed,
      accent: inkFor(e.preset).hex,
    });
  }
  const receipt = {
    version: w.version,
    renderer: 'thumbnail-studio/1',
    state: 'needs_review',
    items,
    skipped: w.events.filter((e) => e.type === 'rest').map((e) => e.id),
  };
  const json = (v) => new Blob([JSON.stringify(v, null, 2)], { type: 'application/json' });
  files.push(
    ['contact-sheet.png', await blob(sheet, 'image/png')],
    ['week.json', json(w)],
    ['receipt.json', json(receipt)],
  );
  return { files, receipt };
}
