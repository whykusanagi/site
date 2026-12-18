// Stamp real links into the static pages. Only the mobile toggle needs JS.
const header = `<header data-site-nav class="top"><div class="bound bar">
  <a href="/" class="word"><img src="/assets/refresh/mark.webp" width="42" height="42" alt="">whyKusanagi</a>
 <button hidden id="menu" aria-expanded="false" aria-controls="nav">Menu ☰</button>
 <nav id="nav" aria-label="Primary">
  <a href="/">Home</a>
  <a href="/celeste">Celeste</a>
  <a href="/tools">Projects</a>
  <a href="/music">Music</a>
  <a href="/wallpapers">Wallpapers</a>
  <a href="/doujin">Doujin</a>
  <a href="/blog/">Dispatch</a>
 </nav>
 <a href="/links" class="linkout">All links <svg aria-hidden="true" viewBox="0 0 24 24" class="arrow"><path d="M4 12h16m-7-7 7 7-7 7" stroke="currentColor" stroke-width="1.65" fill="none"/></svg></a></div></header>`;
const footer = `<footer data-site-footer><div class="bound"><div class="foot">
  <a href="/" class="word"><img src="/assets/refresh/mark.webp" width="42" height="42" alt="">whyKusanagi</a>
 <div class="socials">
  <a href="https://twitch.tv/whykusanagi" aria-label="Twitch" title="Twitch"><i aria-hidden="true">&#xf1e8;</i></a>
  <a href="https://youtube.com/@whykusanagi" aria-label="YouTube" title="YouTube"><i aria-hidden="true">&#xf167;</i></a>
  <a href="https://x.com/whykusanagi" aria-label="X" title="X"><i aria-hidden="true">&#xe61b;</i></a>
  <a href="https://discord.gg/uCG766xfnB" aria-label="Discord" title="Discord"><i aria-hidden="true">&#xf392;</i></a>
  <a href="https://github.com/whykusanagi" aria-label="GitHub" title="GitHub"><i aria-hidden="true">&#xf09b;</i></a>
  <a href="https://www.tiktok.com/@whykusanagi" aria-label="TikTok" title="TikTok"><i aria-hidden="true">&#xe07b;</i></a></div></div>
<div class="legal"><small>© 2026 whykusanagi &nbsp; · &nbsp; 18+ only</small>
  <a href="/privacy">Privacy</a>
  <a href="/terms">Terms</a>
  <a href="/dmca">DMCA</a>
  <a href="/refunds">Refunds</a></div></div></footer>`;

export function layout(html, route) {
  const active = route.startsWith('/blog/')
    ? '/blog/'
    : route.startsWith('/tools/') || route === '/countdown'
      ? '/tools'
      : ['/bastard-hero', '/fall-of-kirara'].includes(route)
        ? '/doujin'
        : route;
  const mark = route === active ? 'page' : 'location';
  const current = header.replace(/<nav [\s\S]+/, (links) =>
    links.replace(`href="${active}"`, `href="${active}" aria-current="${mark}"`),
  );
  return html
    .replace(/<header data-site-nav[\s\S]*?<\/header>/, () => current)
    .replace(/<footer data-site-footer[\s\S]*?<\/footer>/, () => footer);
}
