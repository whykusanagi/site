// Scope the browser's Basic challenge to the studio directory. The sibling
// screenshot surface is used by /api/thumbnail and must stay public.
const root = '/tools/thumbnail-generator/studio/';
const challenge = 'Basic realm="Thumbnail Studio", charset="UTF-8"';
const encoder = new TextEncoder();

function authenticated(request, password) {
  const match = /^Basic +([A-Za-z0-9+/]+=*)$/i.exec(request.headers.get('Authorization') || '');
  if (!match) return false;
  const supplied = encoder.encode(match[1]);
  const expected = encoder.encode(btoa('studio:' + password));
  return supplied.length === expected.length && crypto.subtle.timingSafeEqual(supplied, expected);
}

function protect(response) {
  const result = new Response(response.body, response);
  result.headers.set('Cache-Control', 'private, no-store');
  result.headers.set('X-Robots-Tag', 'noindex, nofollow, noarchive');
  result.headers.set('X-Content-Type-Options', 'nosniff');
  result.headers.set('Referrer-Policy', 'no-referrer');
  return result;
}

export async function onRequest({ request, env, next }) {
  // Exports are generated entirely in the browser. No writes are needed.
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return protect(new Response('Read only', { status: 405, headers: { Allow: 'GET, HEAD' } }));
  }
  const url = new URL(request.url);
  if (url.protocol !== 'https:' || url.pathname === root.slice(0, -1)) {
    url.protocol = 'https:';
    if (url.pathname === root.slice(0, -1)) url.pathname = root;
    return protect(Response.redirect(url.href, 308));
  }

  // Preview builds deliberately have no production credentials.
  if (!env.THUMBNAIL_STUDIO_PASSWORD) {
    return protect(new Response('Studio unavailable', { status: 403 }));
  }
  if (!authenticated(request, env.THUMBNAIL_STUDIO_PASSWORD)) {
    return protect(
      new Response('Sign in to Thumbnail Studio', {
        status: 401,
        headers: { 'WWW-Authenticate': challenge },
      }),
    );
  }

  const headers = new Headers(request.headers);
  headers.delete('Authorization');
  return protect(await next(new Request(request, { headers })));
}
