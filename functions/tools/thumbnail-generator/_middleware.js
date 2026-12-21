import { serveArt } from '../../../src/studio-art.js';
const generator = '/tools/thumbnail-generator';
const root = generator + '/studio/';
const legacy = new Set([generator, generator + '/', generator + '/index', generator + '/index.html']);
const cookieName = '__Secure-thumbnail-studio';
const lifetime = 12 * 60 * 60;
const encoder = new TextEncoder();
const downloads = new Set([
  'contract.txt',
  'week.json',
  'schema.json',
  'posts/',
  'posts/example.json',
  'posts/report.json',
  'posts/night.json',
  'posts/schema.json',
]);

function protect(response) {
  const result = new Response(response.body, {
    status: response.status,
    headers: response.headers,
    ...(response.headers.get('Content-Encoding') === 'gzip' ? { encodeBody: 'manual' } : {}),
  });
  result.headers.set('Cache-Control', 'private, no-store');
  result.headers.set('X-Robots-Tag', 'noindex, nofollow, noarchive');
  result.headers.set('X-Content-Type-Options', 'nosniff');
  result.headers.set('Referrer-Policy', 'same-origin');
  return result;
}

function loginPage(destination, failed = false) {
  // Only fixed filenames can appear in the HTML or the redirect.
  const file = downloads.has(destination) ? destination : '';
  return new Response(
    `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Content Studio · whyKusanagi</title>
  <link rel="icon" href="/assets/refresh/mark.webp">
  <link rel="stylesheet" href="/assets/css/studio-login.css">
</head>
<body>
  <main>
    <a href="/" class="brand"><img src="/assets/refresh/mark.webp" width="44" height="44" alt="">whyKusanagi</a>
    <h1>Content Studio</h1>
    <form method="post" action="${root}unlock">
      <input type="hidden" name="file" value="${file}">
      <label for="password">Password</label>
      <div class="entry">
        <input id="password" name="password" type="password" autocomplete="current-password" required autofocus
          maxlength="256" ${failed ? 'aria-invalid="true" aria-describedby="error"' : ''}>
        <button type="submit">Unlock <span aria-hidden="true">→</span></button>
      </div>
      ${failed ? '<p id="error" role="alert">Incorrect password. Try again.</p>' : ''}
    </form>
  </main>
</body>
</html>`,
    {
      status: 401,
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'Content-Security-Policy':
          "default-src 'none'; img-src 'self'; style-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
      },
    },
  );
}

function redirect(file, token, seconds) {
  return new Response(null, {
    status: 303,
    headers: {
      Location: root + (downloads.has(file) ? file : ''),
      'Set-Cookie': `${cookieName}=${token}; Path=${root}; Max-Age=${seconds}; HttpOnly; Secure; SameSite=Lax`,
    },
  });
}

// Bind grants to this host, their expiry and the current password. Rotating
// either secret invalidates sessions without storing the password in a cookie.
async function signature(env, host, expires) {
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(env.THUMBNAIL_STUDIO_SESSION_KEY),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const message = encoder.encode(JSON.stringify([host, expires, env.THUMBNAIL_STUDIO_PASSWORD]));
  const mac = await crypto.subtle.sign('HMAC', key, message);
  return btoa(String.fromCharCode(...new Uint8Array(mac)));
}

function matches(a, b) {
  const left = encoder.encode(a),
    right = encoder.encode(b);
  return left.length === right.length && crypto.subtle.timingSafeEqual(left, right);
}

async function authorized(request, env, host, now) {
  const prefix = cookieName + '=';
  const cookie = (request.headers.get('Cookie') || '')
    .split(';')
    .map((s) => s.trim())
    .find((s) => s.startsWith(prefix));
  const match = cookie?.slice(prefix.length).match(/^(\d{10})\.([A-Za-z0-9+/]{43}=)$/);
  if (!match) return false;
  const expires = Number(match[1]);
  if (expires <= now || expires > now + lifetime) return false;
  return matches(match[2], await signature(env, host, expires));
}

async function serve({ request, env, next }) {
  const url = new URL(request.url);
  // Fixed destinations discard the retired editor's query parameters.
  // Never forward a saved title, image URL or warning text to the login page.
  if (legacy.has(url.pathname) || (url.pathname === root && url.search)) {
    if (request.method !== 'GET' && request.method !== 'HEAD')
      return new Response('Method not allowed', { status: 405, headers: { Allow: 'GET, HEAD' } });
    return new Response(null, { status: 308, headers: { Location: root } });
  }
  const path = url.pathname.slice(root.length);
  const action = path === 'unlock' || path === 'lock';
  const post = request.method === 'POST';
  if (action ? !post : !['GET', 'HEAD'].includes(request.method)) {
    return new Response('Method not allowed', {
      status: 405,
      headers: { Allow: action ? 'POST' : 'GET, HEAD' },
    });
  }
  if (url.protocol !== 'https:' || url.pathname === root.slice(0, -1)) {
    if (post) return new Response('HTTPS required', { status: 403 });
    url.protocol = 'https:';
    if (url.pathname === root.slice(0, -1)) {
      url.pathname = root;
      url.search = '';
    }
    return Response.redirect(url.href, 308);
  }
  if (!env.THUMBNAIL_STUDIO_PASSWORD || !env.THUMBNAIL_STUDIO_SESSION_KEY) {
    return new Response('Studio unavailable', { status: 403 });
  }
  const now = Math.floor(Date.now() / 1000);
  if (post) {
    if (request.headers.get('Origin') !== url.origin) return new Response('Forbidden', { status: 403 });
    if (path === 'lock') return redirect('', '', 0);
    if (request.headers.get('Content-Type')?.split(';')[0] !== 'application/x-www-form-urlencoded') {
      return new Response('Expected a form', { status: 415 });
    }
    const length = Number(request.headers.get('Content-Length'));
    if (!length || length > 4096) return new Response('Invalid form size', { status: 413 });
    const data = new URLSearchParams(await request.text());
    const file = data.get('file');
    if (!matches(data.get('password') || '', env.THUMBNAIL_STUDIO_PASSWORD)) return loginPage(file, true);
    const expires = now + lifetime;
    return redirect(file, expires + '.' + (await signature(env, url.host, expires)), lifetime);
  }

  const api = path.startsWith('api/');
  const token = env.THUMBNAIL_ART_READ_TOKEN;
  const agent =
    api &&
    !path.startsWith('api/posts/') &&
    token &&
    matches(request.headers.get('Authorization') || '', 'Bearer ' + token);
  if (!agent && !(await authorized(request, env, url.host, now))) {
    if (request.method === 'GET' && (!path || path === 'index.html' || downloads.has(path))) {
      return loginPage(path);
    }
    return new Response(null, { status: 401 });
  }
  if (path === 'session') return new Response(null, { status: 204 });
  if (api) {
    const response = await serveArt(request, env.STUDIO_ART, path.slice(4));
    return request.method === 'HEAD' ? new Response(null, response) : response;
  }
  if (path === 'posts') return new Response(null, { status: 308, headers: { Location: root + 'posts/' } });
  const headers = new Headers(request.headers);
  headers.delete('Authorization');
  headers.delete('Cookie');
  return next(new Request(request, { headers }));
}

export async function onRequest(context) {
  return protect(await serve(context));
}
