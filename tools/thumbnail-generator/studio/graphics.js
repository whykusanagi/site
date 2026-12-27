import { draw } from './render.js';
import { drawCard } from './discord-card.js';
import { hostedImage } from './hosted.js';
import { builtins, sha256, digest, inspectArt } from './heroes.js';
import { renderReport } from './posts/report.js';
import { drawGuide } from './guide.js';
import { resolveBuiltinReport } from './posts/contract.js';
import { graphics, validateGraphic } from './graphic-contract.js';
import { createFrameClock } from './theme.js';
import { verifySession } from './session.js';
import { zip } from './zip.js';

const handle = '@whyKusanagi';
async function load(path) {
  const image = new Image();
  image.src = new URL(path, import.meta.url).href;
  await image.decode();
  return image;
}
async function landscape(d) {
  const [width, height] = graphics[d.layout].size;
  const canvas = Object.assign(document.createElement('canvas'), { width, height });
  const c = canvas.getContext('2d'),
    issues = [];
  const discord = d.layout === 'discord';
  const [sky, seal, portrait] = await Promise.all([
    load('/assets/celeste/abyss.webp'),
    load('seal.png'),
    load('/assets/celeste/' + builtins[d.portrait] + '.webp'),
  ]);
  c.imageSmoothingQuality = 'high';
  const scale = Math.max(width / sky.width, height / sky.height);
  c.drawImage(
    sky,
    (width - sky.width * scale) / 2,
    (height - sky.height * scale) / 2,
    sky.width * scale,
    sky.height * scale,
  );
  const tint = c.createLinearGradient(0, 0, width, height);
  tint.addColorStop(0, discord ? '#1b122ab0' : '#100d1cfa');
  tint.addColorStop(0.48, discord ? '#5d3d8860' : '#21102bea');
  tint.addColorStop(1, '#9a408762');
  c.fillStyle = tint;
  c.fillRect(0, 0, width, height);
  const center = width * (discord ? 0.59 : 0.8);
  c.save();
  c.globalCompositeOperation = 'screen';
  c.globalAlpha = discord ? 0.46 : 0.7;
  c.drawImage(seal, center - height * 0.62, -height * 0.07, height * 1.24, height * 1.24);
  c.restore();
  const rng = createFrameClock({ seed: d.seed }).rngAt(d.layout);
  for (let i = 0; i < 150; i++) {
    const x = rng() * width,
      y = rng() * height;
    if (!discord && x < width * 0.58) continue;
    c.fillStyle = i % 12 ? '#fff9ff9a' : '#ffe0aa';
    const r = 1 + rng() * 2;
    c.fillRect(x, y, r, r);
    if (i % 12 === 0) {
      c.save();
      c.translate(x, y);
      c.beginPath();
      c.moveTo(0, -r * 5);
      for (let j = 0; j < 4; j++) {
        c.quadraticCurveTo(0, 0, r * 5, 0);
        c.rotate(Math.PI / 2);
      }
      c.fill();
      c.restore();
    }
  }
  const h = height * (discord ? 1.47 : 1.37),
    w = (h * portrait.width) / portrait.height;
  c.shadowBlur = 36;
  c.shadowColor = '#e38bff75';
  c.drawImage(portrait, center - w * 0.47, discord ? height * 0.095 : 16, w, h);
  c.shadowBlur = 0;
  const fade = c.createLinearGradient(0, 0, 0, height);
  fade.addColorStop(0, discord ? '#0d091bee' : '#130c2422');
  fade.addColorStop(discord ? 0.25 : 0.14, '#170c2900');
  fade.addColorStop(0.76, '#100b2200');
  fade.addColorStop(1, '#170c29bb');
  c.fillStyle = fade;
  c.fillRect(0, 0, width, height);
  if (discord)
    return { canvas, issues, alt: 'Celeste against a violet night sky and the glowing Abyss seal.' };
  function type(field, str, y, size, min, font, color, weight = 'bold') {
    do {
      c.font = weight + ' ' + size + 'px ' + font;
      if (c.measureText(str).width <= 634) break;
      size--;
    } while (size >= min);
    if (size < min) {
      issues.push('Shorten ' + field);
      return;
    }
    c.fillStyle = color;
    c.fillText(str, 60, y);
  }
  type('kicker', d.kicker.toUpperCase(), 94, 26, 21, 'Menlo', '#ffe0aa', 'normal');
  const lines = d.headline.split('\n');
  lines.forEach((line, i) =>
    type(
      'headline line ' + (i + 1),
      line,
      lines.length === 1 ? 301 : 242 + 103 * i,
      91,
      53,
      'Georgia',
      i ? '#ff98c4' : '#fff9ff',
      i ? 'italic bold' : 'bold',
    ),
  );
  type('subtitle', d.subtitle, 428, 33, 25, 'Arial', '#e5d9f4', 'normal');
  c.fillStyle = '#ff8ec0';
  c.fillRect(60, 508, 88, 4);
  type('handle', handle, 568, 32, 27, 'Georgia', '#ff98c4');
  return { canvas, issues, alt: [d.kicker, ...lines, d.subtitle, handle].join('\n') };
}
async function messageCard(d, files) {
  if (!d.portrait.startsWith('art-')) {
    if (files.length) throw Error('Choose a custom portrait ID before adding a headshot.');
    return drawCard(d, await load('/assets/celeste/' + builtins[d.portrait] + '.webp'));
  }
  if (files.length > 1) throw Error('Choose one headshot per message card.');
  const file = files[0] || (await hostedImage(d.portrait));
  if ((await digest(file)) !== d.portrait)
    throw Error('Headshot ID mismatch. Select the original image for this card.');
  const art = await inspectArt(file);
  if (art.mode !== 'cutout') throw Error('Choose a headshot with a transparent background.');
  // Use the same image decoder as the original cards. Studio permits data images.
  const url = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
  return drawCard(d, await load(url));
}
export async function previewGraphic(input, files = []) {
  await document.fonts.ready;
  if (input?.version === 'studio-post/1') {
    const post = resolveBuiltinReport(input);
    return { ...(await renderReport(post, { handle })), alt: post.alt };
  }
  const d = validateGraphic(input);
  let result;
  if (d.layout === 'discord-card') result = await messageCard(d, files);
  else if (d.layout === 'guide') result = await drawGuide(d, handle);
  else if (d.layout === 'thumbnail') {
    const canvas = await draw(d);
    result = {
      canvas,
      issues: canvas.fitIssue ? [canvas.fitIssue] : [],
      alt: d.series + ' · ' + d.headline + ' · ' + handle,
    };
  } else result = await landscape(d);
  if (d.alt) result.alt = d.alt;
  return result;
}
export async function renderGraphic(input, files = []) {
  await verifySession();
  validateGraphic(input);
  const { canvas, issues, alt } = await previewGraphic(input, files);
  if (issues.length) throw Error(issues.join(' · '));
  const png = await new Promise((resolve) => canvas.toBlob(resolve));
  if (!png) throw Error('PNG export failed');
  const receipt = {
    version: input.version,
    renderer: 'studio-graphic/1',
    state: 'needs_review',
    layout: input.layout,
    seed: input.seed,
    ...(input.layout === 'discord-card' ? { card: input.card, portrait: input.portrait } : {}),
    width: canvas.width,
    height: canvas.height,
    sha256: await sha256(png),
  };
  const json = (v) => new Blob([JSON.stringify(v, null, 2)]);
  const archive = await zip([
    ['graphic.png', png],
    ['graphic.json', json(input)],
    ['caption.txt', new Blob([input.caption || ''])],
    ['alt.txt', new Blob([alt])],
    ['receipt.json', json(receipt)],
  ]);
  return { archive, png, receipt, alt };
}
