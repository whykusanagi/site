import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { setTimeout as pause } from 'node:timers/promises';

export function studioStorage(connect) {
  const wrangler = (...args) =>
    JSON.parse(
      execFileSync(process.execPath, [resolve('node_modules/wrangler/bin/wrangler.js'), ...args, '--json'], {
        encoding: 'utf8',
      }),
    );
  const bucket = 'whykusanagi-thumbnail-studio';
  let endpoint, token;
  if (connect) {
    const accounts = wrangler('whoami').accounts;
    const account = process.env.CLOUDFLARE_ACCOUNT_ID || (accounts.length === 1 && accounts[0].id);
    if (!account) throw Error('Select the publishing account');
    token = wrangler('auth', 'token').token;
    endpoint =
      'https://api.cloudflare.com/client/v4/accounts/' + account + '/r2/buckets/' + bucket + '/objects/';
  }
  async function object(key, body, optional = false) {
    for (let attempt = 0; ; attempt++) {
      try {
        const url = key.startsWith('?') ? endpoint.slice(0, -1) + key : endpoint + key;
        const res = await fetch(url, {
          method: body ? 'PUT' : 'GET',
          body,
          redirect: 'error',
          signal: AbortSignal.timeout(120000),
          headers: {
            Authorization: 'Bearer ' + token,
            'Content-Type': key.endsWith('.json') ? 'application/json' : 'application/octet-stream',
          },
        });
        if (optional && res.status === 404) return null;
        if (!res.ok) throw Error('R2 ' + (body ? 'write' : 'read') + ' ' + key + ' HTTP ' + res.status);
        return Buffer.from(await res.arrayBuffer());
      } catch (e) {
        if (attempt === 4) throw e;
        console.warn(e.message, 'retrying');
        await pause(1500 * 2 ** attempt);
      }
    }
  }
  async function upload(key, data) {
    await object(key, data);
    const read = await object(key);
    if (!read.equals(data)) throw Error('Verification failed for ' + key);
  }
  return { endpoint, object, upload };
}
