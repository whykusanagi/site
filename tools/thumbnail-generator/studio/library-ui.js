import { library, importArt, heroCatalog, selectVibe, defaultFraming, isLocal } from './heroes.js';
import { indexVibes } from './naming.js';
const $ = (s) => document.querySelector(s);
const box = $('#library'),
  grid = $('#art-grid'),
  status = $('#load-status');
const fields = ['mode', 'zoom', 'x', 'y'];
const filters = ['outfit', 'expression', 'vibe', 'crop'];
const indexed = new Map();
const pageSize = 24;
let current,
  commit,
  page = 0,
  generation = 0,
  loading = false;
const name = (row) =>
  [row.outfitLabel || row.outfit, row.variant !== 'base' && row.variant].filter(Boolean).join(' · ');
const detail = (row) =>
  [row.group, row.vibe, row.expression, row.crop, row.poseLabel || row.pose].filter(Boolean).join(' · ');
const label = (row) => name(row) + ' · ' + detail(row);
const all = () =>
  [...library.values()].filter((item) => !indexed.has(item.key)).concat([...indexed.values()]);

function refreshFilters() {
  const rows = all();
  for (const key of filters) {
    const field = $('#' + key + '-filter'),
      selected = field.value;
    const values = new Map();
    for (const row of rows) {
      if (row[key]) values.set(row[key], key === 'outfit' ? row.outfitLabel || row.outfit : row[key]);
    }
    field.options.length = 1;
    for (const [id, title] of [...values].sort((a, b) => a[1].localeCompare(b[1])))
      field.add(new Option(title, id));
    field.value = values.has(selected) ? selected : '';
  }
}

// Only decode one page at a time. Abandon obsolete work as the user types.
async function preview(list, token) {
  for (const [row, im] of list) {
    if (token !== generation) return;
    try {
      const img = await createImageBitmap(row.file, { resizeHeight: 240, resizeQuality: 'high' });
      try {
        const canvas = document.createElement('canvas');
        canvas.width = Math.min(img.width, 480);
        canvas.height = img.height;
        canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
        im.src = canvas.toDataURL('image/webp', 0.88);
      } finally {
        img.close();
      }
    } catch {
      im.alt = 'Preview unavailable';
    }
  }
}

function show(next = 0) {
  const token = ++generation;
  const search = $('#find').value.toLowerCase().trim().split(/\s+/);
  const rows = all(),
    terms = ['group', ...filters].map((k) => [k, $('#' + k + '-filter').value]).filter(([, v]) => v);
  const hits = rows.filter((row) => {
    if (terms.some(([key, value]) => row[key] !== value)) return false;
    const words = [label(row), row.outfit, row.variant, row.modelLabel, row.pose, row.words]
      .join(' ')
      .toLowerCase();
    return search.every((q) => words.includes(q));
  });
  page = Math.max(0, Math.min(Math.ceil(hits.length / pageSize) - 1, next));
  const start = page * pageSize,
    end = Math.min(hits.length, start + pageSize);
  grid.replaceChildren();
  grid.scrollTop = 0;
  const pending = [];
  for (const row of hits.slice(start, end)) {
    const b = document.createElement('button'),
      im = new Image(),
      title = document.createElement('strong'),
      sub = document.createElement('small');
    b.setAttribute('aria-pressed', String(!!row.id && current?.portrait === row.id));
    im.alt = '';
    if (row.preview) im.src = row.preview;
    else pending.push([row, im]);
    title.textContent = name(row);
    sub.textContent = detail(row);
    b.append(im, title, sub);
    b.onclick = async () => {
      b.disabled = true;
      try {
        const entry = row.key ? await selectVibe(row) : row;
        if (token !== generation) return;
        row.id = entry.id;
        box.close();
        commit('portrait', entry.id);
      } catch (e) {
        status.textContent = e.message;
      } finally {
        b.disabled = false;
      }
    };
    grid.append(b);
  }
  if (!hits.length) {
    const p = document.createElement('p');
    p.textContent = rows.length ? 'No matching artwork.' : 'Choose a folder or add individual artwork.';
    grid.append(p);
  }
  $('#art-count').textContent = (hits.length ? start + 1 + '–' + end : '0') + ' of ' + hits.length;
  $('#previous-art').disabled = !page;
  $('#next-art').disabled = end === hits.length;
  $('#index').disabled = loading || !library.size;
  preview(pending, token);
}
export function updateLibrary(selected) {
  current = selected;
  const custom = isLocal(current.portrait);
  const total = library.size + indexed.size - [...library.values()].filter((e) => indexed.has(e.key)).length;
  $('#crop').hidden = !custom;
  $('#browse').textContent = custom
    ? 'Change artwork · ' + total
    : '＋  Hero library' + (total ? ' · ' + total : '');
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
    refreshFilters();
    show();
    box.showModal();
  };
  box.onclose = () => {
    generation++;
  };
  $('#find').oninput = () => show();
  for (const key of ['group', ...filters]) $('#' + key + '-filter').onchange = () => show();
  $('#previous-art').onclick = () => show(page - 1);
  $('#next-art').onclick = () => show(page + 1);
  $('#pick').onclick = () => $('#pictures').click();
  $('#pick-folder').onclick = () => $('#folder').click();
  $('#pick-folder').hidden = !('webkitdirectory' in $('#folder'));
  $('#pictures').onchange = $('#folder').onchange = async (ev) => {
    const files = [...ev.target.files],
      group = $('#group').value,
      folder = ev.target.id === 'folder';
    ev.target.value = '';
    if (!files.length) return;
    loading = $('#pick').disabled = $('#pick-folder').disabled = $('#index').disabled = true;
    try {
      if (folder) {
        status.textContent = 'Reading the render index…';
        const { rows, errors, models, registered } = await indexVibes(files);
        for (const [k, r] of indexed) if (models.has(r.model)) indexed.delete(k);
        for (const row of rows) indexed.set(row.key, row);
        status.textContent = [
          (registered ? 'Registry loaded. ' : 'Source names only. ') +
            rows.length +
            ' indexed · ' +
            errors.length +
            ' skipped',
          ...new Set(errors.map((e) => e.message)),
        ]
          .slice(0, 4)
          .join('\n');
      } else {
        const before = library.size,
          errors = [];
        for (const [i, file] of files.entries()) {
          status.textContent = 'Reading ' + (i + 1) + ' of ' + files.length + '…';
          try {
            await importArt(file, group);
          } catch (e) {
            errors.push(file.name + ' — ' + e.message);
          }
        }
        status.textContent = [
          library.size - before + ' added · ' + errors.length + ' skipped',
          ...errors.slice(0, 4),
        ].join('\n');
      }
      $('#find').value = $('#group-filter').value = '';
      for (const key of filters) $('#' + key + '-filter').value = '';
      refreshFilters();
    } catch (e) {
      status.textContent = e.message;
    } finally {
      loading = $('#pick').disabled = $('#pick-folder').disabled = false;
      if (box.open) show();
    }
  };
  $('#index').onclick = () =>
    save(
      'hero-catalog.json',
      new Blob([JSON.stringify(heroCatalog(), null, 2)], { type: 'application/json' }),
    );
  $('#reset-crop').onclick = () => commit('framing', defaultFraming(library.get(current.portrait).mode));
  for (let key of fields)
    $('#art-' + key).oninput = () => {
      const f = Object.fromEntries(
        fields.map((k) => [k, k === 'mode' ? $('#art-mode').value : $('#art-' + k).valueAsNumber]),
      );
      commit('framing', f);
    };
}
