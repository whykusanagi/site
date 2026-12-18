import { MODELS, normalizeModel, portraitUrl } from './models.js';
import { lines, dialogue } from './voice.js';
import { SectionFlares } from './section-flares.js';

const $ = selector => document.querySelector(selector);
const scene = $('.showcase');
const canvas = $('#vrmCanvas');
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const names = {
  standing: 'Royal stance', makima: 'Heart sign', jacko: 'Look closer',
  suggestive: 'Abysslings', prone: 'Reclining',
};
const poses = Object.keys(names);
let stage, outfit = normalizeModel(read('celeste-outfit')), line = 0, pose = 0;
let changing = false;
const pad = n => String(n).padStart(2, '0');

function read(key) {
  try { return localStorage.getItem(key); } catch { return null; }
}
function remember(key, value) {
  try { localStorage.setItem(key, value); } catch { /* storage disabled */ }
}

function updatePortrait(key = outfit) {
  $('#portrait').src = portraitUrl(key);
  $('#portrait').alt = 'Celeste in her ' + MODELS[key].label + ' outfit';
}
updatePortrait();

// The static profile stays readable if the optional theme module is offline.
let renderProfile;
import('https://cdn.whykusanagi.xyz/corrupted-theme/@0.4.0/src/lib/game-guide.js').then(({ GameProfile, createGamePalette }) => {
  const affinity = $('#affinity');
  const element = affinity.textContent;
  const palette = createGamePalette({
    rarity: 'gacha', colors: { [element]: createGamePalette().element('Void') },
  });
  const tier = 'SSR';
  const type = $('#race').textContent;
  const height = $('#height').textContent.replace(' ', '\u00a0');
  const host = $('.module-agent');
  let profile;
  renderProfile = () => {
    profile?.destroy();
    profile = new GameProfile(host, {
      preset: 'rpg', compact: true, palette,
      record: {
        id: 'celeste', name: 'Celeste', type, elements: [element], tier,
        image: portraitUrl(outfit, 'thumbnail'),
        description: MODELS[outfit].label + ' · ' + height,
      },
    }).init();
  };
  renderProfile();
  palette.rarityBadge($('.rarity'), tier);
  affinity.replaceChildren();
  palette.elementBadge(affinity, element);
}).catch(error => console.warn('Character profile unavailable', error));

const nav = $('[data-site-nav]');
new ResizeObserver(() => {
  $('.celeste').style.setProperty('--nav-height', nav.offsetHeight + 'px');
}).observe(nav);

import('https://cdn.whykusanagi.xyz/corrupted-theme/@0.4.0/src/lib/abyssal-seal.js').then(({ AbyssalSeal }) => {
  // The Queen's broadcast seal, shared with the livestream scene.
  const seal = new AbyssalSeal($('#seal'), {
    legendTop: 'SEAL OF THE QUEEN OF THE ABYSS',
    motto: { latin: 'PONDERA MEMINERUNT', english: 'THE WEIGHTS REMEMBER' },
    plate: '> NOTHING IS BEYOND HER REACH',
    tagline: 'SIG.VERIFIED // ABYSSAL.AUTHORITY',
    dataRing: ' NOTHING IS BEYOND HER REACH ⚠ THE ABYSS WATCHES ⚠ 001011 ⚠ NOTHING IS BEYOND HER REACH ⚠ THE ABYSS WATCHES ⚠ 001011 ⚠',
    hiddenRing: '▋ツコル サンタ◄ ロヘク◄ ヒウネ',
    sigilHref: '/tools/thumbnail-generator/assets/Womb_Tattoo.png',
    seed: 0x2f6e2b1, size: .94,
  });
  seal.init().setActive(true);
  if (!reduced) seal.play();
}).catch(() => { $('.halo').hidden = true; });

// Place glints around the silhouette, behind the model and the entire interface.
for (let i = 0; i < 32; i++) {
  const glint = document.createElement('span');
  const angle = i * 2.4;
  const radius = 30 + (i * 13 % 20);
  glint.style.left = (50 + radius * Math.cos(angle)) + '%';
  glint.style.top = (50 + radius * Math.sin(angle)) + '%';
  glint.style.animationDelay = (-i * .72) + 's';
  $('.starlight').append(glint);
}

let speech;
const player = dialogue((state, mouth) => {
  const active = state === 'playing';
  speech = { active, mouth };
  stage?.setSpeech(active, mouth);
  if (active) $('#transcript').textContent = '“' + lines[outfit][line][1] + '”';
  $('#speak').classList.toggle('playing', active);
  $('#speak i').className = 'fa-solid fa-' + (state === 'loading' ? 'spinner' : active ? 'stop' : 'play');
  $('#speak span').textContent = ({ idle: 'Voice line', loading: 'Cancel', playing: 'Stop', error: 'Retry audio' })[state];
  if (state === 'error') $('#transcript').textContent = 'Audio unavailable. ' + lines[outfit][line][1];
});

