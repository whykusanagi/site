import { seededRandom } from './theme.js';
import { cardPresets } from './card-presets.js';

// Discord message artwork uses a fixed 27:8 frame. Keep text out of the portrait crop.
function cardPainter(ctx, seed, accent, issues) {
  const random = seededRandom(seed);
  const { width, height } = ctx.canvas;
  function texture({ grid, stars, slices, corners, scanlines }) {
    ctx.save();
    ctx.fillStyle = accent;
    if (grid) {
      ctx.globalAlpha = 0.14;
      for (let x = 0; x < width; x += grid) ctx.fillRect(x, 0, 1, height);
      for (let y = 0; y < height; y += grid) ctx.fillRect(0, y, width, 1);
    }
    ctx.globalAlpha = 0.75;
    for (let i = 0; i < stars; i++) {
      const x = random() * width,
        y = random() * height,
        r = 1 + 6 * random() ** 6;
      ctx.fillRect(x - r, y, 2 * r, 1);
      ctx.fillRect(x, y - r, 1, 2 * r);
    }
    if (corners)
      for (const dx of [-1, 1])
        for (const dy of [-1, 1]) {
          const x = dx > 0 ? 18 : width - 18,
            y = dy > 0 ? 18 : height - 18;
          ctx.fillRect(x, y, dx * 40, dy * 3);
          ctx.fillRect(x, y, dx * 3, dy * 40);
        }
    ctx.globalAlpha = 1;
    for (let i = 0; i < slices; i++) {
      const y = Math.floor(random() * height);
      ctx.drawImage(ctx.canvas, 0, y, width, 3, Math.round(random() * 20 - 10), y, width, 3);
    }
    if (scanlines) {
      ctx.globalAlpha = 0.12;
      ctx.fillStyle = '#000';
      for (let y = 0; y < height; y += 4) ctx.fillRect(0, y, width, 1);
    }
    ctx.restore();
  }
  function headline(field, value, box, { size, family, rgb = 0, color = '#fff' }) {
    const min = { kicker: 18, headline: 52, status: 20 }[field];
    let lo = min,
      hi = size,
      fit;
    while (lo <= hi) {
      const px = Math.floor((lo + hi) / 2);
      ctx.font = '800 ' + px + 'px ' + family;
      const metrics = ctx.measureText(value);
      const w = metrics.actualBoundingBoxLeft + metrics.actualBoundingBoxRight + 2 * rgb;
      const h = metrics.actualBoundingBoxAscent + metrics.actualBoundingBoxDescent;
      if (w <= box.width && h <= box.height) {
        fit = { px, w, h, metrics };
        lo = px + 1;
      } else hi = px - 1;
    }
    if (!fit || !fit.h || !fit.w) {
      issues.push('Shorten ' + field + ' for the message card');
      return;
    }
    const y = box.y + (box.height - fit.h) / 2;
    const x = box.x + rgb + fit.metrics.actualBoundingBoxLeft;
    const baseline = y + fit.metrics.actualBoundingBoxAscent;
    ctx.save();
    ctx.font = '800 ' + fit.px + 'px ' + family;
    ctx.beginPath();
    ctx.rect(box.x, y, fit.w, fit.h);
    ctx.clip();
    if (rgb) {
      ctx.fillStyle = '#0ff';
      ctx.fillText(value, x - rgb, baseline);
      ctx.fillStyle = '#f00';
      ctx.fillText(value, x + rgb, baseline);
    }
    ctx.fillStyle = color;
    ctx.fillText(value, x, baseline);
    ctx.restore();
  }
  return { headline, texture };
}

function drawFace(ctx, image, x, y, width, height, cover = false) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, width, height);
  ctx.clip();
  const scale = cover
    ? Math.max(width / image.width, height / image.height)
    : Math.min(width / image.width, height / image.height);
  const w = image.width * scale,
    h = image.height * scale;
  ctx.translate(x + (width - w) / 2, y + (height - h) / 2 + (cover ? 0.14 * height : 0));
  ctx.drawImage(image, 0, 0, image.width, image.height, 0, 0, w, h);
  ctx.restore();
}

