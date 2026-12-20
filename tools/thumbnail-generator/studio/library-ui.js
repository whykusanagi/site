import { filterArtwork, filters } from './art-filters.js';
import { hostedImage, hostedRows, storedIds } from './hosted.js';
import { library, importArt, heroCatalog, selectVibe, defaultFraming, isLocal } from './heroes.js';
import { indexVibes, vibeFile } from './naming.js';
const $ = (s) => document.querySelector(s);
const box = $('#library'),
  grid = $('#art-grid'),
  status = $('#load-status');
const fields = ['mode', 'zoom', 'x', 'y'];
const indexed = new Map();
const pageSize = 24;
const favorites = new Set(storedIds('favorites'));
let recent = storedIds('recent'),
  locked = false;
function store(key, ids) {
  try {
    localStorage.setItem('studio.' + key, JSON.stringify([...ids]));
  } catch {
    /* Session only. */
  }
}
const hosted = new Map();
let current,
  commit,
  page = 0,
  generation = 0,
  loading = false;
const name = (row) =>
  [row.title || row.outfitLabel || row.outfit, row.variant !== 'base' && row.variant]
    .filter(Boolean)
    .join(' · ');
const detail = (row) =>
  [
    row.group,
    row.rating || 'unreviewed',
    row.vibe,
    row.expressionLabel || row.expression,
    row.crop,
    row.poseLabel || row.pose,
  ]
    .filter(Boolean)
    .join(' · ');
const label = (row) => name(row) + ' · ' + detail(row);
const all = () =>
  [...library.values()]
    .filter((item) => !indexed.has(item.key) && !hosted.has(item.key))
    .concat([...indexed.values()], [...hosted.values()]);

function refreshFilters(rows, visible) {
  const fields = filters.map((key) => [key, $('#' + key + '-filter')]);
  const selection = Object.fromEntries(fields.map(([key, field]) => [key, field.value]));
  const { active, options, hits } = filterArtwork(rows, $('#group-filter').value, selection, visible);
  for (const [key, field] of fields) {
    field.options.length = 1;
    for (const [id, title] of options[key]) field.add(new Option(title, id));
    field.value = active[key] || '';
    field.disabled = !options[key].length;
  }
  const seen = new Set();
  return hits.filter((row) => {
    if (!row.hosted) return true;
    if (seen.has(row.id)) return false;
    seen.add(row.id);
    return true;
  });
}

// Only open visible stills. Bound concurrent reads on network shares.
let observer;
function preview(list, token) {
  const pending = new Map(list.map(([row, im]) => [im, row]));
  const queue = new Set();
  let active = 0;
  observer = new IntersectionObserver(
    (entries) => {
      if (token !== generation) return;
      for (const entry of entries) {
        if (entry.isIntersecting) queue.add(entry.target);
        else queue.delete(entry.target);
      }
      pump();
    },
    { root: grid },
  );
  for (const im of pending.keys()) observer.observe(im);
  function pump() {
    while (token === generation && active < 4 && queue.size) {
      const im = queue.values().next().value;
      queue.delete(im);
      observer.unobserve(im);
      const row = pending.get(im);
      pending.delete(im);
      if (!row) continue;
      active++;
      draw(row, im).finally(() => {
        active--;
        pump();
      });
    }
  }
  async function draw(row, im) {
    try {
      const file = row.hosted ? await hostedImage(row.id, true) : await vibeFile(row);
      if (token !== generation) return;
      const img = await createImageBitmap(file, { resizeHeight: 240, resizeQuality: 'high' });
      try {
        if (token !== generation) return;
        const canvas = document.createElement('canvas');
        canvas.width = Math.min(img.width, 480);
        canvas.height = img.height;
        canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
        im.src = canvas.toDataURL('image/webp', 0.88);
      } finally {
        img.close();
      }
    } catch (e) {
      im.alt = 'Unavailable · retry after refresh';
      im.title = e.message;
    }
  }
}

