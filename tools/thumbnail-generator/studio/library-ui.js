import { library, importArt, defaultFraming, isLocal } from './heroes.js';
const $ = (s) => document.querySelector(s);
const box = $('#library'),
  grid = $('#art-grid');
const fields = ['mode', 'zoom', 'x', 'y'];
let current, commit;
const label = (row) => [row.outfit, row.pose, row.expression].filter(Boolean).join(' · ');
function show() {
  const search = $('#find').value.toLowerCase().trim().split(/\s+/);
  const group = $('#group-filter').value;
  let count = 0;
  grid.replaceChildren();
  for (const row of library.values()) {
    if (group && row.group !== group) continue;
    if (!search.every((q) => (row.group + ' ' + label(row)).toLowerCase().includes(q))) continue;
    const b = document.createElement('button'),
      im = new Image(),
      title = document.createElement('strong'),
      sub = document.createElement('small');
    b.setAttribute('aria-pressed', current?.portrait === row.id);
    im.src = row.preview;
    im.alt = '';
    im.loading = 'lazy';
    title.textContent = row.outfit;
    sub.textContent = [row.group, row.pose, row.expression].filter(Boolean).join(' · ');
    b.append(im, title, sub);
    b.onclick = () => {
      box.close();
      commit('portrait', row.id);
    };
    grid.append(b);
    count++;
  }
  if (!count) {
    const p = document.createElement('p');
    p.textContent = library.size
      ? 'No matching artwork.'
      : 'Choose a collection and add a render or illustration.';
    grid.append(p);
  }
  $('#art-count').textContent = count + ' of ' + library.size + ' images';
  $('#index').disabled = !library.size;
}
export function updateLibrary(selected) {
  current = selected;
  const custom = isLocal(current.portrait);
  $('#crop').hidden = !custom;
  $('#browse').textContent = custom
    ? 'Change artwork · ' + library.size
    : '＋  Hero library' + (library.size ? ' · ' + library.size : '');
  if (!custom) return;
  $('#art-name').textContent = label(library.get(current.portrait));
  for (let k of fields) {
    $('#art-' + k).value = current.framing[k];
    if (k !== 'mode') $('#val-' + k).textContent = current.framing[k] + '%';
  }
}
export function setupLibrary(change, save) {
  commit = change;
  $('#browse').onclick = () => {
    show();
    box.showModal();
  };
  $('#find').oninput = show;
  $('#group-filter').onchange = show;
  $('#pick').onclick = () => $('#pictures').click();
  $('#pictures').onchange = async (ev) => {
    const files = [...ev.target.files],
      group = $('#group').value;
    ev.target.value = '';
    if (!files.length) return;
    let problems = [],
      before = library.size,
      done = 0;
    $('#pick').disabled = true;
    for (let file of files) {
      $('#load-status').textContent = 'Reading ' + ++done + ' of ' + files.length + '…';
      try {
        await importArt(file, group);
      } catch (e) {
        problems.push(file.name + ' — ' + e.message);
      }
    }
    $('#load-status').textContent = [
      'Added ' + (library.size - before) + ' new images. Choose a card to use it.',
      ...problems.slice(0, 4),
    ].join('\n');
    $('#pick').disabled = false;
    $('#find').value = '';
    $('#group-filter').value = group;
    if (![...library.values()].some((r) => r.group === group)) $('#group-filter').value = '';
    show();
  };
  $('#index').onclick = () => {
    const items = [...library.values()].map(({ id, group, outfit, pose, expression, mode }) => ({
      portrait: id,
      collection: group,
      outfit,
      pose,
      expression,
      framing: defaultFraming(mode),
    }));
    save(
      'hero-catalog.json',
      new Blob([JSON.stringify({ version: 'hero-catalog/1', items }, null, 2)], {
        type: 'application/json',
      }),
    );
  };
  $('#reset-crop').onclick = () => commit('framing', defaultFraming(library.get(current.portrait).mode));
  for (let key of fields)
    $('#art-' + key).oninput = () => {
      const f = Object.fromEntries(
        fields.map((k) => [k, k === 'mode' ? $('#art-mode').value : $('#art-' + k).valueAsNumber]),
      );
      commit('framing', f);
    };
}