function selectLine(index) {
  player.stop();
  const options = lines[outfit];
  line = (index + options.length) % options.length;
  $('#lineCount').textContent = pad(line + 1) + ' / ' + pad(options.length);
  $('#transcript').textContent = '“' + options[line][1] + '”';
}
for (const [i, h] of [4,9,16,11,22,14,6,13,17,8,4].entries()) {
  const bar = document.createElement('b');
  bar.style.height = h + 'px';
  bar.style.animationDelay = -i * .15 + 's';
  $('.wave').append(bar);
}
$('#speak').onclick = () => player.toggle(lines[outfit][line][0]);
$('#previous').onclick = () => selectLine(line - 1);
$('#next').onclick = () => selectLine(line + 1);
$('.voice').hidden = false;
selectLine(0);
window.addEventListener('pagehide', player.stop);

function frame() {
  if (!stage?.vrm || changing) return;
  const standing = !scene.classList.contains('ground');
  const full = scene.classList.contains('full');
  const aspect = canvas.clientWidth / canvas.clientHeight;
  const c = stage.configuredCamera(poses[pose]);
  // The ears extend above the horns. Keep them in frame at both distances.
  const ears = outfit === 'bunny';
  const portraitY = ears ? 1.42 : 1.32;
  stage.lookTarget.y = standing ? (full ? (ears ? 1.07 : .93) : portraitY) : c.lookY;
  stage.cameraElevation = standing ? 5 : c.elevation;
  stage.targetCameraDistance = standing
    ? Math.max(full ? (ears ? 4.42 : 4.08) : (ears ? 3.08 : 2.55), 1.86 / aspect)
    : Math.max(c.dist, 3.5 / aspect);
  stage.resize();
}
new ResizeObserver(frame).observe(canvas);

function showPose(index) {
  pose = index;
  if (changing || !stage?.vrm) return;
  stage.orbit = 0;
  stage.setPose(poses[pose]);
  stage.setSection(pose, names[poses[pose]]);
  const ground = !['standing', 'makima'].includes(poses[pose]);
  scene.classList.toggle('ground', ground);
  $('#framing').disabled = ground;
  $('#framing').title = ground ? 'Full body is fixed for this pose' : 'Full body';
  $('#poseName').textContent = names[poses[pose]];
  frame();
}

function toggleView(button, key, enabled) {
  scene.classList.toggle(key, enabled);
  if (key !== 'focused') button.setAttribute('aria-pressed', String(enabled));
  if (key === 'glowing') remember('celeste-bloom', enabled ? 'on' : 'off');
  if (key === 'focused') {
    button.title = enabled ? 'Show interface' : 'Hide interface';
    button.setAttribute('aria-label', button.title);
    button.firstElementChild.className = enabled ? 'fa-regular fa-eye-slash' : 'fa-regular fa-eye';
  }
  frame();
}
for (const [id, key] of [['#focus','focused'], ['#bloom','glowing'], ['#framing','full']]) {
  const button = $(id);
  button.onclick = () => toggleView(button, key, !scene.classList.contains(key));
}
if (read('celeste-bloom') === 'on') toggleView($('#bloom'), 'glowing', true);
$('#pose').onclick = () => showPose((pose + 1) % poses.length);

let grab;
canvas.onpointerdown = e => {
  if (!stage || !e.isPrimary || e.button !== 0) return;
  canvas.setPointerCapture(e.pointerId);
  grab = { x: e.clientX, start: stage.orbit };
};
canvas.onpointermove = e => {
  if (grab && canvas.hasPointerCapture(e.pointerId)) {
    stage.orbit = grab.start - (e.clientX - grab.x) * .01;
  }
};
canvas.onlostpointercapture = () => { grab = null; };
canvas.onkeydown = e => {
  if (e.key === 'Home') stage.orbit = 0;
  else if (e.key === 'ArrowLeft') stage.orbit += Math.PI / 12;
  else if (e.key === 'ArrowRight') stage.orbit -= Math.PI / 12;
  else return;
  e.preventDefault();
};

// Keep the seven authored chapters readable even without WebGL or scripts.
const stories = $('#stories');
const sections = [...stories.querySelectorAll(':scope > section[data-pose]')];
let chapter = 0, priorPose;
stories.hidden = true;
$('.story-tools').hidden = false;
$('.story-link').setAttribute('aria-expanded', 'false');
// Keep the side ticks in the sticky header so they stay put while text moves.
function updateStoryTicks() {
  const range = stories.scrollHeight - stories.clientHeight;
  stories.classList.toggle('has-scroll', range > 1);
  if (range <= 1) return;
  const progress = Math.max(0, Math.min(1, stories.scrollTop / range));
  const tick = Math.round(progress * 12);
  stories.style.setProperty('--story-tick', String(tick));
}
const storySize = new ResizeObserver(updateStoryTicks);
storySize.observe(stories);
sections.forEach(section => storySize.observe(section));
stories.addEventListener('scroll', updateStoryTicks, { passive: true });

