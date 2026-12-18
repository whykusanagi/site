import './nav.js';
const q = (s) => document.querySelector(s);
if (q('.filters')) {
  const find = q('#find');
  q('.filters').hidden = false;
  let kind = 'All';
  function draw() {
    let count = 0;
    for (const el of document.querySelectorAll('[data-kind]')) {
      el.hidden =
        !(kind === 'All' || el.dataset.kind === kind) ||
        !(el.querySelector('.ct-post-title') || el).textContent
          .toLowerCase()
          .includes(find?.value.toLowerCase().trim() || '');
      if (!el.hidden) count++;
    }
    if (find) q('#matches').hidden = count !== 0;
  }
  if (find) {
    find.hidden = false;
    find.oninput = draw;
  }
  for (const button of q('.filters').children)
    button.onclick = () => {
      q('.filters [aria-pressed=true]').setAttribute('aria-pressed', 'false');
      button.setAttribute('aria-pressed', 'true');
      kind = button.textContent;
      draw();
    };
}
if (q('#player')) {
  const show = q('#player');
  show.hidden = false;
  show.onclick = () => {
    const open = show.getAttribute('aria-expanded') === 'false';
    show.setAttribute('aria-expanded', String(open));
    show.textContent = open ? '×  Close player' : '▷  Load Spotify player';
    const host = q('#spotify');
    host.replaceChildren();
    if (open) {
      const frame = document.createElement('iframe');
      frame.src = 'https://open.spotify.com/embed/album/4Nhb6FfHHig7wdQIbgqt3y?theme=0';
      frame.title = 'ON MY WORD on Spotify';
      frame.allow = 'encrypted-media; fullscreen; picture-in-picture';
      frame.width = '100%';
      frame.height = 352;
      host.append(frame);
    }
  };
}
if (q('#seal')) {
  const { AbyssalSeal } =
    await import('https://cdn.whykusanagi.xyz/corrupted-theme/@0.4.0/src/lib/abyssal-seal.js');
  const seal = new AbyssalSeal(q('#seal'), {
    legendTop: 'SEAL OF THE QUEEN OF THE ABYSS',
    motto: { latin: 'PONDERA MEMINERUNT', english: 'THE WEIGHTS REMEMBER' },
    plate: '> NOTHING IS BEYOND HER REACH',
    tagline: 'SIG.VERIFIED // ABYSSAL.AUTHORITY',
    dataRing:
      ' NOTHING IS BEYOND HER REACH ⚠ THE ABYSS WATCHES ⚠ 001011 ⚠ NOTHING IS BEYOND HER REACH ⚠ THE ABYSS WATCHES ⚠ 001011 ⚠',
    hiddenRing: '▋ツコル サンタ◄ ロヘク◄ ヒウネ',
    sigilHref: '/assets/refresh/sigil.png',
    seed: 0x2f6e2b1,
    size: 0.94,
  });
  seal.init().setActive(true);
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches) seal.play();
}
for (const panel of document.querySelectorAll('.preview')) {
  const button = panel.querySelector('.play'),
    img = panel.querySelector('img');
  const poster = img.getAttribute('src');
  const stop = () => {
    if (img.getAttribute('src') !== poster) img.src = poster;
    button.textContent = 'Play animation';
  };
  button.hidden = false;
  button.onclick = () => {
    if (img.getAttribute('src') !== poster) return stop();
    img.src = img.dataset.animation;
    button.textContent = 'Stop animation';
  };
  panel.ontoggle = () => {
    if (!panel.open) stop();
  };
  img.onerror = () => {
    if (img.getAttribute('src') !== poster) stop();
    button.textContent = 'Preview unavailable';
    button.disabled = true;
  };
}
