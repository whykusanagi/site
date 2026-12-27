import { brand, surfaces, createFrameClock } from '../theme.js';
import { builtins } from '../heroes.js';
import { changeLabel, reportHeadline } from './contract.js';

const paper = '#fff9ff',
  gold = '#ffe0aa',
  ash = '#cdc4dc',
  ink = '#0d0b16';
const serif = 'Georgia,"Times New Roman",serif',
  sans = 'Arial,sans-serif',
  mono = 'Menlo,monospace';
const width = 1080,
  height = 1350,
  left = 54,
  right = width - left,
  span = right - left;
const assets = new Map();
async function asset(path) {
  if (!assets.has(path)) {
    const image = new Image();
    image.src = new URL(path, import.meta.url).href;
    assets.set(
      path,
      image
        .decode()
        .then(() => image)
        .catch(() => {
          assets.delete(path);
          throw Error('Report artwork unavailable. Reload Studio.');
        }),
    );
  }
  return assets.get(path);
}

export function renderReport(post, pack, figure, art) {
  return renderFrame(post, pack, figure, art);
}

export function guideFrame({ portrait, seed, kicker }, handle) {
  return renderFrame(
    { seed, palette: 'pink', report: { artwork: portrait, kicker } },
    { handle },
    null,
    null,
    true,
  );
}

