import { setupGraphics } from './graphic-ui.js';
import { setupLibrary, updateLibrary } from './library-ui.js';
import { library, isLocal, defaultFraming, builtins } from './heroes.js';
import { theme, inkFor } from './branding.js';
import { presetId } from './palette.js';
import { times } from './times.js';
import { check, day, dateAt } from './contract.js';
import { draw, active, batch } from './render.js';
import { resolveWeek, renderWeek } from './api.js';
const $ = (s) => document.querySelector(s),
  el = (t, text, cls) =>
    Object.assign(document.createElement(t), { textContent: text ?? '', className: cls || '' });
const paths = {
  out: 'M12 2v13m-6-6 6 6 6-6M3 16v5h18v-5',
  in: 'M12 16V3m-6 6 6-6 6 6M3 16v5h18v-5',
  fit: 'M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6',
  grid: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  edit: 'M4 16 16 4l4 4L8 20H4zM14 6l4 4',
};
function icon(key) {
  let s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 24 24');
  s.setAttribute('aria-hidden', 'true');
  s.innerHTML =
    '<path d="' +
    paths[key] +
    '" stroke="currentColor" stroke-width="1.9" fill="none" stroke-linejoin="round" stroke-linecap="round"/>';
  return s;
}
for (const i of document.querySelectorAll('i[data-icon]')) i.replaceWith(icon(i.dataset.icon));
let w = await fetch('week.json').then((r) => r.json()),
  selected = active(w)[0],
  cache = new Map(),
  version = 0;
