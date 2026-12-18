/**
 * `key` is what gets persisted, so renaming one silently resets a visitor's
 * choice. `label` is what they read.
 */
export const MODELS = {
  queen: {
    label: 'Corrupted Queen',
    file: 'CelesteQueen-8a89c177970b.vrm',
  },
  bodycon: {
    label: 'Bodycon',
    file: 'CelesteBodycon-adffafa91fed.vrm',
  },
  bunny: {
    label: 'Bunny',
    file: 'CelesteBunny-645906f37d5b.vrm',
  },
};

/** The one fetched on load. Every other model is opt-in. */
export const DEFAULT_MODEL = 'queen';

export const modelKeys = () => Object.keys(MODELS);

/**
 * A key we still recognise, or the default.
 *
 * Object.hasOwn, not truthiness: `MODELS['__proto__']` returns
 * Object.prototype, which is truthy, so a bare `MODELS[key]` check lets
 * '__proto__', 'constructor' and 'toString' through as if they were models -
 * and modelUrl then builds `/models/undefined`. This value comes out of
 * localStorage, where it survives deploys and can be edited by hand, so it is
 * genuinely untrusted input.
 */
export const normalizeModel = (key) =>
  (typeof key === 'string' && Object.hasOwn(MODELS, key) ? key : DEFAULT_MODEL);

// Only loopback development serves local files. Never fall back to public
// storage when a grant or the private stream is unavailable.
export async function modelUrl(key) {
  const id = normalizeModel(key);
  if (['localhost', '127.0.0.1', '[::1]'].includes(globalThis.location?.hostname)) {
    return '/models/' + MODELS[id].file;
  }
  const path = '/api/celeste/models/' + id;
  const response = await fetch(path, {
    method: 'POST', mode: 'same-origin', credentials: 'same-origin',
    cache: 'no-store', redirect: 'error',
  });
  if (!response.ok) throw new Error('Model grant unavailable (' + response.status + ')');
  const { url } = await response.json();
  if (typeof url !== 'string' || !url.startsWith(path + '?')) throw new Error('Invalid model grant');
  return url;
}

export const modelLabel = (key) => MODELS[normalizeModel(key)].label;

export function portraitUrl(key, view = 'stage') {
  const suffix = view === 'stage' ? '-stage.webp' : '.webp';
  return '/assets/celeste/' + MODELS[normalizeModel(key)].file.replace(/\.vrm$/, suffix);
}
