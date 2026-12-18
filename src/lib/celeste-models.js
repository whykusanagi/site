import { MODELS } from '../3d/models.js';

const ORIGIN = 'https://whykusanagi.xyz';
const COOKIE = '__Host-celeste-model';
const TTL = 60;
const encoder = new TextEncoder();
const headers = {
  'Cache-Control': 'private, no-store',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'X-Content-Type-Options': 'nosniff',
  'X-Robots-Tag': 'noindex, nofollow',
};

function deny(status, extra = {}) {
  return new Response(null, { status, headers: { ...headers, ...extra } });
}

function session(request) {
  const cookie = (request.headers.get('Cookie') || '').split(';')
    .map(part => part.trim()).find(part => part.startsWith(COOKIE + '='));
  const id = cookie?.slice(COOKIE.length + 1);
  return /^[a-f0-9-]{36}$/.test(id ?? '') ? id : null;
}

// Public showcase, not user authentication. A copied URL needs the matching
// host-only cookie. Only the Worker can sign a different path or time.
export async function handleCelesteModel(request, env) {
  const url = new URL(request.url);
  const id = /^\/api\/celeste\/models\/([a-z]+)$/.exec(url.pathname)?.[1];
  if (!id || !Object.hasOwn(MODELS, id)) return deny(404);
  const issue = request.method === 'POST';
  if (!issue && request.method !== 'GET') return deny(405, { Allow: 'GET, POST' });
  if (url.origin !== ORIGIN || request.headers.get('Sec-Fetch-Site') !== 'same-origin' ||
      request.headers.get('Sec-Fetch-Dest') !== 'empty') return deny(403);
  if (issue && (url.search || request.headers.get('Origin') !== ORIGIN)) return deny(403);

  const secret = env.CELESTE_MODEL_SIGNING_KEY;
  const ip = request.headers.get('CF-Connecting-IP');
  if (!ip || !env.CELESTE_MODELS || !env.CELESTE_MODEL_LIMIT ||
      typeof secret !== 'string' || secret.length < 32) return deny(503);

  const now = Math.floor(Date.now() / 1000);
  const sid = session(request) ?? (issue ? crypto.randomUUID() : null);
  const grant = /^\?exp=(\d{10})&sig=([a-f0-9]{64})$/.exec(url.search);
  if (!issue && (!sid || !grant)) return deny(403);
  const expires = issue ? now + TTL : Number(grant[1]);
  if (expires <= now || expires > now + TTL) return deny(403);

  const { success } = await env.CELESTE_MODEL_LIMIT.limit({ key: request.method + ':' + ip });
  if (!success) return deny(429, { 'Retry-After': '60' });

  const key = await crypto.subtle.importKey('raw', encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
  const file = MODELS[id].file;
  const message = encoder.encode([url.origin, url.pathname, file, expires, sid].join('\n'));
  if (issue) {
    const signature = new Uint8Array(await crypto.subtle.sign('HMAC', key, message));
    const hex = Array.from(signature, byte => byte.toString(16).padStart(2, '0')).join('');
    return Response.json({ url: url.pathname + '?exp=' + expires + '&sig=' + hex }, {
      headers: {
        ...headers,
        'Set-Cookie': COOKIE + '=' + sid + '; Max-Age=600; Path=/; Secure; HttpOnly; SameSite=Strict',
      },
    });
  }

  const signature = Uint8Array.from(grant[2].match(/../g), pair => parseInt(pair, 16));
  if (!await crypto.subtle.verify('HMAC', key, signature, message)) return deny(403);
  const object = await env.CELESTE_MODELS.get(file);
  if (!object) return deny(404);
  return new Response(object.body, {
    headers: { ...headers, 'Content-Type': 'model/gltf-binary', 'Content-Length': String(object.size) },
  });
}