export function drawCard(d, image) {
  const { kicker: label, headline: title, status } = d;
  const { motif: id, accent, shade: shadow, width, top, glow: preset } = cardPresets[d.card];
  const canvas = Object.assign(document.createElement('canvas'), { width: 1080, height: 320 });
  const ctx = canvas.getContext('2d'),
    issues = [];
  const painter = cardPainter(ctx, d.seed, preset || accent, issues);
  const gradient = ctx.createRadialGradient(842, 154, 10, 842, 154, 750);
  gradient.addColorStop(0, preset || accent);
  gradient.addColorStop(0.34, shadow);
  gradient.addColorStop(1, preset ? '#12121a' : '#0f0f1a');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 1080, 320);
  const grid = preset
    ? id === 'nikke'
    : ['rise', 'fall', 'planner'].includes(id) || d.card === 'silverpalace-1';
  painter.texture({ grid: grid ? 32 : 0, stars: preset ? 85 : 76 });
  const line = (points, color, weight = 1) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = weight;
    ctx.beginPath();
    for (const [x, y] of points) ctx.lineTo(x, y);
    ctx.stroke();
  };
  const star = (x, y, size, color) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (Math.PI * i) / 4;
      const r = i % 2 ? size * 0.22 : size;
      ctx.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r * 1.35);
    }
    ctx.fill();
  };
  const circle = (x, y, r, color, weight = 2, fill = false) => {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.lineWidth = weight;
    ctx.strokeStyle = ctx.fillStyle = color;
    if (fill) ctx.fill();
    else ctx.stroke();
  };
  const stripes = (x, y) => {
    for (let i = 0; i < 5; i++)
      line(
        [
          [x + 16 * i, y],
          [x + 16 * i + 15, y - 22],
        ],
        accent,
        8,
      );
  };
  ctx.save();
  ctx.translate(855, 161);
  const ink = { bd2: '#ffc88e', promilia: '#ffda82', silverpalace: '#98deff' }[id] || accent;
  if (id === 'nikke') {
    for (let i = 0; i < 64; i++) {
      ctx.rotate(Math.PI / 32);
      line(
        [
          [203, 0],
          [i % 4 ? 213 : 233, 0],
        ],
        i % 4 ? '#ff9ecf99' : '#fff',
        3,
      );
    }
    for (const r of [193, 245]) {
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.strokeStyle = accent;
      ctx.stroke();
    }
    for (let i = 0; i < 6; i++)
      line(
        [
          [-331 + 17 * i, 119],
          [-316 + 17 * i, 96],
        ],
        accent,
        8,
      );
  } else if (id === 'bd2') {
    for (const size of [183, 192, 223]) {
      ctx.rotate(Math.PI / 12);
      ctx.strokeStyle = '#ffcc8a99';
      ctx.lineWidth = size === 192 ? 4 : 1.5;
      ctx.strokeRect(-size, -size, 2 * size, 2 * size);
    }
  } else if (id === 'lostsword') {
    for (const r of [110, 141, 203]) {
      ctx.beginPath();
      ctx.ellipse(0, 0, 377, r, -0.58, 0, 2 * Math.PI);
      ctx.strokeStyle = '#abfbffbb';
      ctx.lineWidth = r === 141 ? 4 : 1;
      ctx.stroke();
    }
    line(
      [
        [-310, 200],
        [-94, -220],
      ],
      accent,
      5,
    );
  } else if (id === 'bluearchive') {
    for (const x of [-294, -260, 123, 157])
      line(
        [
          [x, 180],
          [x + 170, -180],
        ],
        '#ffffffbb',
        4,
      );
    for (const x of [-292, -252, 178])
      line(
        [
          [x, -112],
          [x + 26, -112],
          [x + 13, -89],
          [x, -112],
        ],
        '#fff',
        3,
      );
  } else if (id === 'promilia') {
    for (const r of [216, 224, 270]) circle(0, 0, r, ink + 'bb', r === 216 ? 3 : 1);
    for (let i = 0; i < 16; i++) {
      star(224, 0, i % 2 ? 6 : 14, ink);
      ctx.rotate(Math.PI / 8);
    }
  } else if (id === 'silverpalace') {
    for (const r of [211, 244]) circle(0, 0, r, accent, 2);
    for (let i = 0; i < 60; i++) {
      line(
        [
          [i % 5 ? 229 : 216, 0],
          [239, 0],
        ],
        i % 5 ? accent : ink,
        i % 5 ? 2 : 5,
      );
      ctx.rotate(Math.PI / 30);
    }
  } else if (id === 'rise' || id === 'fall') {
    if (id === 'fall') ctx.scale(1, -1);
    const points = [
      [-430, 191],
      [-300, 75],
      [-267, 100],
      [-171, 0],
      [-123, 42],
      [119, -61],
      [146, -39],
      [245, -140],
    ];
    line(points, accent + '35', 30);
    line(points, accent, 6);
    for (const [x, y] of points.slice(1, -1)) circle(x, y, 7, 'white', 1, true);
    for (let i = 0; i < 20; i++) {
      const h = 50 + ((i * 67) % 130);
      ctx.fillStyle = accent + '25';
      ctx.fillRect(-340 + i * 30, 161, 18, -h);
    }
    if (id === 'fall') {
      ctx.setLineDash([11, 10]);
      for (const y of [-132, 132])
        line(
          [
            [-775, y],
            [-162, y],
          ],
          accent + '99',
          2,
        );
    } else stripes(-329, -87);
  } else if (id === 'shrine') {
    for (const r of [208, 217, 265]) circle(0, 0, r, accent + 'aa', r === 217 ? 4 : 1);
    for (let i = 0; i < 80; i++) {
      ctx.rotate(Math.PI / 40);
      line(
        [
          [221, 0],
          [i % 4 === 0 ? 285 : 245, 0],
        ],
        accent + '97',
        2,
      );
      if (i % 4 === 0) star(265, 0, 11, 'white');
    }
  } else if (id === 'wave') {
    for (let i = 0; i < 54; i++) {
      const x = -251 + i * 10;
      const h = 10 + Math.pow(Math.sin(i * 0.43), 4) * 70 + Math.cos(i * 2.64) * 10;
      line(
        [
          [x, -h],
          [x, h],
        ],
        i % 5 === 0 ? '#ffe8de' : accent,
        5,
      );
    }
    for (const r of [191, 211]) circle(0, 0, r, accent + '94', 4);
    stripes(-326, 110);
  } else if (id === 'signal') {
    for (let i = 0; i < 5; i++) circle(88, -6, 137 + i * 52, accent + (i % 2 ? '66' : 'bb'), i % 2 ? 1 : 4);
    for (let i = 0; i < 5; i++)
      line(
        [
          [-341 + i * 17, -84],
          [-341 + i * 17, -96 - i * 10],
        ],
        accent,
        10,
      );
  } else if (id === 'planner') {
    ctx.rotate(-0.2);
    for (const x of [-222, -197, 177, 202]) {
      line(
        [
          [x, -251],
          [x, 251],
        ],
        accent + 'bb',
        3,
      );
      for (let y = -210; y < 240; y += 38) circle(x + 12, y, 5, accent, 1, true);
    }
    ctx.rotate(0.2);
    for (let i = 0; i < 7; i++) {
      ctx.fillStyle = i < 5 ? accent : '#ffffff66';
      ctx.fillRect(-394 + i * 23, 77, 15, 15);
    }
  } else {
    for (const angle of [0.25, 0.48, 0.54]) {
      ctx.save();
      ctx.rotate(angle);
      ctx.strokeStyle = accent;
      ctx.lineWidth = angle === 0.48 ? 4 : 1.5;
      ctx.strokeRect(-207, -207, 414, 414);
      ctx.restore();
    }
    for (const y of [-133, 133]) {
      line(
        [
          [-780, y],
          [-326, y],
        ],
        accent + 'bb',
        2,
      );
      star(-309, y, 9, accent);
    }
  }
  ctx.restore();
  if (id === 'bd2') {
    for (const y of [24, 296]) {
      line(
        [
          [25, y],
          [539, y],
        ],
        ink + '88',
      );
      line(
        [
          [25, y + (y === 24 ? 6 : -6)],
          [383, y + (y === 24 ? 6 : -6)],
        ],
        ink + '55',
      );
      star(549, y, 7, ink);
    }
  }
  painter.texture({ slices: 3 });
  if (!d.portrait.startsWith('art-')) {
    const [w, y] = { queen: [536, -16], bunny: [490, -10], bodycon: [493, -24] }[d.portrait];
    drawFace(ctx, image, 855 - w / 2, y, w, (w * image.height) / image.width);
  } else if (width) {
    const x = id === 'rise' ? 875 : 851;
    drawFace(ctx, image, x - width / 2, top, width, (width * image.height) / image.width);
  } else drawFace(ctx, image, 628, 0, 450, 320, true);
  const stars = preset
    ? [
        [650, 80, 12],
        [1026, 245, 20],
        [602, 114, 5],
        [676, 268, 7],
        [995, 54, 6],
      ]
    : [
        [642, 65, 12],
        [1033, 243, 14],
        [613, 103, 4],
        [667, 268, 7],
        [995, 54, 6],
      ];
  for (const [x, y, size] of stars) star(x, y, size, '#fff');
  ctx.letterSpacing = '4px';
  const dispatch = preset
    ? { x: 58, y: 52, width: 530, height: 30 }
    : { x: 58, y: 51, width: 525, height: 31 };
  painter.headline('kicker', 'CELESTE  /  ' + label, dispatch, {
    size: preset ? 25 : 26,
    color: ink,
    family: 'monospace',
  });
  const weekly = title === 'THIS WEEK';
  ctx.letterSpacing = weekly ? '-2px' : '0px';
  const family = 'Arial Black, sans-serif';
  const box = preset
    ? { x: 54, y: 92, width: 559, height: 110 }
    : { x: 54, y: 92, width: weekly ? 525 : 552, height: 111 };
  painter.headline('headline', title, box, { size: weekly ? 96 : 132, rgb: 2, family });
  if (id === 'wave') {
    circle(74, 245, 16, accent, 1, true);
    circle(74, 245, 23, accent + '99');
  } else
    line(
      [
        [59, 245],
        [110, 245],
      ],
      ink,
      5,
    );
  ctx.letterSpacing = '6px';
  painter.headline(
    'status',
    status,
    { x: id === 'wave' ? 114 : 136, y: 226, width: preset ? 370 : 391, height: 38 },
    { size: 32, family: 'monospace' },
  );
  painter.texture({ scanlines: true, corners: true });
  return { canvas, issues, alt: ['CELESTE / ' + label, title, status].join('\n') };
}
