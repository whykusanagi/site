const q = (s) => document.querySelector(s);
const menu = q('#menu'),
  nav = q('#nav');
menu.hidden = false;
function openMenu(open) {
  menu.setAttribute('aria-expanded', String(open));
  nav.classList.toggle('open', open);
}
menu.onclick = () => openMenu(!nav.classList.contains('open'));
document.addEventListener('click', (e) => {
  if (!e.target.closest('.top .bar')) openMenu(false);
});
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  if (nav.classList.contains('open')) {
    openMenu(false);
    menu.focus();
  }
});
