// Replay external references without committing artwork or updating any baselines.
import { readdir, open, mkdtemp, rm } from 'node:fs/promises';
import { join, basename } from 'node:path';
import { tmpdir } from 'node:os';
import sharp from 'sharp';
import { previewFile } from './studio-preview.mjs';

const folder = process.argv[2];
if (!folder || process.argv.length !== 3)
  throw Error('Supply a private folder of paired <name>.json and <name>.png files.');
const files = (await readdir(folder)).filter((f) => f.endsWith('.json')).sort();
if (!files.length) throw Error('No JSON drafts to verify');
async function readDraft(name) {
  const file = await open(join(folder, name), 'r');
  try {
    const data = Buffer.alloc(3000001);
    let length = 0;
    while (length < data.length) {
      const { bytesRead } = await file.read(data, length, data.length - length);
      if (!bytesRead) return JSON.parse(data.toString('utf8', 0, length));
      length += bytesRead;
    }
    throw Error(name + ' exceeds the draft limit');
  } finally {
    await file.close();
  }
}
const temp = await mkdtemp(join(tmpdir(), 'studio-check-'));
try {
  for (const file of files) {
    const name = basename(file, '.json') + '.png',
      out = join(temp, name);
    const result = await previewFile(await readDraft(file), out);
    const decode = (path) =>
      sharp(path, { limitInputPixels: 4096000 }).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const [actual, expected] = await Promise.all([decode(out), decode(join(folder, name))]);
    if (
      actual.info.width !== expected.info.width ||
      actual.info.height !== expected.info.height ||
      actual.info.channels !== 4 ||
      expected.info.channels !== 4
    )
      throw Error(name + ' dimensions or channel count changed');
    let changedPixels = 0,
      maxDelta = 0;
    for (let i = 0; i < actual.data.length; i += 4) {
      if (actual.data.readUInt32LE(i) === expected.data.readUInt32LE(i)) continue;
      changedPixels++;
      for (let j = 0; j < 4; j++)
        maxDelta = Math.max(maxDelta, Math.abs(actual.data[i + j] - expected.data[i + j]));
    }
    console.log(
      JSON.stringify({ file, browser: result.browser, sha256: result.sha256, changedPixels, maxDelta }),
    );
    if (changedPixels) process.exitCode = 1;
  }
} finally {
  await rm(temp, { recursive: true, force: true });
}
