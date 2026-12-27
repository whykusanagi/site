import { comparisonExample } from '../graphic-contract.js';
import sampleNight from './night.json' with { type: 'json' };
import sampleReport from './report.json' with { type: 'json' };
import { reportEditor } from './report-editor.js';
import { expressionLabel } from '../labels.js';
import { verifySession } from '../session.js';
import { totals } from './render.js';
import { postCatalog, imageURL, compose, renderPost } from './api.js';
import { models, thanksFigures, defaults, openDraft, resolvePost, sections, describe } from './contract.js';
const $ = (s) => document.getElementById(s),
  value = (k) => $(k).value,
  set = (k, v) => ($(k).value = v);
let catalog;
try {
  catalog = await postCatalog();
} catch (e) {
  $('check').textContent = e.message;
  throw e;
}
const packages = catalog.models;
if (packages[models.kuroki]?.figures.length) $('model').add(new Option('Kuroki', models.kuroki));
const canvas = document.querySelector('canvas'),
  out = canvas.getContext('2d');
const editor = reportEditor(refresh);
let reportCopy =
  location.hash === '#comparison'
    ? comparisonExample
    : location.hash === '#night'
      ? sampleNight
      : sampleReport;
editor.load(reportCopy.report);
let lastLayout,
  thanksCopy,
  pack,
  figures,
  refs,
  palette = 'purple',
  recipe,
  groups,
  current,
  version = 0,
  altCustom = false;
function options(k, list, id) {
  $(k).replaceChildren(...list.map(([v, t]) => new Option(t, v)));
  if (list.some(([v]) => v === id)) set(k, id);
}
const getFig = (id) => pack.figures.find((f) => f.id === id);
const outfitName = (name) => pack.wardrobe?.[name]?.outfitLabel || name;
const label = (f) =>
  (f.pose_name || f.pose) + ' · ' + expressionLabel(f.face) + (f.review !== 'usable' ? ' *' : '');