const say = (s) => ($('#notice').textContent = s);
function save(name, b) {
  let a = el('a');
  a.href = URL.createObjectURL(b);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
// Keep compressed previews instead of retaining a full 8 MiB canvas per event.
async function previewFrame(e) {
  const canvas = await draw(e);
  const image = new Image();
  image.fitIssue = canvas.fitIssue;
  image.src = canvas.toDataURL('image/jpeg', 0.92);
  canvas.width = 0;
  await image.decode();
  return image;
}
function tile(e) {
  let c = el('canvas');
  c.width = 640;
  c.height = 360;
  let ctx = c.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(cache.get(e.id), 0, 0, 640, 360);
  return c;
}
const slot = (e) => day(e.date) + ' ' + e.date.slice(-2) + (e.time ? '  ·  ' + e.time + ' UTC' : '');
function open(e) {
  selected = e;
  if (location.hash !== '#editor') location.hash = 'editor';
  else edit();
}
function overview() {
  const fmt = (i, full) =>
    new Date(dateAt(w.weekOf, i) + 'T00:00Z').toLocaleDateString('en-US', {
      timeZone: 'UTC',
      month: 'short',
      day: 'numeric',
      year: full ? 'numeric' : undefined,
    });
  $('#range').textContent = fmt(0, false) + ' – ' + fmt(6, true);
  $('#zone').textContent = w.timeZone;
  $('#count').textContent = active(w).length + ' thumbnails';
  $('#days').replaceChildren();
  $('#gallery').replaceChildren();
  for (let i = 0; i < 7; i++) {
    let date = dateAt(w.weekOf, i),
      events = active(w).filter((e) => e.date === date),
      d = el(events.length ? 'button' : 'div', '', events.length ? 'day' : 'day rest'),
      label = el('b', day(date) + ' ');
    label.append(el('span', date.slice(-2)));
    let caption =
      events.length > 1
        ? events.length + ' streams'
        : events.length
          ? events[0].time
            ? events[0].time + ' UTC'
            : 'Time open'
          : w.events.some((e) => e.date === date)
            ? 'Rest'
            : '—';
    d.append(label, el('span', caption));
    d.setAttribute('aria-label', day(date) + ' ' + date + ' ' + caption);
    if (events.length) d.onclick = () => open(events[0]);
    $('#days').append(d);
  }
  for (let e of active(w)) {
    const b = el('button', '', 'card'),
      cap = el('span', '', 'caption'),
      details = el('span'),
      link = el('span', 'Edit', 'edit');
    b.style.setProperty('--ink', inkFor(e.preset).hex);
    link.prepend(icon('edit'));
    details.append(el('span', slot(e), 'slot'), el('strong', e.headline));
    cap.append(details, link);
    b.append(tile(e), cap);
    b.onclick = () => open(e);
    $('#gallery').append(b);
  }
}
function toggle(b, state) {
  b.setAttribute('aria-pressed', state);
}
for (const b of [$('#feedBtn'), $('#gridBtn')])
  b.onclick = () => {
    const feed = b.id === 'feedBtn';
    toggle($('#feedBtn'), feed);
    toggle($('#gridBtn'), !feed);
    $('#gallery').classList.toggle('feed', feed);
  };
$('#size').onclick = () => toggle($('#size'), $('#preview').classList.toggle('tiny'));
$('#back').onclick = () => (location.hash = 'week');
const names = ['headline', 'series', 'date', 'time', 'seed'];
function refresh() {
  updateLibrary(selected);
  const frame = cache.get(selected.id);
  const preview = new Image();
  preview.alt = selected.headline + ' · ' + slot(selected);
  preview.src = frame.src;
  $('#error').textContent = frame.fitIssue || '';
  $('#one').disabled = !!frame.fitIssue;
  $('#export').disabled = [...cache.values()].some((img) => !!img.fitIssue);
  $('#preview').dataset.side = selected.portraitSide;
  $('#preview').classList.toggle('unsafe', !!frame.fitIssue);
  $('#preview').replaceChildren(preview);
  $('#slot').textContent = slot(selected);
  $('#clocks').hidden = !selected.time;
  $('#clocks').replaceChildren(
    ...times(selected).map((t) => {
      const cell = el('div'),
        date = el('span', t.weekday + ' ' + t.date.slice(-2));
      cell.append(el('b', t.zone), el('strong', t.time), date);
      if (t.delta) date.className = 'shifted';
      cell.title = t.date + ' ' + t.time + ' ' + t.zone;
      return cell;
    }),
  );
  $('#selected').textContent = selected.headline;
  $('#strip').replaceChildren();
  for (let e of active(w)) {
    const b = el('button', day(e.date));
    b.prepend(tile(e));
    b.title = e.headline;
    b.onclick = () => open(e);
    toggle(b, e === selected);
    $('#strip').append(b);
  }
  for (let b of document.querySelectorAll('fieldset button[name]'))
    toggle(b, b.value === (b.name === 'preset' ? presetId(selected.preset) : selected[b.name]));
  const ink = inkFor(selected.preset);
  $('#accent').textContent = ink.name + ' · ' + ink.label + ' · ' + ink.hex.toUpperCase();
  $('#accent').style.color = ink.hex;
}
function edit() {
  $('#date').min = w.weekOf;
  $('#date').max = dateAt(w.weekOf, 6);
  ++version;
  for (const k of names) $('#' + k).value = selected[k] ?? '';
  $('#error').textContent = '';
  $('#one').disabled = $('#export').disabled = false;
  refresh();
}
async function change(key, val) {
  const ticket = ++version,
    copy = { ...selected, [key]: val };
  if (key === 'portrait' && val !== selected.portrait) {
    if (isLocal(val)) copy.framing = defaultFraming(library.get(val).mode);
    else delete copy.framing;
  }
  for (const k of names) copy[k] = k === 'seed' ? $('#seed').valueAsNumber : $('#' + k).value;
  $('#one').disabled = $('#export').disabled = true;
  if (!copy.time) delete copy.time;
  let errors = check({ ...w, events: w.events.map((e) => (e === selected ? copy : e)) });
  if (errors.length) {
    $('#error').textContent = errors.join('\n');
    return;
  }
  try {
    let art = await previewFrame(copy);
    if (ticket !== version) return;
    if (!copy.time) delete selected.time;
    if (!copy.framing) delete selected.framing;
    Object.assign(selected, copy);
    cache.set(selected.id, art);
    $('#mode').textContent = 'Local draft';
    $('#error').textContent = '';
    $('#one').disabled = $('#export').disabled = false;
    refresh();
  } catch (e) {
    if (ticket === version) $('#error').textContent = e.message;
  }
}
for (let k of names) $('#' + k).oninput = (ev) => change(k, ev.target.value);
for (let [key, entries] of Object.entries({
  portrait: builtins,
  portraitSide: { left: 'left', right: 'right' },
  preset: theme,
})) {
  for (let [value, src] of Object.entries(entries)) {
    let b = el('button', value[0].toUpperCase() + value.slice(1));
    b.name = key;
    b.value = value;
    if (key === 'portrait') {
      let im = el('img');
      im.alt = '';
      im.src = '/assets/celeste/' + src + '.webp';
      b.prepend(im);
    } else if (key === 'preset') {
      b.style.setProperty('--ink', src.hex);
      b.title = src.name + ' · ' + src.label + ' · ' + src.hex.toUpperCase();
      b.setAttribute('aria-label', b.title);
      b.replaceChildren(el('i'), el('span', src.name));
    }
    b.onclick = () => change(key, value);
    $(key === 'portrait' ? '#people' : key === 'preset' ? '#presets' : '#sides').append(b);
  }
}
$('#one').onclick = async () => {
  try {
    let { files } = await batch({ ...w, events: [selected] });
    save(...files[0]);
  } catch (e) {
    say(e.message);
  }
};
$('#export').onclick = async () => {
  let button = $('#export');
  button.disabled = true;
  say('Rendering JPEGs and checking dimensions…');
  let snap = structuredClone(w);
  try {
    let { archive } = await renderWeek(snap);
    save(snap.weekOf + '-thumbnails.zip', archive);
    say('Week exported with contact sheet and receipt.');
  } catch (e) {
    say(e.message);
  } finally {
    button.disabled = !!$('#error').textContent;
  }
};
$('#save').onclick = () =>
  save('week.json', new Blob([JSON.stringify(w, null, 2)], { type: 'application/json' }));
$('#import').onclick = () => {
  $('#invalid').textContent = '';
  $('#json').value = JSON.stringify(w, null, 2);
  $('#file').value = '';
  $('dialog').showModal();
};
$('#file').onchange = async (ev) => {
  let f = ev.target.files[0];
  if (f) {
    if (f.size > 65536) {
      $('#invalid').textContent = 'File exceeds 64 KiB';
      $('#json').value = '';
    } else $('#json').value = await f.text();
  }
};
async function load(v) {
  const errors = check(v);
  if (errors.length) throw Error(errors.join('\n'));
  let frames = new Map();
  for (let e of active(v)) frames.set(e.id, await previewFrame(e));
  for (const [id, img] of frames) if (img.fitIssue) throw Error(id + ' · ' + img.fitIssue);
  cache = frames;
  w = v;
  selected = active(v)[0];
}
$('#apply').onclick = async () => {
  try {
    $('#apply').disabled = true;
    if (new Blob([$('#json').value]).size > 65536) throw Error('File exceeds 64 KiB');
    await load(await resolveWeek(JSON.parse($('#json').value)));
    $('#mode').textContent = 'Imported week';
    $('dialog').close();
    location.hash = 'week';
    route();
    $('#weekTab').focus({ preventScroll: true });
  } catch (e) {
    $('#invalid').textContent = e.message;
  } finally {
    $('#apply').disabled = false;
  }
};
const showGraphics = setupGraphics(save);
function route() {
  if (!cache.size) return;
  ++version;
  say('');
  $('#error').textContent = '';
  $('#export').disabled = [...cache.values()].some((img) => !!img.fitIssue);
  let key = ['week', 'editor', 'graphics', 'agent'].includes(location.hash.slice(1))
    ? location.hash.slice(1)
    : 'week';
  for (const id of ['week', 'editor', 'graphics', 'agent']) {
    $('#' + id).hidden = id !== key;
    if (id === key) $('#' + id + 'Tab').setAttribute('aria-current', 'page');
    else $('#' + id + 'Tab').removeAttribute('aria-current');
  }
  $('.studio-bar > .actions').hidden = key === 'graphics';
  if (key === 'graphics') showGraphics();
  else if (key === 'editor') edit();
  else if (key === 'agent') $('#manifest').textContent = JSON.stringify(w, null, 2);
  else overview();
  window.scrollTo(0, 0);
}
setupLibrary(change, save);
window.onhashchange = route;
try {
  await load(w);
  route();
} catch (e) {
  say(e.message);
  $('#export').disabled = true;
} finally {
  $('#import').disabled = false;
}
