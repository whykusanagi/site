/**
 * Shared page inventory for the sitemap, feed, OG warmer and SEO checker.
 *
 * Single source of truth for two things that must never disagree: which files
 * are indexable, and what each one's canonical URL is. ai-index.xml drifted to
 * 8 of 50 URLs and an 8-month-stale lastmod precisely because that list was
 * hand-maintained.
 */
import { execFileSync } from 'node:child_process';
import { readFileSync, statSync } from 'node:fs';

export const ORIGIN = 'https://whykusanagi.xyz';

/** See spec S1 for the reason attached to each exclusion. */
export const EXCLUDED = new Set([
  '404.html',                                // error page
  'blog/_template.html',                     // authoring template
  'subathon-tracker.html',                   // OBS overlay
  'subathon.html',                           // between events
  'tools/thumbnail-generator/index.html',    // legacy capture page for saved links
  'tools/thumbnail-generator/studio/index.html', // unlisted authoring workspace
  'tools/neo-deco-portrait/index.html',      // render target, no inbound links
  'celeste-cli-presentation.html',           // pitch deck, not an article
  'celeste-ops-presentation.html',           // pitch deck, not an article
]);

/**
 * Cloudflare Pages 308s `/foo.html` to `/foo`, so the extensionless form is the
 * only one that answers 200 — canonicals, sitemap entries and internal links all
 * have to use it.
 */
export function cleanUrl(file) {
  if (file === 'index.html') return '/';
  if (file.endsWith('/index.html')) return '/' + file.slice(0, -'index.html'.length);
  return '/' + file.replace(/\.html$/, '');
}

export function allPages() {
  return execFileSync('git', ['ls-files', '*.html'], { encoding: 'utf8' })
    .split('\n')
    .filter(Boolean);
}

export function indexablePages() {
  return allPages().filter((f) => !EXCLUDED.has(f));
}

/** The listing and draft template are never feed entries. */
export function isPost(file) {
  return file.startsWith('blog/') && !['blog/index.html', 'blog/_template.html'].includes(file);
}

/** Last commit date, falling back to mtime for a file that isn't committed yet. */
export function lastmod(file) {
  // Moving a post to a new layout does not change its editorial date.
  if (isPost(file)) {
    const dates = articleDates(readFileSync(file, 'utf8'));
    return dates.dateModified;
  }
  // A file with uncommitted changes is dated TODAY, not by its last commit.
  //
  // Without this the generator is chicken-and-egg with its own CI check:
  // `git log -1` reports the previous commit's date, so a sitemap generated
  // before committing an edited page is already stale the moment that commit
  // lands - and "Generated files are current" fails on the first push of any
  // PR that touches an HTML file. Dating pending edits today produces the
  // value the file will have once committed, so one pass is enough.
  const dirty = execFileSync('git', ['status', '--porcelain', '--', file], {
    encoding: 'utf8',
  }).trim();
  // Both branches of this function must render dates in the same timezone,
  // or the two disagree by a day for part of the clock and `npm run sitemap`
  // never converges. `git log --date=short` below renders in the committer's
  // *local* timezone, so this branch has to match with a local date too -
  // `toISOString()` is UTC, which drifts a day ahead of the local branch for
  // anyone west of UTC after ~17:00 local (this machine is UTC-7).
  if (dirty) return new Date().toLocaleDateString('en-CA');

  const out = execFileSync('git', ['log', '-1', '--format=%ad', '--date=short', '--', file], {
    encoding: 'utf8',
  }).trim();
  return out || statSync(file).mtime.toISOString().slice(0, 10);
}

export function xmlEscape(s) {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}


/** The public byline dates are shared by the feed, social graph and sitemap. */
export function articleDates(html) {
  const header = html.match(/<header class="ct-masthead">([\s\S]*?)<\/header>/)?.[1] ?? '';
  const dates = [...header.matchAll(/<time\b[^>]*datetime="([^"]+)"/g)].map(m => m[1]);
  if (dates.length < 1 || dates.length > 2 || dates.some(d =>
    !/^\d{4}-\d{2}-\d{2}$/.test(d) || new Date(d).toISOString().slice(0,10) !== d
  ) || dates[1] < dates[0]) throw Error('Check the visible article dates');
  return { datePublished: dates[0], dateModified: dates[1] ?? dates[0] };
}
