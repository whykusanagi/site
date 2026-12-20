const W = 1080,
  H = 1350,
  white = '#fff9ff',
  muted = '#c6b9e2',
  bold = '"Arial Black","Hiragino Sans",sans-serif',
  sans = 'system-ui,"Hiragino Sans",sans-serif',
  mono = 'Menlo,monospace';
const layer = () => {
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  return c.getContext('2d', { willReadFrequently: true });
};
const rgb = (v, a = 1) => 'rgba(' + v.join(',') + ',' + a + ')';
const names = ['RAIDS', 'GIFTS', 'BITS'];
export function totals(groups) {
  return groups.map((group, i) => (i ? group.reduce((sum, r) => sum + Number(r.value), 0) : group.length));
}
export function render(data, img, back, photos) {
  const { palette: p, layout: t, headline, subtitle, figure: f } = data;
  const color = rgb(p.lead),
    light = rgb(p.light),
    second = rgb(p.second),
    ctx = layer(),
    ink = layer(),
    faces = [],
    issues = [];
  let seed = data.seed ?? 77;
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  function rect(x, y, w, h, fill, stroke, r = 0, c = ink) {
    c.beginPath();
    c.roundRect(x, y, w, h, r);
    c.fillStyle = fill;
    c.fill();
    if (stroke) {
      c.strokeStyle = stroke;
      c.lineWidth = 2;
      c.stroke();
    }
  }
  function text(
    str,
    x,
    y,
    size,
    col = white,
    width = W,
    face = sans,
    split = false,
    align = 'left',
    c = ink,
  ) {
    if (!str) return;
    c.save();
    c.textAlign = align;
    c.textBaseline = 'middle';
    c.font = '800 ' + size + 'px ' + face;
    const natural = c.measureText(str).width;
    if (c === ink && natural > width * 1.65) issues.push('Shorten the text to keep it readable');
    if (split) {
      c.shadowColor = color;
      c.shadowBlur = 25;
      c.fillStyle = color;
      c.fillText(str, x, y, width);
      c.shadowBlur = 0;
      c.fillStyle = '#00ffffce';
      c.fillText(str, x - 6, y, width);
      c.fillStyle = '#ff003bcf';
      c.fillText(str, x + 6, y, width);
    }
    c.fillStyle = col;
    c.fillText(str, x, y, width);
    c.restore();
  }
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#0a0911');
  bg.addColorStop(1, '#110c1c');
  rect(0, 0, W, H, bg, null, 0, ctx);
  for (let i = 0; i < 3; i++) {
    const x = [760, 210, 830][i],
      y = [255, 935, 1120][i],
      g = ctx.createRadialGradient(x, y, 12, x, y, 580);
    g.addColorStop(0, rgb(p.neb[i], 0.39));
    g.addColorStop(1, rgb(p.neb[i], 0));
    rect(0, 0, W, H, g, null, 0, ctx);
  }
  if (t === 'thanks' || data.motif.includes('moon')) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(775, 275, 165, 0.04, 4.89);
    ctx.bezierCurveTo(623, 226, 740, 407, 940, 282);
    ctx.shadowColor = light;
    ctx.shadowBlur = 30;
    ctx.fillStyle = rgb(p.light, 0.32);
    ctx.fill();
    ctx.restore();
  }
  for (let i = 0; i < 150; i++) {
    const x = random() * W,
      y = random() * H,
      s = random() * 2.7;
    if (i % 10 === 0)
      text(
        data.motif.includes('hearts')
          ? '♡'
          : data.motif.includes('cross')
            ? '♰'
            : '夜星夢心愛壊'[(i % 7) % 6],
        x,
        y,
        24,
        rgb(i % 4 ? p.light : p.second, 0.38),
        40,
        sans,
        false,
        'left',
        ctx,
      );
    else rect(x, y, s, s, '#ded5ffa3', null, 0, ctx);
  }
  for (let i = 0; i < 12; i++)
    rect(
      random() * 280,
      random() * H,
      420 + random() * 600,
      2 + random() * 19,
      rgb(i % 2 ? p.second : p.lead, 0.1),
      null,
      0,
      ctx,
    );
  for (let x = 0; x < W; x += 54) rect(x, 0, 1, H, '#ccc3ff13', null, 0, ctx);
  for (let y = 0; y < H; y += 54) rect(0, y, W, 1, '#ccc3ff13', null, 0, ctx);
  for (const [x, y] of [
    [65, 600],
    [1009, 620],
    [1011, 725],
    [574, 1185],
    // Centered headings can fill the entire upper row.
    ...(t === 'panel' || t === 'chopped' ? [] : [[951, 71]]),
  ])
    text('✦', x, y, 36, white, 44, sans, false, 'center', ctx);
  function place(art, meta, h, fx, fy, ghost = false) {
    const [hx, hy] = meta.head,
      [l, u, r, b] = meta.face_box;
    const k = (h / art.height) * (ghost ? 1 : data.zoom / 100);
    const x = fx - hx * k + (ghost ? 0 : data.x);
    // Figures are alpha-trimmed. Reserve the full silhouette, including
    // ears and horns above the face, beneath centered title rows.
    const minTop = t === 'panel' || t === 'chopped' ? (subtitle ? 246 : 178) : -Infinity;
    const y = Math.max(fy - hy * k, minTop) + (ghost ? 0 : data.y);
    if (y < minTop) issues.push('Move the figure below the headline and subtitle');
    const box = [Math.floor(x + l * k), Math.floor(y + u * k), Math.ceil(x + r * k), Math.ceil(y + b * k)];
    faces.push(box);
    ctx.save();
    ctx.shadowColor = light;
    ctx.shadowBlur = 32;
    if (ghost) {
      ctx.globalAlpha = 0.65;
      ctx.filter = 'blur(2px) saturate(.8)';
    }
    if (t === 'chopped') {
      const n = data.strips || 6;
      for (let i = 0; i < n; i++) {
        const top = y + (((i * h) / n) * data.zoom) / 100,
          high = ((h / n) * data.zoom) / 100;
        const face = top < box[3] && top + high > box[1];
        const dx = face ? 0 : (random() - 0.5) * 98;
        ctx.save();
        ctx.beginPath();
        ctx.rect(40, top, 1000, high - (face ? 0 : 6));
        ctx.clip();
        ctx.drawImage(art, x + dx, y, art.width * k, art.height * k);
        ctx.restore();
        text(
          String(i + 1).padStart(2, '0') + '/' + String(n).padStart(2, '0'),
          914,
          top + 14,
          18,
          muted,
          100,
          mono,
        );
      }
    } else ctx.drawImage(art, x, y, art.width * k, art.height * k);
    ctx.restore();
  }
  const poses = {
    thanks: [1360, 854, 395],
    panel: [1540, 725, 452],
    stack: [1380, 831, 368],
    vertical: [1540, 736, 378],
    closeup: [2470, 538, 480],
    chopped: [920, 540, 473],
    thirst: [1120, 296, 405],
  };
  if (t === 'thirst') {
    if (!back) issues.push('Choose a second pose from the same outfit');
    else place(back, data.back, 1270, 814, 345, true);
  }
  place(img, f, ...poses[t]);
  function glass(x, y, w, h) {
    ink.save();
    ink.shadowColor = rgb(p.lead, 0.55);
    ink.shadowBlur = 24;
    rect(x, y, w, h, '#10091ff0', color, 18);
    ink.restore();
  }
  function heading(str, x, y, size, w, a = 'left') {
    text(str, x, y, size, white, w, bold, true, a);
  }
  function panel(x, y, w, lines) {
    if (!lines.length) return;
    glass(x, y, w, lines.length * 44 + 58);
    lines.forEach((s, i) => text(s, x + 24, y + 40 + i * 44, 26, i === 0 ? white : light, w - 48, mono));
    for (let i = 0; i < 18; i++)
      rect(
        x + 24 + (i * (w - 50)) / 18,
        y + lines.length * 44 + 25,
        (w - 50) / 18 - 4,
        9,
        i < 14 ? color : '#3d3355',
      );
  }
  if (t === 'thanks') {
    const lines = headline.split('\n');
    if (lines.length > 2) issues.push('Use up to two headline lines');
    lines.slice(0, 2).forEach((s, i) => heading(s, 50, 127 + i * 108, 94, 635));
    text(subtitle, 58, 318, 32, light, 565);
    const totalsByGroup = totals(data.groups),
      count = data.groups.flat().length,
      blocks = totalsByGroup.filter(Boolean).length;
    if (!count) issues.push('Add a supporter');
    const rowH = Math.min(82, Math.floor((866 - 92 * blocks) / Math.max(count, 1)));
    if (rowH < 53) issues.push('Split the credits across two cards');
    let y = 368;
    data.groups.forEach((g, i) => {
      if (!g.length) return;
      const height = 74 + rowH * g.length;
      glass(40, y, 560, height);
      text('›', 65, y + 33, 36, color, 20, mono);
      text(names[i] + '.SYS', 95, y + 33, 25, white, 170, mono);
      text(
        '// ' + totalsByGroup[i] + ' ' + ['crew', 'sub', 'bit'][i] + (totalsByGroup[i] === 1 ? '' : 's'),
        262,
        y + 33,
        23,
        muted,
        302,
        mono,
      );
      g.forEach((r, j) => {
        if (!r.name.trim() || (i && (!Number.isSafeInteger(+r.value) || +r.value < 1)))
          issues.push('Check names and amounts');
        const cy = y + 57 + rowH * (j + 0.5),
          rad = Math.min(28, rowH * 0.4);
        ink.save();
        ink.beginPath();
        ink.arc(93, cy, rad, 0, 2 * Math.PI);
        ink.clip();
        rect(61, cy - 32, 64, 64, '#493174');
        if (photos[i][j]) {
          const av = photos[i][j],
            edge = Math.min(av.width, av.height);
          ink.drawImage(av, (av.width - edge) / 2, (av.height - edge) / 2, edge, edge, 65, cy - 28, 56, 56);
        } else text(r.name.slice(0, 1).toUpperCase(), 93, cy, 26, white, 42, sans, false, 'center');
        ink.restore();
        ink.beginPath();
        ink.arc(93, cy, rad, 0, 2 * Math.PI);
        ink.strokeStyle = light;
        ink.lineWidth = 1.5;
        ink.stroke();
        text(r.name, 136, cy - 10, 27, white, 433);
        text(
          i === 0 ? r.value : i === 1 ? '×' + r.value + ' gifted' : r.value + ' bits',
          136,
          cy + 16,
          19,
          i === 1 ? '#ff5ae6' : light,
          433,
          mono,
        );
      });
      y += height + 18;
    });
  } else if (t === 'panel' || t === 'chopped') {
    heading(headline, 540, 107, 90, 964, 'center');
    text(subtitle, 540, 203, 36, light, 945, sans, false, 'center');
    if (t === 'panel') panel(42, 307, 439, data.lines);
  } else if (t === 'stack') {
    headline.split('\n').forEach((s, i) => heading(s, 52, 123 + i * 109, 99, 578));
    text(subtitle, 54, headline.split('\n').length * 109 + 132, 32, light, 541);
    panel(42, 942, 441, data.lines);
  } else if (t === 'vertical') {
    ink.save();
    ink.translate(176, 1214);
    ink.rotate(-Math.PI / 2);
    text(headline, 0, 0, 246, color, 1130, bold, true);
    ink.restore();
    ink.save();
    ink.translate(325, 1154);
    ink.rotate(-1.35);
    text(subtitle, 0, 0, 107, white, 980, '"Snell Roundhand",cursive', true);
    ink.restore();
    panel(639, 46, 401, data.lines);
  } else if (t === 'closeup') {
    panel(40, 46, 430, data.lines);
    Array.from(data.extra).forEach((ch, i) => heading(ch, 949, 235 + i * 81, 66, 86));
    glass(40, 1020, 1000, 222);
    heading(headline, 540, 1100, 92, 928, 'center');
    text(subtitle, 540, 1193, 35, light, 919, sans, false, 'center');
  } else {
    panel(40, 46, 446, data.lines);
    panel(712, 700, 324, [data.extra || '[LOCKED]']);
    heading(headline, 540, 1118, 102, 962, 'center');
    text(subtitle, 540, 1218, 36, light, 941, sans, false, 'center');
  }
  for (const x of [36, W - 36])
    for (const y of [36, H - 75]) {
      const dx = x < 540 ? 1 : -1,
        dy = y < 675 ? 1 : -1;
      rect(x, y, dx * 67, 3, color);
      rect(x, y, 3, dy * 65, color);
    }
  rect(0, 1286, W, 64, '#0c0815');
  rect(0, 1286, W, 1, '#3bd4e6');
  text(data.footer, 43, 1316, 21, light, 715, mono);
  text(data.handle, 1037, 1316, 27, white, 260, sans, false, 'right');
  for (const [l, u, r, b] of faces) {
    if (l < 0 || u < 0 || r > W || b > H) {
      issues.push('Keep the whole face inside the frame');
      continue;
    }
    const pixels = ink.getImageData(l, u, r - l, b - u).data;
    for (let j = 3; j < pixels.length; j += 4)
      if (pixels[j]) {
        issues.push('Move the figure away from the text or panel');
        break;
      }
  }
  ctx.drawImage(ink.canvas, 0, 0);
  for (let y = 0; y < H; y += 3) rect(0, y, W, 1, '#07021126', null, 0, ctx);
  if (!headline.trim()) issues.push('Add a headline');
  return { canvas: ctx.canvas, faces, issues: [...new Set(issues)] };
}
