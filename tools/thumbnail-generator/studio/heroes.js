import { hostedImage } from './hosted.js';
import { vibeFile } from './naming.js';

// Local and hosted originals share the same content ID.
export const library = new Map();
export const isLocal = (id) => id?.startsWith('art-');
export const builtins = {
  queen: 'CelesteQueen-8a89c177970b',
  bodycon: 'CelesteBodycon-adffafa91fed',
  bunny: 'CelesteBunny-645906f37d5b',
};
export const defaultFraming = (mode) => ({ mode, zoom: 100, x: 0, y: 0 });
export async function sha256(file) {
  const hash = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
  return Array.from(new Uint8Array(hash), (n) => n.toString(16).padStart(2, '0')).join('');
}
export async function digest(file) {
  if (!(file instanceof Blob) || file.size > 40 * 1024 * 1024) throw Error('Expected an image up to 40 MiB');
  return 'art-' + (await sha256(file));
}

export async function importArt(file, group = 'Queen', metadata) {
  if (file.size > 40 * 1024 * 1024) throw Error('Image exceeds 40 MiB');
  const id = await digest(file);
  const known = library.get(id);
  if (known) {
    known.file = file;
    if (metadata) Object.assign(known, metadata);
    return known;
  }
  const [outfit, pose = '', expression = ''] = (file.name || 'Artwork').replace(/\.[^.]+$/, '').split('__');
  const meta = metadata ?? { group, outfit, pose, expression };
  const { mode, preview } = await inspectArt(file);
  const entry = {
    id,
    file,
    head: file.head,
    ...meta,
    mode,
    preview,
  };
  library.set(id, entry);
  return entry;
}
export async function inspectArt(file) {
  const data = Array.from(new Uint8Array(await file.slice(0, 12).arrayBuffer()));
  const sig = String.fromCharCode(...data);
  if (!(
    sig.startsWith('\x89PNG\r\n\x1a\n') ||
    sig.startsWith('\xff\xd8\xff') ||
    (sig.startsWith('RIFF') && sig.endsWith('WEBP'))
  ))
    throw Error('Choose a PNG, JPEG or WebP still');
  const img = await createImageBitmap(file);
  try {
    if (img.width * img.height > 50000000) throw Error('Choose an image under 50 megapixels');
    const c = document.createElement('canvas'),
      scale = Math.min(1, 260 / Math.max(img.width, img.height));
    c.width = Math.max(1, Math.round(img.width * scale));
    c.height = Math.max(1, Math.round(img.height * scale));
    const ctx = c.getContext('2d');
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, c.width, c.height);
    const px = ctx.getImageData(0, 0, c.width, c.height).data;
    let clear = 0,
      visible = 0;
    for (let i = 3; i < px.length; i += 4) {
      if (px[i] < 32) clear++;
      else visible++;
    }
    if (!visible) throw Error('This artwork appears empty');
    const mode = clear > visible * 0.03 ? 'cutout' : 'illustration';
    return { mode, preview: c.toDataURL('image/webp', 0.9) };
  } finally {
    img.close();
  }
}
export async function readArt(id) {
  if (!/^art-[a-f0-9]{64}$/.test(id)) throw Error('Invalid artwork ID');
  let row = library.get(id);
  if (!row) {
    const file = await hostedImage(id);
    if ((await digest(file)) !== id) throw Error('Hosted image failed integrity verification.');
    row = await importArt(file, 'Hosted art');
  }
  return createImageBitmap(row.file);
}
// Source coordinates are in the trimmed WebP. Test against the same opaque
// portrait region as the renderer, mirrored when type is on the left.
export function checkPortrait({ left, full, head, factor, cx, top, width, height, visiblePixels }) {
  const distance = left ? cx : 1920 - cx;
  const edge = 1920 * (full ? 0.32 : 0.435);
  const issue =
    'Portrait hidden or cropped. Move it toward the ' + (left ? 'left' : 'right') + ' or reset framing.';
  if (visiblePixels < 1800 || top >= 1080 || top + height <= 0) return issue;
  if (!head) return distance < 0 || distance > edge ? issue : '';
  const x = cx - width / 2 + head[0] * factor;
  const y = top + head[1] * factor;
  const inset = Math.min(90, height * 0.055);
  const anchor = left ? x : 1920 - x;
  return anchor < inset || anchor > edge || y < inset || y > 1080 - inset ? issue : '';
}