function reset() {
  set('x', 0);
  set('y', 0);
  set('zoom', 100);
}
function poses(id, back) {
  figures = pack.figures
    .filter((f) => f.outfits.includes(value('outfit')))
    .sort((a, b) => Number(b.review === 'usable') - Number(a.review === 'usable'));
  options(
    'figure',
    figures.map((f) => [f.id, label(f)]),
    id,
  );
  rail(back);
}
function rail(back) {
  const id = value('figure');
  $('rail').replaceChildren();
  const subset = figures.slice(
    Math.max(0, figures.findIndex((f) => f.id === id) - 3),
    Math.max(8, figures.findIndex((f) => f.id === id) + 5),
  );
  for (const f of subset) {
    const b = document.createElement('button'),
      im = new Image();
    im.loading = 'lazy';
    im.src = imageURL(f.key, true);
    im.alt = label(f);
    b.title = label(f);
    b.setAttribute('aria-pressed', f.id === id);
    b.append(im);
    b.onclick = () => {
      set('figure', f.id);
      rail(value('back'));
      reset();
      refresh();
    };
    $('rail').append(b);
  }
  $('rail').scrollLeft = Math.max(0, subset.findIndex((f) => f.id === id) * 69 - 64);
  options(
    'back',
    [...figures, ...pack.figures.filter((f) => !figures.includes(f))]
      .filter((f) => f.id !== id)
      .map((f) => [f.id, outfitName(f.outfit) + ' · ' + label(f)]),
    back,
  );
}
function colors() {
  $('colorName').textContent = palette;
  document.documentElement.style.setProperty('--accent', 'rgb(' + pack.palettes[palette].light + ')');
  $('colors').replaceChildren();
  for (const [name, p] of Object.entries(pack.palettes)) {
    const b = document.createElement('button');
    b.title = name;
    b.setAttribute('aria-label', name);
    b.style.background =
      'linear-gradient(125deg,rgb(' + p.light + '),rgb(' + p.lead + '),rgb(' + p.dark + '))';
    b.setAttribute('aria-pressed', palette === name);
    b.onclick = () => {
      palette = name;
      colors();
      refresh();
    };
    $('colors').append(b);
  }
}
function credits() {
  const root = $('panels');
  root.replaceChildren();
  groups.forEach((group, i) => {
    const head = document.createElement('div');
    head.className = 'section-head';
    const title = document.createElement('span'),
      button = document.createElement('button');
    function count() {
      title.textContent = ['Raids', 'Gifted subs', 'Bits'][i].toUpperCase() + '  /  ' + totals(groups)[i];
    }
    count();
    button.textContent = '+ Add';
    button.onclick = () => {
      group.push({ name: '', value: i ? '1' : 'raided in ♥' });
      credits();
      $('panels').querySelectorAll('.row input')[2 * (groups.slice(0, i + 1).flat().length - 1)]?.focus();
      refresh();
    };
    head.append(title, button);
    root.append(head);
    group.forEach((row, j) => {
      const box = document.createElement('div');
      box.className = 'row ' + (!i ? 'raids' : '');
      const avatar = document.createElement('button'),
        remove = document.createElement('button');
      avatar.className = 'avatar';
      avatar.title = 'Choose avatar';
      avatar.textContent = row.photo ? '' : row.name.slice(0, 1).toUpperCase() || '+';
      if (row.photo) avatar.style.backgroundImage = 'url("' + row.photo + '")';
      avatar.onclick = () => {
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = 'image/webp,image/png,image/jpeg';
        input.onchange = async () => {
          const file = input.files[0];
          if (!file || file.size > 10000000) return;
          try {
            const im = await createImageBitmap(file),
              c = document.createElement('canvas');
            c.width = c.height = 112;
            const edge = Math.min(im.width, im.height);
            c.getContext('2d').drawImage(
              im,
              (im.width - edge) / 2,
              (im.height - edge) / 2,
              edge,
              edge,
              0,
              0,
              112,
              112,
            );
            im.close();
            row.photo = c.toDataURL('image/webp', 0.9);
            credits();
            refresh();
          } catch {
            $('notice').textContent = 'Choose a valid avatar.';
          }
        };
        input.click();
      };
      box.append(avatar);
      for (const k of ['name', 'value']) {
        const input = document.createElement('input');
        input.value = row[k];
        input.maxLength = 45;
        input.placeholder = k === 'name' ? 'Name' : i ? 'Amount' : 'Note';
        input.setAttribute('aria-label', title.textContent + ' ' + (j + 1) + ' ' + k);
        if (k === 'value' && i) {
          input.type = 'number';
          input.min = 1;
          input.max = 9999999;
        }
        input.oninput = () => {
          row[k] = input.value;
          if (k === 'name' && !row.photo) avatar.textContent = row[k].slice(0, 1).toUpperCase();
          count();
          refresh();
        };
        box.append(input);
      }
      remove.textContent = '×';
      remove.title = 'Remove supporter';
      remove.onclick = () => {
        group.splice(j, 1);
        credits();
        refresh();
      };
      box.append(remove);
      root.append(box);
    });
  });
}
function updateArtwork() {
  const report = value('layout') === 'report';
  const fixed = report && value('artwork') !== 'catalog';
  $('portraitControls').hidden = $('framing').hidden = $('meta').hidden = fixed;
  $('chartEditor').hidden = $('reportFields').hidden = $('reportArt').hidden = !report;
  $('footerLabel').textContent = report ? 'Source or caveat · handle added automatically' : 'Footer';
}
$('artwork').onchange = () => {
  reset();
  updateArtwork();
  refresh();
};
function change() {
  if (lastLayout === 'report') {
    reportCopy = {
      ...Object.fromEntries([...fields, 'alt', 'seed'].map((k) => [k, value(k)])),
      palette,
      altCustom,
    };
  }
  if (lastLayout === 'thanks')
    thanksCopy = {
      headline: value('headline'),
      subtitle: value('subtitle'),
      caption: value('caption'),
      seed: value('seed'),
      palette,
    };
  lastLayout = value('layout');
  pack = packages[value('model')];
  const t = value('layout'),
    thanks = t === 'thanks';
  refs = pack.posts.filter((s) => s.template === t);
  options(
    'recipe',
    [
      ['', 'Custom layout'],
      ...refs.map((s) => [
        s.id,
        outfitName(s.outfit) +
          ' · ' +
          s.id +
          (s.handwritten || !pack.palettes[s.palette] ? ' (reference)' : ''),
      ]),
    ],
    refs.find(
      (s) => !s.handwritten && pack.palettes[s.palette] && !s.nudity && !s.xrisk && s.review === 'usable',
    )?.id || refs.find((s) => !s.handwritten && pack.palettes[s.palette])?.id,
  );
  options(
    'outfit',
    [...new Set(pack.figures.flatMap((f) => f.outfits))]
      .map((o) => [o, outfitName(o)])
      .sort((a, b) => a[1].localeCompare(b[1])),
  );
  updateArtwork();
  $('recipeLabel').hidden = $('compare').hidden = thanks || t === 'report';
  $('backLabel').hidden = t !== 'thirst';
  $('credits').hidden = !thanks;
  $('standard').hidden = thanks;
  $('extraLabel').hidden = !['closeup', 'thirst'].includes(t);
  $('lines').parentElement.hidden = t === 'chopped' || t === 'report';
  loadRecipe();
}
function loadRecipe() {
  const t = value('layout'),
    thanks = t === 'thanks';
  recipe = refs.find((s) => s.id === value('recipe'));
  const copy = thanks ? thanksCopy : t === 'report' ? reportCopy : null;
  palette = copy?.palette || (pack.palettes[recipe?.palette] ? recipe.palette : 'purple');
  altCustom = !!copy?.altCustom;
  if (altCustom) set('alt', copy.alt);
  $('compare').hidden = !recipe;
  const id = thanks ? thanksFigures[value('model')] : recipe?.figures.find((f) => f.role === 'front')?.figure;
  const f = getFig(id) || pack.figures.find((f) => f.review === 'usable' && !f.xrisk) || pack.figures[0];
  set('outfit', f.outfit);
  poses(f.id, recipe?.figures.find((f) => f.role === 'back')?.figure);
  const fields = { ...defaults(recipe, t), seed: recipe?.recipe?.seed ?? 42, ...copy };
  for (const k of ['headline', 'subtitle', 'caption', 'lines', 'extra', 'footer', 'zoom', 'x', 'y', 'seed'])
    set(k, fields[k]);
  if (t === 'chopped') set('lines', '');
  if (!['closeup', 'thirst'].includes(t)) set('extra', '');
  $('ref').hidden = true;
  $('compare').textContent = 'View original';
  if (recipe) $('ref').removeAttribute('src');
  colors();
  refresh();
}
const fields = ['headline', 'subtitle', 'lines', 'extra', 'footer', 'caption'];
const numbers = ['zoom', 'x', 'y', 'seed'];
function settings() {
  const t = value('layout');
  const post = {
    version: 'studio-post/1',
    revision: catalog.revision,
    model: Object.keys(models).find((k) => models[k] === value('model')),
    layout: t,
    palette,
    figure: value('figure'),
    outfit: value('outfit'),
  };
  if (recipe) post.recipe = recipe.id;
  if (t === 'thirst') post.back = value('back');
  for (const k of fields) post[k] = value(k);
  for (const k of numbers) post[k] = $(k).valueAsNumber;
  if (t === 'report') {
    post.report = editor.read();
    if (post.report.artwork !== 'catalog') {
      if (post.report.artwork === 'queen') post.model = 'queen';
      for (const key of ['figure', 'outfit', 'x', 'y', 'zoom']) delete post[key];
    }
  }
  if (t === 'thanks')
    sections.forEach(
      (key, i) =>
        (post[key] = groups[i].map((row) => ({ ...row, value: i ? Number(row.value) : row.value }))),
    );
  if (altCustom) post.alt = value('alt');
  return post;
}
function updateActions() {
  const pending = !$('review').hidden;
  const ready = current && $('ref').hidden;
  $('approve').disabled = !pending || !ready;
  $('save').disabled = pending;
  $('bundle').disabled = $('export').disabled = pending || !ready;
}
$('approve').onclick = () => {
  $('review').hidden = true;
  updateActions();
  $('notice').textContent = 'Review complete. Save a new draft or export again.';
  $('save').focus();
};
async function refresh() {
  const token = ++version;
  current = null;
  updateActions();
  const f = getFig(value('figure'));
  $('notice').textContent = '';
  $('meta').textContent = f ? [f.id, f.face, f.uses + ' uses', 'v' + pack.version].join('  /  ') : '';
  $('check').textContent = 'Composing…';
  try {
    const result = await compose(settings(), true);
    if (token !== version) return;
    if (!altCustom) set('alt', result.post.alt);
    canvas.style.opacity = '';
    $('notice').textContent = result.flags.join(' · ');
    out.drawImage(result.canvas, 0, 0);
    canvas.setAttribute('aria-label', result.post.alt);
    if ($('debug').checked)
      for (const [x, y, r, b] of result.faces) {
        out.strokeStyle = result.issues.length ? '#ff4954' : '#53ffd0';
        out.lineWidth = 4;
        out.strokeRect(x, y, r - x, b - y);
      }
    $('check').classList.toggle('warn', !!result.issues.length);
    $('check').textContent =
      result.issues.join(' · ') ||
      (result.faces.length ? '✓  Face clear' : '✓  Charts fit') + '  ·  Ready for manual review';
    if (!result.issues.length) current = result.canvas;
    updateActions();
  } catch (e) {
    if (token !== version) return;
    $('check').textContent = e.message;
    $('check').classList.add('warn');
    if (!altCustom) set('alt', '');
    if (value('layout') === 'report') {
      canvas.style.opacity = '0.35';
      $('check').textContent += ' Preview paused.';
    } else if (!e.message.startsWith('Invalid post.')) out.clearRect(0, 0, 1080, 1350);
  }
}
function save(blob, filename) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 3000);
}
$('export').onclick = async () => {
  const canvas = current,
    name = 'celeste-' + value('layout') + '.png';
  try {
    await verifySession();
    canvas?.toBlob((b) => save(b, name));
  } catch (e) {
    $('notice').textContent = e.message;
  }
};
$('save').onclick = () => {
  try {
    const post = resolvePost(settings(), catalog, true);
    save(
      new Blob([JSON.stringify(post, null, 2)], { type: 'application/json' }),
      'celeste-' + post.layout + '.json',
    );
  } catch (e) {
    $('notice').textContent = e.message;
  }
};
$('bundle').onclick = async () => {
  try {
    const { archive, post } = await renderPost(settings());
    save(archive, 'celeste-' + post.layout + '.zip');
  } catch (e) {
    $('notice').textContent = e.message;
  }
};
$('open').onclick = () => $('file').click();
$('file').onchange = async () => {
  try {
    const file = $('file').files[0];
    if (!file || file.size > 3000000) throw Error('Choose JSON up to 3 MB');
    const { post, previous } = openDraft(JSON.parse(await file.text()), catalog);
    $('review').hidden = !previous;
    $('revision-note').textContent = previous
      ? 'Catalog changed from ' +
        previous.slice(0, 12) +
        ' to ' +
        catalog.revision.slice(0, 12) +
        '. Check the figures, crop and text before saving a new copy. Your original file is unchanged.'
      : '';
    set('model', models[post.model]);
    set('layout', post.layout);
    change();
    set('recipe', post.recipe || '');
    loadRecipe();
    if (post.report) {
      editor.load(post.report);
      updateArtwork();
    }
    if (post.figure) {
      set('outfit', post.outfit);
      poses(post.figure, post.back);
    }
    for (const k of [...fields, ...numbers, 'alt']) set(k, post[k]);
    altCustom = post.alt !== describe(post, pack, getFig(post.figure));
    palette = post.palette;
    groups = sections.map((key) => post[key] || []);
    credits();
    colors();
    refresh();
    if (previous) $('review').scrollIntoView({ block: 'nearest' });
  } catch (e) {
    $('notice').textContent = e.message;
  }
  $('file').value = '';
};
$('clear').onclick = () => {
  if (!groups.flat().length || confirm('Clear all supporter names, amounts and avatars from this draft?')) {
    groups = [[], [], []];
    credits();
    refresh();
  }
};
$('layout').onchange = $('model').onchange = change;
$('recipe').onchange = loadRecipe;
$('figure').onchange = () => {
  rail(value('back'));
  reset();
  refresh();
};
$('outfit').onchange = () => {
  poses();
  reset();
  refresh();
};
for (const k of [
  'back',
  'headline',
  'subtitle',
  'lines',
  'footer',
  'extra',
  'zoom',
  'x',
  'y',
  'seed',
  'debug',
])
  $(k).oninput = refresh;
$('reset').onclick = () => {
  reset();
  refresh();
};
$('alt').oninput = () => {
  altCustom = true;
  canvas.setAttribute('aria-label', value('alt'));
};
$('autoAlt').onclick = () => {
  altCustom = false;
  refresh();
};
$('copyAlt').onclick = () => navigator.clipboard.writeText(value('alt'));
$('copyText').onclick = () => navigator.clipboard.writeText(value('caption'));
for (const k of ['design', 'copy'])
  $(k).onclick = () => {
    $('words').hidden = k !== 'copy';
    $('content').hidden = k === 'copy';
    for (const t of ['design', 'copy']) $(t).setAttribute('aria-pressed', t === k);
  };
$('compare').onclick = () => {
  if ($('ref').hidden) $('ref').src = imageURL(recipe.final);
  $('ref').hidden = !$('ref').hidden;
  $('compare').textContent = $('ref').hidden ? 'View original' : 'View draft';
  updateActions();
};
groups = [[], [], []];
credits();
if (['#report', '#night', '#comparison'].includes(location.hash)) set('layout', 'report');
change();
