import { articleDates, cleanUrl, isPost, ORIGIN as site, xmlEscape } from './pages.mjs';

const base = site + '/';
const id = (name) => ({ '@id': base + '#' + name });
const creator = {
  '@type': 'Person',
  ...id('whykusanagi'),
  name: 'whyKusanagi',
  alternateName: '草薙',
  url: base,
  description:
    'Virtual Streamer and developer of open-source software for code review, streaming and games.',
  sameAs: [
    'https://github.com/whykusanagi',
    'https://twitch.tv/whykusanagi',
    'https://youtube.com/@whykusanagi',
    'https://www.tiktok.com/@whykusanagi',
    'https://x.com/whykusanagi',
  ],
};
const celeste = {
  '@type': 'Person',
  ...id('celeste'),
  name: 'Celeste',
  alternateName: ['CelesteAI', 'Celeste AI'],
  url: base + 'celeste',
  image: 'https://s3.whykusanagi.xyz/Celeste_Vel_Icon.png',
  description:
    'The Queen of the Abyss, AI twin sister of whyKusanagi and the voice behind CelesteAI music.',
  sibling: id('whykusanagi'),
  sameAs: [
    'https://open.spotify.com/artist/1zxJS4bTXkQANH1dzcfKh1',
    'https://music.apple.com/us/artist/celesteai/1895699799',
  ],
};
const website = {
  '@type': 'WebSite',
  ...id('website'),
  url: base,
  name: 'whyKusanagi',
  publisher: id('whykusanagi'),
  inLanguage: 'en',
};
const cards = {
  home: 'whyKusanagi · Virtual Streamer and developer',
  celeste: 'Celeste · Queen of the Abyss',
  music: 'CelesteAI Music · ON MY WORD 合図',
  projects: 'Open source projects by whyKusanagi',
  blog: 'Corrupted Dispatch · Guides, research and releases',
  wallpapers: 'Celeste wallpapers for Wallpaper Engine',
  books: 'Digital doujinshi by whyKusanagi',
};
const adult = new Set(['/wallpapers', '/doujin', '/fall-of-kirara', '/bastard-hero']);
function banner(route) {
  if (route.startsWith('/blog/')) return 'blog';
  if (route.startsWith('/tools') || route === '/countdown') return 'projects';
  if (adult.has(route) && route !== '/wallpapers') return 'books';
  return { '/celeste': 'celeste', '/music': 'music', '/wallpapers': 'wallpapers' }[route] || 'home';
}
const entities = { amp: '&', quot: '"', apos: "'", lt: '<', gt: '>', nbsp: ' ' };
const plain = (value) =>
  value
    .replace(/<[^>]*>/g, '')
    .replace(
      /&(amp|quot|apos|lt|gt|nbsp|#\d+);/g,
      (_, key) => entities[key] ?? String.fromCodePoint(+key.slice(1)),
    )
    .replace(/\s+/g, ' ')
    .trim();
function list(name, items) {
  return {
    '@type': 'ItemList',
    name,
    numberOfItems: items.length,
    itemListElement: items.map((item, i) => ({ '@type': 'ListItem', position: i + 1, item })),
  };
}
function collection(route, html) {
  if (route === '/tools') {
    return list(
      'Projects',
      [
        ...html.matchAll(
          /<h3><a href="(https:\/\/github.com\/whykusanagi\/[^"]+)">([^<]+)<\/a><\/h3>\s*<p>(.*?)<\/p>/gs,
        ),
      ].map(([, url, name, desc]) => ({
        '@type': 'SoftwareSourceCode',
        name: plain(name),
        url,
        codeRepository: url,
        description: plain(desc),
        author: id('whykusanagi'),
      })),
    );
  }
  if (route === '/music') {
    return list(
      'Albums',
      [...html.matchAll(/<ol class="tracks">([\s\S]*?)<\/ol>/g)].map(([, songs], index) => ({
        '@type': 'MusicAlbum',
        name: index === 0 ? 'ON MY WORD 合図' : 'Abyssal Conquest',
        byArtist: id('celeste'),
        track: [...songs.matchAll(/<li><span>\d+<\/span>(.*?)<\/li>/g)].map(([, title]) => ({
          '@type': 'MusicRecording',
          name: plain(title),
          byArtist: id('celeste'),
        })),
      })),
    );
  }
  if (route === '/blog/') {
    return list(
      'Corrupted Dispatch',
      [
        ...html.matchAll(
          /<a class="ct-post-card" href="([^"]+)"[^>]*>[\s\S]*?class="ct-post-title">([^<]+)<\/h3>/g,
        ),
      ].map(([, path, title]) => ({ '@type': 'Article', url: site + path, name: plain(title) })),
    );
  }
}
export function discovery(file, html) {
  const route = cleanUrl(file),
    url = site + route,
    post = isPost(file);
  const title = plain(html.match(/<title>([^<]+)<\/title>/)[1]);
  const description = plain(html.match(/<meta name="description" content="([^"]+)"/)[1]);
  const art = banner(route),
    image = base + 'assets/share/' + art + '.jpg';
  const crumbs = [['Home', base]];
  if (post) crumbs.push(['Corrupted Dispatch', base + 'blog/']);
  if (route.startsWith('/tools/') || route === '/countdown') crumbs.push(['Projects', base + 'tools']);
  if (art === 'books' && route !== '/doujin') crumbs.push(['Doujin', base + 'doujin']);
  if (route !== '/') crumbs.push([title, url]);
  const graph = [website, creator, celeste];
  if (crumbs.length > 1) {
    graph.push({
      '@type': 'BreadcrumbList',
      itemListElement: crumbs.map(([name, item], i) => ({
        '@type': 'ListItem',
        position: i + 1,
        name,
        item,
      })),
    });
  }
  const main = collection(route, html);
  const page = {
    '@type': main ? 'CollectionPage' : 'WebPage',
    '@id': url + '#page',
    url,
    name: title,
    description,
    isPartOf: id('website'),
    inLanguage: 'en',
    image,
  };
  if (main) page.mainEntity = main;
  if (route === '/celeste') page.mainEntity = id('celeste');
  if (route === '/music') page.about = id('celeste');
  if (route === '/') page.about = [id('whykusanagi'), id('celeste')];
  if (adult.has(route)) page.isFamilyFriendly = false;
  graph.push(page);
  const social = {
    'og:type': post ? 'article' : 'website',
    'og:site_name': 'whyKusanagi',
    'og:url': url,
    'og:title': title,
    'og:description': description,
    'og:image': image,
    'og:image:type': 'image/jpeg',
    'og:image:width': '1200',
    'og:image:height': '630',
    'og:image:alt': cards[art],
    'twitter:card': 'summary_large_image',
    'twitter:site': '@whykusanagi',
    'twitter:url': url,
    'twitter:title': title,
    'twitter:description': description,
    'twitter:image': image,
    'twitter:image:alt': cards[art],
  };
  if (post) {
    const dates = articleDates(html);
    const section = plain(html.match(/class="ct-kicker">([\s\S]*?)<\/div>/)[1])
      .split('//')
      .at(-1)
      .trim();
    const headline = plain(html.match(/<h1 class="ct-title">([\s\S]*?)<\/h1>/)[1]);
    page.mainEntity = { '@id': url + '#article' };
    const article = {
      '@type': 'Article',
      '@id': url + '#article',
      headline,
      description,
      url,
      image,
      articleSection: section,
      ...dates,
      mainEntityOfPage: { '@id': page['@id'] },
      author: id('celeste'),
      publisher: id('whykusanagi'),
      inLanguage: 'en',
    };
    graph.push(article);
    social['article:author'] = base + 'celeste';
    social['article:published_time'] = dates.datePublished;
    social['article:modified_time'] = dates.dateModified;
    social['article:section'] = section;
  }
  const structured = JSON.stringify(
    { '@context': 'https://schema.org', '@graph': graph },
    null,
    2,
  ).replaceAll('<', '\\u003c');
  return [
    '<!-- search -->',
    '<link rel="canonical" href="' + url + '">',
    '<link rel="alternate" type="application/rss+xml" title="Corrupted Dispatch" href="/feed.xml">',
    '<meta name="robots" content="' +
      (adult.has(route) ? 'index, follow, noimageindex' : 'index, follow, max-image-preview:large') +
      '">',
    ...(adult.has(route) ? ['<meta name="rating" content="adult">'] : []),
    ...Object.entries(social).map(
      ([key, value]) =>
        '<meta ' +
        (key.startsWith('twitter:') ? 'name' : 'property') +
        '="' +
        key +
        '" content="' +
        xmlEscape(value) +
        '">',
    ),
    '<script type="application/ld+json">',
    structured,
    '</script>',
    '<!-- /search -->',
  ].join('\n');
}
