// A second tab can lock the editor while decoded art remains in memory.
export async function verifySession() {
  const response = await fetch(new URL('./session', import.meta.url), {
    method: 'HEAD',
    cache: 'no-store',
    redirect: 'error',
    mode: 'same-origin',
  });
  if (response.status !== 204) throw Error('Unlock Studio again before exporting.');
}
