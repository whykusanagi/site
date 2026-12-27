import { cardExamples } from './card-presets.js';
import { digest } from './heroes.js';
import { examples, graphics, graphicSchema, validateGraphic } from './graphic-contract.js';
import { previewGraphic, renderGraphic } from './graphics.js';

const $ = (id) => document.getElementById('graphic' + id);
const tips = {
  thumbnail: 'Standalone image. The week editor adds a stream date.',
  yap: 'One or two headline lines. Check the article preview at feed size.',
  'discord-card':
    'Choose a rotation slot. Each keeps its own edits in this tab. Studio adds CELESTE / before the label. Use a transparent square headshot for a custom face.',
  discord: 'Text-free artwork with space at the top for the server name.',
  guide: 'Four numbered steps. Keep commands on separate lines. Edit draft JSON to change line styles.',
};

export function setupGraphics(save) {
  const drafts = structuredClone(examples);
  const cards = structuredClone(cardExamples);
  const portraits = new Map();
  const filesFor = (d) =>
    d.layout === 'discord-card' && portraits.has(d.portrait) ? [portraits.get(d.portrait)] : [];
  const fileStem = (d) => d.card || d.layout;
  const format = $('Format'),
    json = $('Json'),
    preview = $('Preview');
  let revision = 0,
    started = false;
  const current = () => drafts[format.value];
  function disable(state) {
    for (const key of ['Png', 'Zip', 'Save']) $(key).disabled = state;
  }
  function fail(message) {
    ++revision;
    disable(true);
    preview.replaceChildren();
    $('Status').textContent = message;
  }
  async function update() {
    const token = ++revision;
    disable(true);
    const data = structuredClone(current());
    json.value = JSON.stringify(data, null, 2);
    const [w, h] = graphics[data.layout].size;
    $('Size').textContent = w + ' × ' + h;
    $('Status').textContent = 'Rendering…';
    try {
      const { canvas, issues, alt } = await previewGraphic(data, filesFor(data));
      if (token !== revision) return;
      canvas.setAttribute('role', 'img');
      canvas.setAttribute('aria-label', alt);
      preview.replaceChildren(canvas);
      $('Status').textContent = issues.join(' · ') || 'Check the crop and copy before posting.';
      disable(!!issues.length);
      if (!data.alt) $('Alt').placeholder = alt;
    } catch (e) {
      if (token === revision) fail(e.message);
    }
  }
  function build() {
    const draft = current(),
      root = $('Fields');
    root.replaceChildren();
    $('Help').textContent = tips[draft.layout];
    const fields = graphicSchema.oneOf.find((s) => s.properties.layout.const === draft.layout).properties;
    function add(obj, key, label, options, multi = false) {
      const box = document.createElement('label');
      box.textContent = label;
      const input = document.createElement(options ? 'select' : multi ? 'textarea' : 'input');
      if (options) for (const item of options) input.add(new Option(item, item));
      if (multi) input.rows = 3;
      if (key === 'alt') input.id = 'graphicAlt';
      input.value = key === 'code' ? obj[key].join('\n') : (obj[key] ?? '');
      input.oninput = () => {
        if (['alt', 'caption'].includes(key) && !input.value) delete obj[key];
        else obj[key] = key === 'code' ? input.value.split('\n') : input.value;
        update();
      };
      box.append(input);
      root.append(box);
      return input;
    }
    function line(list, index, label) {
      const parts = list[index];
      if (!Array.isArray(parts)) add(list, index, label);
      else
        parts.forEach((part, j) =>
          typeof part === 'string'
            ? add(parts, j, label + ' · ' + (j + 1))
            : add(part, 'text', label + ' · ' + part.style),
        );
    }
    if (draft.layout === 'discord-card') {
      cards[draft.card] = draft;
      const slot = add(draft, 'card', 'Rotation slot', fields.card.enum);
      slot.id = 'graphicCard';
      slot.oninput = () => {
        drafts['discord-card'] = cards[slot.value];
        build();
      };
      const choices = [...fields.portrait.oneOf[0].enum];
      if (draft.portrait.startsWith('art-')) choices.push(draft.portrait);
      const face = add(draft, 'portrait', 'Portrait', choices);
      if (choices.length > 3) face.options[3].text = 'Custom · ' + draft.portrait.slice(4, 12);
      const label = document.createElement('label');
      label.textContent = 'Local headshot · stays in this tab';
      const file = document.createElement('input');
      file.type = 'file';
      file.id = 'graphicHeadshot';
      file.accept = 'image/png,image/webp';
      file.onchange = async () => {
        const image = file.files[0];
        if (!image) return;
        const token = ++revision;
        disable(true);
        try {
          const id = await digest(image);
          if (token !== revision) return;
          portraits.set(id, image);
          draft.portrait = id;
          build();
        } catch (e) {
          if (token === revision) fail(e.message);
        }
      };
      label.append(file);
      root.append(label);
    }
    for (const [key, label] of Object.entries({
      portrait: 'Portrait',
      portraitSide: 'Side',
      preset: 'Palette',
      locale: 'Language',
      kicker: 'Series label',
      series: 'Series',
      headline: 'Headline',
      subtitle: 'Subtitle',
      status: 'Status line',
    }))
      if (key in fields && !(key === 'portrait' && draft.layout === 'discord-card'))
        add(draft, key, label, fields[key].enum, key === 'headline' && draft.layout === 'yap');
    if (draft.layout === 'guide') {
      draft.summary.forEach((_, i) => line(draft.summary, i, 'Summary ' + (i + 1)));
      draft.steps.forEach((step, i) => {
        add(step, 'title', 'Step ' + (i + 1));
        if (step.code) add(step, 'code', 'Literal lines', null, true);
        else step.lines.forEach((_, j) => line(step.lines, j, 'Line ' + (j + 1)));
      });
      draft.note.forEach((_, i) => line(draft.note, i, 'Note ' + (i + 1)));
      add(draft, 'footer', 'Footer');
      add(draft, 'source', 'Source');
    }
    add(draft, 'caption', 'Caption', null, true);
    add(draft, 'alt', 'Alt text · leave empty to generate', null, true);
    update();
  }
  function apply(text) {
    try {
      if (new Blob([text]).size > 65536) throw Error('Choose JSON up to 64 KiB');
      const draft = validateGraphic(JSON.parse(text));
      drafts[draft.layout] = draft;
      format.value = draft.layout;
      build();
    } catch (e) {
      fail(e.message);
    }
  }
  format.onchange = build;
  json.oninput = () => fail('Apply JSON changes before exporting.');
  $('Apply').onclick = () => apply(json.value);
  $('Open').onclick = () => $('File').click();
  $('File').onchange = async (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 65536) return fail('Choose JSON up to 64 KiB');
    apply(await file.text());
  };
  $('Zoom').onclick = () => {
    const small = preview.classList.toggle('small');
    $('Zoom').setAttribute('aria-pressed', String(small));
    $('Zoom').textContent = small ? 'Full size' : 'Feed size';
  };
  $('Save').onclick = () =>
    save(fileStem(current()) + '.json', new Blob([json.value], { type: 'application/json' }));
  for (const key of ['Png', 'Zip'])
    $(key).onclick = async () => {
      const token = revision,
        draft = structuredClone(current());
      try {
        const { archive, png } = await renderGraphic(draft, filesFor(draft));
        if (token === revision)
          save(fileStem(draft) + '.' + key.toLowerCase(), key === 'Zip' ? archive : png);
      } catch (e) {
        if (token === revision) fail(e.message);
      }
    };
  return () => {
    if (!started) {
      started = true;
      build();
    }
  };
}