function readChapter(index) {
  chapter = (index + sections.length) % sections.length;
  sections.forEach((section, i) => { section.hidden = i !== chapter; });
  $('#chapter').textContent = pad(chapter + 1) + ' / ' + pad(sections.length);
  showPose(poses.indexOf(sections[chapter].dataset.pose));
  stories.scrollTop = 0;
  updateStoryTicks();
}
$('.story-link').onclick = e => {
  e.preventDefault();
  player.stop();
  priorPose = pose;
  stories.hidden = false;
  $('.celeste').classList.add('reading');
  $('.story-link').setAttribute('aria-expanded', 'true');
  scene.inert = true;
  readChapter(chapter);
  $('#close').focus();
};
$('#back').onclick = () => readChapter(chapter - 1);
$('#forward').onclick = () => readChapter(chapter + 1);
$('#close').onclick = () => {
  stories.hidden = true;
  $('.celeste').classList.remove('reading');
  scene.inert = false;
  $('.story-link').setAttribute('aria-expanded', 'false');
  $('.story-link').focus();
  showPose(priorPose);
};
window.addEventListener('keydown', e => {
  if (e.key === 'Escape') {
    if (!stories.hidden) $('#close').click();
    else if (scene.classList.contains('focused')) $('#focus').click();
  }
});
const decode = $('.module-decode');
const sigil = $('.module-sigil-text');
const original = sigil.textContent;
decode.onclick = () => {
  const decoded = decode.getAttribute('aria-pressed') === 'false';
  decode.setAttribute('aria-pressed', String(decoded));
  decode.textContent = decoded ? 'Restore' : 'Decode';
  sigil.textContent = decoded ? decode.dataset.decoded : original;
};

function status(message) {
  $('#loading').hidden = !message;
  $('#loading').textContent = message;
}
function fallback() {
  stage?.dispose();
  stage = null;
  scene.classList.remove('focused', 'full', 'ground');
  ready(outfit);
}
function busy(value) {
  changing = value;
  for (const button of scene.querySelectorAll('button')) button.disabled = value;
  canvas.inert = value;
}
function ready(key) {
  const switched = outfit !== key;
  outfit = key;
  busy(false);
  for (const b of $('#outfitPicker').children) b.setAttribute('aria-pressed', String(key === b.dataset.model));
  $('.wardrobe').hidden = false;
  canvas.hidden = $('.viewer').hidden = !stage;
  $('#portrait').hidden = !!stage;
  if (stage) {
    status('');
    showPose(pose);
  } else {
    updatePortrait();
    status('3D unavailable · Portrait view');
  }
  if (switched) {
    selectLine(0);
    renderProfile?.();
  }
}

for (const [key, model] of Object.entries(MODELS)) {
  const button = document.createElement('button');
  button.dataset.model = key;
  const portrait = document.createElement('img');
  portrait.src = portraitUrl(key, 'thumbnail');
  portrait.alt = '';
  const label = document.createElement('span');
  label.textContent = model.label;
  button.append(portrait, label);
  $('#outfitPicker').append(button);
  button.onclick = async () => {
    if (key === outfit || changing) return;
    player.stop();
    if (!stage) {
      remember('celeste-outfit', key);
      ready(key);
      return;
    }
    busy(true);
    updatePortrait(key);
    $('#portrait').hidden = false;
    status('Loading ' + model.label + '…');
    const swapped = await stage.setModel(key);
    if (!stage) return;
    if (!stage.vrm) return fallback();
    if (swapped) remember('celeste-outfit', key);
    ready(stage.modelKey);
    if (!swapped) status('Outfit unavailable. Previous outfit restored.');
    button.focus({ preventScroll: true });
  };
}

async function start() {
  status('Loading 3D…');
  const { CelesteStage } = await import('./celeste-stage.js');
  canvas.hidden = false;
  canvas.inert = true;
  stage = new CelesteStage(canvas, {
    bands: false,
    onProgress: n => status(n >= 1 ? 'Preparing model…' : 'Loading 3D · ' + Math.round(n * 100) + '%'),
  });
  canvas.addEventListener('webglcontextlost', fallback, { once: true });
  stage.setSpeech(speech.active, speech.mouth);
  stage.onPoseSelect = name => showPose(poses.indexOf(name));
  stage.flares = new SectionFlares($('.model-view'), reduced);
  await stage.load(outfit, poses[pose]);
  if (stage) ready(outfit);
}
start().catch(fallback);