function show(next = 0) {
  observer?.disconnect();
  const token = ++generation;
  const search = $('#find').value.toLowerCase().trim().split(/\s+/);
  const rows = all();
  const view = $('#art-view').value;
  const hits = refreshFilters(rows, (row) => {
    if (view === 'star' && !favorites.has(row.id)) return false;
    if (view === 'recent' && !recent.includes(row.id)) return false;
    if (!search[0]) return true;
    const words = [
      label(row),
      row.outfit,
      row.outfitAliases,
      row.expression,
      row.variant,
      row.modelLabel,
      row.pose,
      row.words,
    ]
      .join(' ')
      .toLowerCase();
    return search.every((q) => words.includes(q));
  });
  if (view === 'recent') hits.sort((a, b) => recent.indexOf(a.id) - recent.indexOf(b.id));
  const outfit = $('#outfit-filter');
  if (!outfit.value) locked = false;
  if (locked) outfit.disabled = true;
  $('#lock-outfit').disabled = !outfit.value;
  $('#lock-outfit').textContent = locked ? 'Unlock outfit' : 'Lock outfit';
  $('#lock-outfit').setAttribute('aria-pressed', String(locked));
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
    b.onclick = () => choose(row, b);
    const card = document.createElement('div');
    card.className = 'art-card';
    card.append(b);
    if (row.hosted) {
      const star = document.createElement('button');
      star.className = 'art-star';
      star.setAttribute('aria-label', 'Favorite ' + label(row));
      const paint = () => {
        star.textContent = favorites.has(row.id) ? '★' : '☆';
        star.setAttribute('aria-pressed', String(favorites.has(row.id)));
      };
      paint();
      star.onclick = () => {
        if (!favorites.delete(row.id)) favorites.add(row.id);
        store('favorites', favorites);
        if (view === 'star') show(page);
        else paint();
      };
      card.append(star);
    }
    grid.append(card);
  }
  async function choose(row, b) {
    b.disabled = true;
    try {
      const entry = row.key ? await selectVibe(row) : row;
      if (token !== generation) return;
      row.id = entry.id;
      recent = [row.id, ...recent.filter((id) => id !== row.id)].slice(0, 50);
      store('recent', recent);
      box.close();
      commit('portrait', entry.id);
    } catch (e) {
      status.textContent = e.message;
    } finally {
      b.disabled = false;
    }
  }
  const shuffle = $('#shuffle-art');
  shuffle.disabled = !hits.length;
  shuffle.onclick = () => {
    const fresh = hits.filter((row) => !recent.includes(row.id));
    const pool = fresh.length ? fresh : hits;
    return choose(pool[Math.floor(Math.random() * pool.length)], shuffle);
  };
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
  const total =
    hosted.size +
    indexed.size +
    [...library.values()].filter((e) => !indexed.has(e.key) && !hosted.has(e.key)).length;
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
  const reload = $('#reload-art'),
    summary = $('#catalog-status');
  async function connect() {
    reload.disabled = true;
    summary.textContent = 'Loading private catalog…';
    try {
      const rows = await hostedRows(true);
      hosted.clear();
      for (const row of rows) hosted.set(row.key, row);
      summary.textContent = rows.length.toLocaleString() + ' hosted · private drafts';
      if (box.open) {
        show();
      }
    } catch {
      summary.textContent = 'Catalog unavailable. Refresh or add local artwork.';
    } finally {
      reload.disabled = false;
    }
  }
  reload.onclick = connect;
  $('#art-view').onchange = () => show();
  $('#lock-outfit').onclick = () => {
    locked = !locked;
    show(page);
  };
  $('#browse').onclick = () => {
    show();
    box.showModal();
    if (!hosted.size && !reload.disabled) connect();
  };
  box.onclose = () => {
    observer?.disconnect();
    generation++;
  };
  $('#find').oninput = () => show();
  for (const key of ['group', ...filters]) $('#' + key + '-filter').onchange = () => show();
  $('#previous-art').onclick = () => show(page - 1);
  $('#next-art').onclick = () => show(page + 1);
  $('#pick').onclick = () => $('#pictures').click();
  const open = $('#pick-folder'),
    refresh = $('#refresh-folder');
  let lastFolder;
  if (!window.showDirectoryPicker) {
    open.hidden = true;
    $('#folder-help').textContent =
      'Use desktop Chrome or Edge for read-only Unity folders. You can add individual images here.';
  }
  function busy(value) {
    loading = $('#pick').disabled = open.disabled = refresh.disabled = value;
    $('#index').disabled = value || !library.size;
  }
  function clearFilters() {
    locked = false;
    $('#art-view').value = $('#find').value = $('#group-filter').value = '';
    for (const key of filters) $('#' + key + '-filter').value = '';
  }
  async function loadDirectory(root) {
    busy(true);
    status.textContent = 'Reading the Unity index…';
    try {
      const { rows, errors, models, registered } = await indexVibes(root);
      for (const [k, r] of indexed) if (models.has(r.model)) indexed.delete(k);
      for (const row of rows) indexed.set(row.key, row);
      if (root !== lastFolder) clearFilters();
      lastFolder = root;
      refresh.hidden = false;
      refresh.title = 'Reread ' + root.name;
      status.textContent = [
        root.name +
          ' · ' +
          rows.length.toLocaleString() +
          ' indexed · ' +
          (registered ? 'Shared names' : 'Unity names') +
          (errors.length ? ' · ' + errors.length + ' skipped' : ''),
        ...new Set(errors.map((e) => e.message)),
      ]
        .slice(0, 4)
        .join('\n');
      if (box.open) show();
    } catch (e) {
      status.textContent = e.message;
    } finally {
      busy(false);
    }
  }
  open.onclick = async () => {
    try {
      const root = await window.showDirectoryPicker({ id: 'unity-exports', mode: 'read' });
      await loadDirectory(root);
    } catch (e) {
      if (e.name !== 'AbortError') status.textContent = e.message;
    }
  };
  refresh.onclick = () => loadDirectory(lastFolder);
  $('#pictures').onchange = async (ev) => {
    const files = [...ev.target.files],
      group = $('#group').value;
    ev.target.value = '';
    if (!files.length) return;
    busy(true);
    try {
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
      clearFilters();
    } finally {
      busy(false);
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