// Handle rectangular art on its own side with a soft boundary at the type.
export function placeArt(x, art, e, accent) {
  const left = e.portraitSide === 'left',
    f = e.framing ?? defaultFraming(library.get(e.portrait).mode);
  const full = f.mode === 'illustration';
  const factor =
    ((full ? Math.max(1110 / art.width, 1080 / art.height) : Math.min(1040 / art.width, 1080 / art.height)) *
      f.zoom) /
    100;
  const width = art.width * factor,
    height = art.height * factor;
  const cx = (left ? 460 : 1460) + f.x * 9.3,
    cy = height < 1080 && !full ? 1080 - height / 2 : 540;
  const top = (height > 1080 && !full ? 0 : cy - height / 2) + f.y * 10.8;
  const layer = document.createElement('canvas');
  layer.width = 1920;
  layer.height = 1080;
  const pen = layer.getContext('2d');
  pen.imageSmoothingQuality = 'high';
  pen.drawImage(art, cx - width / 2, top, width, height);
  pen.globalCompositeOperation = 'destination-in';
  const g = pen.createLinearGradient(left ? 0 : 1920, 0, left ? 1920 : 0, 0);
  g.addColorStop(0, 'black');
  g.addColorStop(full ? 0.32 : 0.435, 'black');
  g.addColorStop(full ? 0.565 : 0.51, 'transparent');
  pen.fillStyle = g;
  pen.fillRect(0, 0, 1920, 1080);
  x.save();
  if (!full) {
    x.shadowBlur = 40;
    x.shadowColor = accent + '99';
  }
  x.drawImage(layer, 0, 0);
  x.restore();
  // Sample the final alpha after the fade. A transparent margin is not art.
  const px = pen.getImageData(0, 0, 1920, 1080).data;
  let visiblePixels = 0;
  for (let y = 0; y < 1080; y += 4)
    for (let x = 0; x < 1920; x += 4) if (px[(y * 1920 + x) * 4 + 3] >= 96) visiblePixels += 16;
  return checkPortrait({
    left,
    full,
    head: library.get(e.portrait)?.head,
    factor,
    cx,
    top,
    width,
    height,
    visiblePixels,
  });
}

export async function selectVibe(row) {
  const file = await vibeFile(row);
  if (row.hosted && (await digest(file)) !== row.id)
    throw Error('Hosted image failed integrity verification.');
  const {
    group,
    key,
    model,
    modelLabel,
    outfit,
    outfitLabel,
    variant,
    expression,
    pose,
    poseLabel,
    vibe,
    crop,
  } = row;
  return importArt(file, group, {
    head: row.head ?? file.head,
    title: row.title,
    rating: row.rating,
    expressionLabel: row.expressionLabel,
    group,
    key,
    model,
    modelLabel,
    outfit,
    outfitLabel,
    variant,
    expression,
    pose,
    poseLabel,
    vibe,
    crop,
  });
}

export function heroCatalog() {
  const items = Array.from(
    library.values(),
    ({ id, group, outfit, pose, expression, mode, model, variant, vibe, crop, rating, title }) => ({
      portrait: id,
      title,
      rating: rating || 'unreviewed',
      collection: group,
      outfit,
      pose,
      expression,
      ...(model ? { model, variant, vibe, crop } : {}),
      framing: defaultFraming(mode),
    }),
  );
  return { version: 'hero-catalog/1', items };
}
