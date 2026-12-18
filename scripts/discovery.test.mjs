import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ORIGIN, allPages, articleDates, cleanUrl, indexablePages, isPost } from './lib/pages.mjs';
import { discovery } from './lib/discovery.mjs';

const read = (file) => readFileSync(file, 'utf8');
const routes = new Set(allPages().map(cleanUrl));
const pages = new Map(indexablePages().map((file) => [cleanUrl(file), read(file)]));
const posts = indexablePages().filter(isPost).map(cleanUrl);
const graph = (route) =>
  JSON.parse(pages.get(route).match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1])[
    '@graph'
  ];
const items = (route) =>
  graph(route)
    .find((x) => x['@type'] === 'CollectionPage')
    .mainEntity.itemListElement.map((x) => x.item);

test('Search metadata is generated from current page content with distinct titles and descriptions', () => {
  const titles = new Set(),
    summaries = new Set();
  for (const file of indexablePages()) {
    const route = cleanUrl(file),
      html = pages.get(route);
    assert.ok(html.includes(discovery(file, html)), file + ' needs npm run og-cards');
    const page = graph(route).find((x) => x['@id'] === ORIGIN + route + '#page');
    assert.ok(!titles.has(page.name) && !summaries.has(page.description), route);
    titles.add(page.name);
    summaries.add(page.description);
    assert.ok(html.includes('<meta name="robots" content="index, follow, '), route);
    if (route !== '/') {
      const crumbs = graph(route).find(node => node['@type'] === 'BreadcrumbList').itemListElement;
      assert.ok(crumbs.length >= 2, route);
      assert.equal(crumbs[0].item, ORIGIN + '/');
      assert.equal(crumbs.at(-1).item, ORIGIN + route);
      for (const crumb of crumbs) assert.ok(pages.has(new URL(crumb.item).pathname), crumb.item);
    }
    assert.equal(html.match(/<h1\b/gi)?.length, 1, route);
  }
});

test('Every canonical route is reachable from home without JavaScript', () => {
  const seen = new Set(['/']);
  for (const route of seen) {
    for (const [, href] of pages.get(route).matchAll(/<a\b[^>]*\bhref="([^"]+)"/gi)) {
      const url = new URL(href, ORIGIN + route);
      if (url.origin !== ORIGIN) continue;
      if (!pages.has(url.pathname)) {
        assert.ok(
          routes.has(url.pathname) || url.pathname === '/feed.xml' || url.pathname.startsWith('/assets/'),
          route + ' links to unknown destination ' + href,
        );
        continue;
      }
      seen.add(url.pathname);
      if (url.hash && !url.hash.startsWith('#:~:')) {
        const anchor = decodeURIComponent(url.hash.slice(1));
        assert.ok(
          pages.get(url.pathname).includes('id="' + anchor + '"'),
          route + ' links to missing ' + href,
        );
      }
    }
  }
  assert.deepEqual(
    [...pages.keys()].filter((route) => !seen.has(route)),
    [],
  );
});

test('Dispatch, feed, sitemap and article dates stay consistent', () => {
  const feed = read('feed.xml'),
    sitemap = read('sitemap.xml');
  const entries = [...feed.matchAll(/<item>([\s\S]*?)<\/item>/g)].map((m) => m[1]);
  assert.equal(entries.length, posts.length);
  assert.deepEqual(
    items('/blog/')
      .map((item) => item.url)
      .sort(),
    posts.map((route) => ORIGIN + route).sort(),
  );
  for (const route of posts) {
    const url = ORIGIN + route;
    const dates = articleDates(pages.get(route));
    const article = graph(route).find((item) => item['@type'] === 'Article');
    assert.equal(article.datePublished, dates.datePublished);
    assert.equal(article.dateModified, dates.dateModified);
    assert.ok(article.headline && article.articleSection && article.author['@id']);
    const entry = entries.find((text) => text.includes('<link>' + url + '</link>'));
    assert.ok(
      entry?.includes('<pubDate>' + new Date(dates.datePublished).toUTCString() + '</pubDate>'),
      route,
    );
    assert.ok(
      sitemap.includes('<loc>' + url + '</loc>\n    <lastmod>' + dates.dateModified + '</lastmod>'),
      route,
    );
    assert.ok(
      pages.get('/blog/').includes('href="' + route + '" data-kind=') &&
        pages
          .get('/blog/')
          .split('href="' + route + '" data-kind=')[1]
          .split('</a>')[0]
          .includes('datetime="' + dates.datePublished + '"'),
      route,
    );
  }
});

test('Projects and recordings have matching visible entries', () => {
  const projects = items('/tools');
  assert.equal(projects.length, pages.get('/tools').match(/class="tool /g).length);
  assert.ok(projects.length >= 13);
  for (const project of projects) {
    assert.ok(
      pages.get('/tools').includes('href="' + project.codeRepository + '">' + project.name + '</a>'),
    );
    assert.ok(project.description);
  }
  const albums = items('/music');
  assert.equal(albums.length, 2);
  for (const album of albums) assert.ok(album.track.length && album.track.every((track) => track.name));
  assert.equal(
    albums.flatMap((album) => album.track).length,
    pages.get('/music').match(/<li><span>\d+<\/span>/g).length,
  );
});

test('Search crawlers can use public pages while model training stays disallowed', () => {
  const policy = read('robots.txt').replace(/#.*$/gm, '');
  const groups = policy
    .split(/User-agent:\s*/i)
    .slice(1)
    .map((s) => s.trim().split('\n'));
  const rules = (agent) =>
    (groups.find(([name]) => name === agent) ?? groups.find(([name]) => name === '*')).slice(1);
  for (const agent of ['OAI-SearchBot', 'Claude-SearchBot', 'PerplexityBot', 'Googlebot', 'bingbot']) {
    assert.ok(rules(agent).includes('Allow: /'));
    assert.ok(rules(agent).includes('Disallow: /api/'));
    assert.ok(!rules(agent).includes('Disallow: /'));
  }
  for (const agent of ['GPTBot', 'ClaudeBot', 'Google-Extended', 'CCBot'])
    assert.ok(rules(agent).includes('Disallow: /'));
});