async function renderFrame(post, pack, figure, art, headerOnly = false) {
  const { charts, metrics, note, kicker, date, badge } = post.report;
  const queen = post.report.artwork === 'queen';
  const [seal, mark] = await Promise.all([
    asset('../seal.png'),
    art ? null : asset(queen ? '/assets/celeste/' + builtins.queen + '.webp' : '/assets/refresh/sigil.png'),
  ]);
  const canvas = Object.assign(document.createElement('canvas'), { width, height });
  const c = canvas.getContext('2d'),
    issues = [],
    faces = [];
  c.imageSmoothingQuality = 'high';
  c.textBaseline = 'middle';
  const accent = post.palette === 'pink' ? '#ff8ec0' : 'rgb(' + pack.palettes[post.palette].light + ')';
  function rect(x, y, w, h, color) {
    c.fillStyle = color;
    c.fillRect(x, y, w, h);
  }
  function gradient(x, y, endX, endY, a, b) {
    const g = c.createLinearGradient(x, y, endX, endY);
    g.addColorStop(0, a);
    g.addColorStop(1, b);
    return g;
  }
  // Measure at the actual font size. Never compress or truncate a label to force a fit.
  function text(str, x, y, w, size, color, field, align = 'left', face = sans, style = 'bold', min = 23) {
    if (!str) return;
    for (;;) {
      c.font = style + ' ' + size + 'px ' + face;
      if (c.measureText(str).width <= w) break;
      if (size <= min) {
        issues.push('Shorten ' + field);
        return;
      }
      size--;
    }
    c.fillStyle = color;
    c.textAlign = align;
    c.fillText(str, x, y);
  }
  function wrap(str, w, size) {
    c.font = size + 'px ' + sans;
    const lines = [];
    for (const word of str.trim().split(/\s+/)) {
      const last = lines.at(-1);
      if (last && c.measureText(last + ' ' + word).width <= w) lines[lines.length - 1] += ' ' + word;
      else lines.push(word);
    }
    return lines;
  }
  function star(x, y, r) {
    c.save();
    c.translate(x, y);
    c.beginPath();
    c.moveTo(0, -r);
    for (let i = 0; i < 4; i++) {
      c.quadraticCurveTo(1, -1, r, 0);
      c.rotate(Math.PI / 2);
    }
    c.fillStyle = gold;
    c.fill();
    c.restore();
  }

  if (post.report.style === 'compact') {
    const muted = '#c9bde0';
    rect(0, 0, width, height, '#100e1b');
    rect(0, 0, width, 293, gradient(0, 0, width, 0, '#1b1129', '#472451'));
    const stars = createFrameClock({ seed: post.seed }).rngAt('report');
    for (let i = 0; i < 76; i++) rect(615 + stars() * 465, stars() * 291, 2, 2, paper + '80');
    c.save();
    c.beginPath();
    c.rect(0, 0, width, 292);
    c.clip();
    c.globalCompositeOperation = 'screen';
    c.globalAlpha = 0.6;
    c.drawImage(seal, 664, -66, 450, 450);
    c.globalCompositeOperation = 'source-over';
    c.globalAlpha = 1;
    c.drawImage(mark, 697, 15, 397, (397 * mark.height) / mark.width);
    c.restore();
    rect(540, 0, 232, 292, gradient(540, 0, 772, 0, '#2e193b', '#2e193b00'));
    star(64, 47, 14);
    star(727, 68, 10);
    star(1030, 226, 12);
    text(
      [kicker, date].filter(Boolean).join('   /   ').toUpperCase(),
      94,
      48,
      604,
      27,
      gold,
      'series or date',
      'left',
      mono,
      'normal',
    );
    text(post.headline, 48, 133, 663, 88, paper, 'headline', 'left', serif, 'bold', 51);
    text(post.subtitle, 54, 231, 460, 41, accent, 'subtitle', 'left', serif, 'italic', 28);
    c.beginPath();
    c.roundRect(517, 198, 177, 61, 30);
    c.fillStyle = '#ff91bc';
    c.fill();
    text(badge, 605, 230, 165, 36, '#260d21', 'badge', 'center');
    rect(0, 292, width, 3, gradient(0, 0, width, 0, brand.purple, accent));

    // Split the available row space in proportion to the number of observations.
    const [first, second] = charts.map((chart) => chart.points.length);
    const split = 396 + Math.round(772 / (first + second) - 1) * first;
    rect(50, split, 980, 2, '#57456c');
    charts.forEach(({ title, previousLabel, currentLabel, points }, index) => {
      const top = index ? split + 101 : 396;
      const rowHeight = ((index ? 1269 : split) - top) / points.length;
      const field = 'chart ' + (index + 1);
      text(title, 49, top - 43, 540, 46, paper, field + ' title', 'left', serif, 'bold', 30);
      for (const [name, x, col] of [
        [previousLabel, 742, '#b4a2e8'],
        [currentLabel, 881, accent],
        ['Change', 1031, muted],
      ])
        text(name, x, top - 40, 125, 29, col, field + ' heading', 'right');
      rect(50, top, 980, 2, '#564267');
      c.font = 'bold 32px ' + sans;
      const start = points.some((p) => c.measureText(p.label).width > 314) ? 440 : 382;
      const high = Math.max(1, ...points.flatMap((p) => [p.previous, p.value]));
      const fill = gradient(start, 0, 614, 0, brand.magenta2, accent);
      points.forEach((p, i) => {
        const mid = top + rowHeight * (i + 0.5);
        if (i) rect(50, top + i * rowHeight, 980, 1, '#392e4c');
        text(p.label, 51, mid + 1, start - 68, 32, paper, field + ' label');
        if (p.previous) rect(start, mid - 17, ((614 - start) * p.previous) / high, 14, '#9c88d3');
        if (p.value) rect(start, mid + 4, ((614 - start) * p.value) / high, 14, fill);
        text(
          String(p.previous),
          742,
          mid + 2,
          116,
          36,
          '#b4a2e8',
          field + ' previous',
          'right',
          sans,
          'normal',
        );
        text(String(p.value), 881, mid + 2, 116, 39, accent, field + ' current', 'right');
        text(
          changeLabel(p).replace('-', '−'),
          1031,
          mid + 2,
          135,
          34,
          p.previous === p.value ? muted : paper,
          field + ' change',
          'right',
        );
      });
    });
    rect(50, 1270, 980, 2, gradient(50, 0, 1030, 0, brand.purple, accent));
    text(post.footer, 50, 1311, 690, 27, muted, 'source', 'left', sans, 'normal');
    text(pack.handle, 1030, 1311, 310, 32, accent, 'handle', 'right', serif);
    return { canvas, issues, faces };
  }
  rect(0, 0, width, height, gradient(0, 0, width, height, '#21132f', ink));
  const halo = c.createRadialGradient(883, 137, 0, 883, 137, 540);
  halo.addColorStop(0, brand.magenta2 + '66');
  halo.addColorStop(0.48, brand.purple + '44');
  halo.addColorStop(1, ink + '00');
  rect(0, 0, width, 700, halo);
  const rng = createFrameClock({ seed: post.seed }).rngAt('report');
  for (let i = 0; i < 95; i++) rect(635 + rng() * 445, rng() * 320, 2, 2, paper + '99');
  c.save();
  c.globalCompositeOperation = 'screen';
  c.globalAlpha = 0.76;
  c.drawImage(seal, 651, -68, 460, 460);
  c.restore();
  if (art) {
    const [l, t, r, b] = figure.face_box;
    const scale = ((164 / Math.max(r - l, b - t)) * post.zoom) / 100;
    const x = 881 + post.x - ((l + r) * scale) / 2,
      y = 160 + post.y - ((t + b) * scale) / 2;
    const box = [x + l * scale, y + t * scale, x + r * scale, y + b * scale];
    faces.push(box);
    if (box[0] < 742 || box[1] < 8 || box[2] > width - 8 || box[3] > 296)
      issues.push('Keep the face in the upper right, clear of the title and metrics');
    c.drawImage(art, x, y, art.width * scale, art.height * scale);
  } else if (queen) {
    c.drawImage(mark, 668, 16, 422, (422 * mark.height) / mark.width);
  } else {
    const badge = Object.assign(document.createElement('canvas'), { width: 176, height: 176 });
    const ctx = badge.getContext('2d');
    const k = 176 / Math.max(mark.width, mark.height);
    ctx.drawImage(
      mark,
      (176 - mark.width * k) / 2,
      (176 - mark.height * k) / 2,
      mark.width * k,
      mark.height * k,
    );
    ctx.globalCompositeOperation = 'source-in';
    ctx.fillStyle = gold;
    ctx.fillRect(0, 0, 176, 176);
    c.drawImage(badge, 793, 74);
  }
  rect(0, 0, 750, 326, gradient(643, 0, 750, 0, '#1b1129', '#1b112900'));
  rect(0, 274, width, 52, gradient(0, 274, 0, 326, ink + '00', ink));
  rect(0, 326, width, height - 326, gradient(0, 326, 0, height, surfaces.bgSecondary, ink));
  star(67, 48, 13);
  star(732, 77, 9);
  if (!art) star(1031, 240, 14);
  const stamp = [kicker, date].filter(Boolean).join('   /   ').toUpperCase();
  text(stamp, 94, 49, 610, 24, gold, 'the series or date', 'left', mono, 'normal', 20);
  if (headerOnly) {
    text(pack.handle, right, 1314, 260, 31, accent, 'the handle', 'right', serif, 'bold');
    return { canvas, issues, faces };
  }
  const title = reportHeadline(post).split('\n');
  title.forEach((line, i) =>
    text(
      line,
      left - 3,
      (badge ? 136 : title.length === 1 ? 158 : 115) + i * 85,
      625,
      83,
      i ? accent : paper,
      'headline line ' + (i + 1),
      'left',
      serif,
      i ? 'italic' : 'bold',
      51,
    ),
  );
  if (badge) {
    text(post.subtitle, left, 235, 448, 41, accent, 'the comparison subtitle', 'left', serif, 'italic', 28);
    c.beginPath();
    c.roundRect(517, 204, 177, 61, 30);
    c.fillStyle = accent;
    c.fill();
    text(badge, 605, 236, 161, 36, ink, 'the badge', 'center');
  }
  const sub = badge ? [] : wrap(post.subtitle, 639, 28);
  if (sub.length > 2) issues.push('Shorten the subtitle to two wrapped lines');
  sub
    .slice(0, 2)
    .forEach((line, i) =>
      text(
        line,
        left,
        (sub.length === 1 ? 281 : 264) + i * 32,
        654,
        28,
        ash,
        'the subtitle',
        'left',
        sans,
        'normal',
      ),
    );

  let y = 326;
  if (metrics) {
    const w = span / metrics.length;
    rect(0, y, width, 130, gradient(0, y, width, y, '#2b1d40', '#24182d'));
    rect(0, y, width, 2, gradient(0, y, width, y, brand.purple, accent));
    metrics.forEach(({ label, value }, i) => {
      const x = left + i * w;
      if (i) rect(x, y + 26, 2, 78, '#594362');
      text(value, x + w / 2, y + 49, w - 28, 63, paper, 'metric ' + (i + 1), 'center', sans, 'bold', 38);
      text(
        label,
        x + w / 2,
        y + 100,
        w - 22,
        27,
        accent,
        'metric label ' + (i + 1),
        'center',
        sans,
        'normal',
      );
    });
    y += 130;
  }
  const noteLines = note ? wrap(note.text, span - 58, 27) : [];
  const end = 1270 - (note ? 81 + noteLines.length * 32 : 0);
  const minimum = charts.map(({ type, points }) =>
    type === 'comparison'
      ? 96 + points.length * 60
      : type === 'horizontal'
        ? 77 + points.length * 38
        : 218 + (points.some((p) => p.detail) ? 28 : 0),
  );
  const slack = (end - y - minimum.reduce((sum, n) => sum + n, 0)) / charts.length;
  if (slack < 0)
    return { canvas, issues: [...issues, 'Split the report or remove rows to keep labels readable'], faces };

  function comparison({ title, previousLabel, currentLabel, points }, h, field) {
    const lavender = '#b4a2e8';
    text(title, left, y + 44, 536, 44, paper, field + ' title', 'left', serif, 'bold', 29);
    for (const [name, x, color] of [
      [previousLabel, 742, lavender],
      [currentLabel, 881, accent],
      ['Change', right, ash],
    ])
      text(name, x, y + 46, 128, 29, color, field + ' column header', 'right');
    rect(left, y + 85, span, 2, '#564267');
    const max = Math.max(1, ...points.flatMap((p) => [p.previous, p.value]));
    c.font = 'bold 32px ' + sans;
    const start = Math.min(446, left + 28 + Math.max(...points.map((p) => c.measureText(p.label).width)));
    const rowH = (h - 96) / points.length;
    const length = 614 - start;
    const fill = gradient(start, 0, 614, 0, brand.magenta2, accent);
    points.forEach((p, j) => {
      const mid = y + 86 + rowH * (j + 0.5);
      if (j) rect(left, mid - rowH / 2, span, 1, '#392e4c');
      text(p.label, left, mid, start - left - 20, 32, paper, field + ' label');
      rect(start, mid - 17, (length * p.previous) / max, 14, '#9c88d3');
      rect(start, mid + 4, (length * p.value) / max, 14, fill);
      text(
        String(p.previous),
        742,
        mid,
        116,
        36,
        lavender,
        field + ' previous count',
        'right',
        sans,
        'normal',
      );
      text(String(p.value), 881, mid, 116, 39, accent, field + ' current count', 'right');
      text(
        changeLabel(p).replace('-', '−'),
        right,
        mid,
        128,
        34,
        p.previous === p.value ? ash : paper,
        field + ' change',
        'right',
      );
    });
  }

  charts.forEach((chart, i) => {
    const { type, title, points } = chart;
    const h = minimum[i] + slack;
    const field = 'chart ' + (i + 1);
    if (i) rect(left, y, span, 1.5, '#423551');
    if (type === 'comparison') {
      comparison(chart, h, field);
      y += h;
      return;
    }
    if (charts.some((chart) => chart.type === 'comparison')) {
      text(title, left, y + 39, span, 41, paper, field + ' title', 'left', serif, 'bold', 28);
    } else {
      text('0' + (i + 1), left, y + 39, 48, 25, accent, field, 'left', mono);
      rect(left + 52, y + 24, 2, 27, brand.purple);
      text(title, left + 74, y + 39, span - 74, 36, paper, field + ' title', 'left', sans, 'bold', 28);
    }
    const top = y + 65,
      bottom = y + h - 16;
    const values = points.map((p) => p.value);
    const high = Math.max(0, ...values),
      low = Math.min(0, ...values);
    const n = points.length;
    const details = points.some((p) => p.detail);
    if (type === 'horizontal') {
      const row = (bottom - top) / n;
      const measure = (strings, font) => {
        c.font = font;
        return Math.max(...strings.map((s) => c.measureText(s).width));
      };
      const start =
        left +
        Math.min(
          255,
          measure(
            points.map((p) => p.label),
            'bold 29px Arial',
          ),
        ) +
        26;
      const numberX =
        right -
        (details
          ? Math.min(
              234,
              measure(
                points.map((p) => p.detail || ''),
                '26px Arial',
              ),
            ) + 30
          : 0);
      const length = numberX - start - Math.min(172, measure(values, 'bold 31px Arial')) - 28;
      const thickness = Math.min(row * 0.44, 45);
      points.forEach(({ label, value, detail }, j) => {
        const cy = top + row * (j + 0.5);
        text(label, left, cy, start - left - 18, 29, paper, field + ' label', 'left');
        rect(start, cy - thickness / 2, length, thickness, '#2b243b');
        const w = length * (value / (high || 1));
        if (w)
          rect(
            start,
            cy - thickness / 2,
            w,
            thickness,
            gradient(start, 0, start + w, 0, brand.purple, accent),
          );
        text(String(value), numberX, cy, numberX - start - length - 16, 31, paper, field + ' value', 'right');
        text(detail, right, cy, right - numberX - 16, 26, gold, field + ' detail', 'right', sans, 'normal');
      });
    } else {
      const line = type === 'line';
      const w = span / n,
        base = bottom - (details ? 68 : 38);
      const scaleY = (v) => base - ((v - low) / (high - low || 1)) * (base - top - 41);
      const coords = values.map((v, j) => [left + w * (j + 0.5), scaleY(v)]);
      const zero = scaleY(0);
      for (let k = 0; k < 3; k++) rect(left, base - (k * (base - top - 41)) / 2, span, 1, '#30283d');
      rect(left, zero, span, 2, '#69567c');
      if (line) {
        c.beginPath();
        coords.forEach(([x, cy]) => c.lineTo(x, cy));
        c.strokeStyle = gradient(left, 0, right, 0, '#b597ff', accent);
        c.lineWidth = 6;
        c.lineJoin = 'round';
        c.stroke();
        c.lineTo(coords.at(-1)[0], zero);
        c.lineTo(coords[0][0], zero);
        c.fillStyle = gradient(0, top, 0, base, brand.purple + '66', brand.purple + '08');
        c.fill();
      }
      coords.forEach(([x, cy], j) => {
        const { value, label, detail } = points[j];
        const highlight = line ? j === n - 1 : value === high && high > 0;
        if (line) {
          c.beginPath();
          c.arc(x, cy, highlight ? 11 : 9, 0, Math.PI * 2);
          c.fillStyle = highlight ? gold : paper;
          c.fill();
        } else if (value) {
          const bar = Math.min(118, w * 0.58);
          rect(
            x - bar / 2,
            cy,
            bar,
            base - cy,
            gradient(0, cy, 0, base, highlight ? gold : accent, highlight ? brand.magenta2 : brand.purple),
          );
        }
        const valueY = cy - (line ? 31 : 21);
        let valueX = x;
        if (line) {
          // Shift toward the free side when the next segment rises behind a label.
          c.font = 'bold 31px ' + sans;
          const labelWidth = Math.min(w - 2, c.measureText(String(value)).width + 10);
          const rise = (k) => cy - (coords[k]?.[1] ?? cy);
          const clearance = (k) => Math.max(0, labelWidth / 2 - (14 * w) / Math.max(1, rise(k)));
          const shift = (w - labelWidth) / 2;
          valueX += Math.max(-shift, Math.min(shift, clearance(j - 1) - clearance(j + 1)));
          rect(valueX - labelWidth / 2, valueY - 15, labelWidth, 30, ink);
        }
        text(String(value), valueX, valueY, w - 10, 31, highlight ? gold : paper, field + ' value', 'center');
        text(label, x, base + 25, w - 10, 26, ash, field + ' label', 'center', sans, 'normal');
        text(detail, x, base + 54, w - 10, 24, gold, field + ' detail', 'center', sans, 'normal');
      });
    }
    y += h;
  });
  if (note) {
    rect(left, end + 6, span, 1260 - end, '#211a30');
    rect(left, end + 6, 5, 1260 - end, accent);
    text(note.title, left + 28, end + 38, span - 58, 29, gold, 'the finding title');
    noteLines.forEach((s, i) =>
      text(s, left + 28, end + 74 + i * 32, span - 58, 27, paper, 'the finding', 'left', sans, 'normal'),
    );
  }
  rect(left, 1278, span, 2, gradient(left, 0, right, 0, brand.purple, brand.magenta2));
  text(post.footer, left, 1314, 695, 24, ash, 'the source', 'left', sans, 'normal', 21);
  text(pack.handle, right, 1314, 260, 31, accent, 'the handle', 'right', serif, 'bold');
  return { canvas, issues: [...new Set(issues)], faces };
}
