import { REACTIONS } from './lab-data.js';
import { ELEMENTS, LabScene } from './lab-scene.js';
import { MacroView } from './lab-macro.js';
import { LESSONS } from './lab-lesson.js';
import { CLIPS } from './lab-clips.js';

const byId = id => document.getElementById(id);
const reactionNav = byId('reaction-nav');
const chapters = byId('chapters');
const progress = byId('progress');
const play = byId('play');
const stage = byId('stage-view');
const sceneMount = byId('scene');
const macroMount = byId('macro-panel');
const macroFocus = byId('macro-focus');
const returnMolecule = byId('return-molecule');
const caption = byId('caption');
const dialog = byId('guide');
const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
const voice = byId('voice-toggle');
const trackList = byId('track-list');
const bondKey = byId('bond-key');
const speaker = new Audio();
speaker.preload = 'metadata';

const edge = 0.01;
const bondSigns = { 1: '–', 2: '=', 3: '≡' };
let renderer;
let macro;
let reaction;
let position = 0;
let displayStep = -1;
let selectedAtom = null;
let chapterButtons = [];
let playing = false;
let playbackLimit = 0;
let frame = 0;
let generation = 0;
let lastTime = 0;
let useAudio = false;
let sound = true;
let soundFailed = false;
let replaySharedChapter = false;
let electron = true;
let labels = true;
let showNumbers = false;

function element(tag, className, content) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (content !== undefined) node.textContent = content;
  return node;
}

function text(id, value) {
  const node = byId(id);
  if (node.textContent !== value) node.textContent = value;
}

function turnOffWebGL() {
  renderer = null;
  sceneMount.hidden = true;
  byId('scene-fallback').hidden = false;
  byId('atom-tracks').hidden = true;
  for (const id of ['zoom-in', 'zoom-out', 'reset-view', 'electron-toggle', 'labels-toggle']) {
    byId(id).disabled = true;
  }
}

try {
  renderer = new LabScene(sceneMount, { onAtomSelect: selectAtom });
  sceneMount.addEventListener('webglcontextlost', turnOffWebGL, { once: true, capture: true });
} catch {
  turnOffWebGL();
}

try {
  macroMount.hidden = false;
  const view = byId('macro-scene');
  macro = new MacroView(view);
  view.addEventListener('webglcontextlost', () => {
    macroMount.hidden = true;
    macro = null;
    setMacroFocus(false);
  }, { once: true, capture: true });
} catch {
  macroMount.hidden = true;
}

function createReactionButton(item) {
  const button = element('button', 'reaction-button');
  button.type = 'button';
  button.title = item.name;
  button.append(element('span', 'reaction-formula', item.formula), element('span', 'reaction-label', item.name));
  button.addEventListener('click', () => {
    if (item === reaction) return;
    loadReaction(item);
    writeLocation();
  });
  return button;
}

const reactionButtons = REACTIONS.map(createReactionButton);
reactionNav.append(...reactionButtons);

function createGuideItem(label, notation, detail) {
  const row = element('li', '', label);
  row.append(element('span', 'guide-annotated', notation), element('p', '', detail));
  return row;
}

function createSource(item) {
  const link = element('a', '', item.label);
  link.href = item.url;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  const row = element('li');
  row.append(link);
  return row;
}

function buildGuide() {
  text('reaction-type', reaction.type);
  text('reaction-name', `${reaction.name} · ${reaction.formula}`);
  text('reaction-summary', reaction.summary);
  text('reaction-equation', reaction.equation);
  text('color-description', reaction.color.description);
  byId('roles').replaceChildren(...reaction.roles.map(item => createGuideItem(item.name, item.role, item.detail)));
  byId('ledger').replaceChildren(...reaction.ledger.map(item => createGuideItem(item.label, item.change, item.detail)));
  byId('sources').replaceChildren(...reaction.sources.map(createSource));

  const symbols = [...new Set(Object.values(reaction.atoms))].sort();
  byId('element-key').replaceChildren(...symbols.map(symbol => {
    const item = element('span', 'element');
    const dot = element('i');
    dot.style.setProperty('--element', ELEMENTS[symbol].color);
    dot.setAttribute('aria-hidden', 'true');
    item.append(dot, element('span', '', `${symbol} ${ELEMENTS[symbol].name}`));
    return item;
  }));
}

function buildTracks() {
  const tracks = reaction.tracks || [];
  byId('atom-tracks').hidden = !renderer || tracks.length === 0;
  trackList.replaceChildren(...tracks.map(track => {
    const symbol = reaction.atoms[track.id];
    const button = element('button', 'track-row', track.short || symbol);
    button.type = 'button';
    button.dataset.atom = track.id;
    button.title = `${track.before} → ${track.after}`;
    button.setAttribute('aria-controls', 'scene');
    button.setAttribute('aria-pressed', 'false');
    button.style.setProperty('--element', ELEMENTS[symbol].color);
    button.addEventListener('click', () => selectAtom(selectedAtom === track.id ? null : track.id));
    return button;
  }));
}

function collectBonds(snapshot) {
  return new Map(snapshot.bonds.map(([a, b, order = 1]) => [[a, b].sort().join('|'), order]));
}

function bondName(a, b, order) {
  const symbols = [reaction.atoms[a], reaction.atoms[b]].sort();
  if (symbols[0] === 'H' && symbols[1] !== 'H') symbols.reverse();
  return symbols.join(bondSigns[order]);
}

function showBondChanges(index) {
  const before = collectBonds(reaction.steps[Math.max(0, index - 1)].scene);
  const after = collectBonds(reaction.steps[index].scene);
  const broken = new Set();
  const formed = new Set();
  for (const key of new Set([...before.keys(), ...after.keys()])) {
    const [a, b] = key.split('|');
    const from = before.get(key) || 0;
    const to = after.get(key) || 0;
    if (from === to) continue;
    if (from > to) broken.add(bondName(a, b, from));
    if (to > from) formed.add(bondName(a, b, to));
  }
  const groups = [['−', broken, 'break', '断开或减弱'], ['+', formed, 'make', '成键或增强']];
  bondKey.replaceChildren(...groups.filter(([, values]) => values.size > 0).map(([sign, values, kind, label]) => {
    const chip = element('span', `bond-mark bond-mark--${kind}`, `${sign} ${[...values].join(' · ')}`);
    chip.title = label;
    chip.setAttribute('aria-label', `${label} ${[...values].join('、')}`);
    return chip;
  }));
}

function syncNumbers() {
  const equation = reaction.visual.equations[displayStep];
  text('step-equation', equation || '');
  byId('step-equation').hidden = !showNumbers || !equation;
  bondKey.hidden = !electron || !showNumbers || !bondKey.children.length;
}

function loadReaction(item, requestedStep = 0) {
  stopPlayback();
  reaction = item;
  displayStep = -1;
  selectedAtom = null;
  soundFailed = false;
  replaySharedChapter = requestedStep > 0;
  speaker.src = new URL(`../assets/narration/${item.id}.mp3`, import.meta.url).href;
  reactionButtons.forEach((button, index) => {
    button.setAttribute('aria-pressed', String(REACTIONS[index] === reaction));
  });
  progress.max = String(reaction.steps.length);
  chapterButtons = reaction.steps.map((_, index) => {
    const lesson = LESSONS[item.id][index];
    const button = element('button', 'chapter', item.visual.phases[index]);
    button.type = 'button';
    button.title = lesson.title;
    button.setAttribute('aria-label', `第 ${index + 1} 幕，${lesson.title}`);
    button.addEventListener('click', () => playChapter(index));
    return button;
  });
  chapters.replaceChildren(...chapterButtons);

  if (renderer) {
    try {
      renderer.load(reaction);
    } catch {
      turnOffWebGL();
    }
  }
  macro?.load(reaction);
  buildGuide();
  buildTracks();
  syncVoice();
  syncPlay();
  setPosition(requestedStep === 0 ? 0 : settledPosition(requestedStep));
}

function stepAt(value) {
  return Math.min(reaction.steps.length - 1, Math.floor(value));
}

function settledPosition(step) {
  return step === reaction.steps.length - 1 ? step + 1 : step + 1 - edge;
}

function setPosition(next) {
  position = Math.max(0, Math.min(reaction.steps.length, next));
  const index = stepAt(position);
  const fraction = position - index;
  const clip = CLIPS[reaction.id][index];
  const lesson = LESSONS[reaction.id][index];
  const line = fraction * clip.duration >= clip.cue ? 1 : 0;
  if (index !== displayStep) showStep(index);
  text('caption', lesson.lines[line]);
  progress.value = String(position);
  progress.style.setProperty('--progress', `${position * 100 / reaction.steps.length}%`);
  renderer?.render(index, fraction, {
    electron, labels, selectedAtom, educational: !showNumbers, cueAtoms: lesson.focus?.[line] || [],
  });
  macro?.render(index, fraction);
  const macroPhase = fraction < 0.55 ? Math.max(0, index - 1) : index;
  text('macro-state', reaction.visual.macro[macroPhase]);
  showAtom(index);
}

function showStep(index) {
  displayStep = index;
  const step = reaction.steps[index];
  chapterButtons.forEach((button, stepIndex) => {
    if (index === stepIndex) button.setAttribute('aria-current', 'step');
    else button.removeAttribute('aria-current');
  });
  progress.setAttribute('aria-valuetext', `第 ${index + 1} 幕，${LESSONS[reaction.id][index].title}`);
  text('step-title', step.title);
  text('step-detail', step.detail);
  showBondChanges(index);
  syncNumbers();
}

function selectAtom(id) {
  selectedAtom = id;
  for (const button of trackList.querySelectorAll('button')) {
    button.setAttribute('aria-pressed', String(button.dataset.atom === id));
  }
  setPosition(position);
}

function showAtom(index) {
  byId('clear-atom').hidden = !selectedAtom;
  const path = reaction.tracks?.find(track => track.id === selectedAtom)?.path;
  byId('track-path').hidden = !path;
  if (path) text('track-path', path.join(' → '));
  if (!selectedAtom) {
    text('atom-label', '');
    return;
  }
  const symbol = reaction.atoms[selectedAtom];
  const neighbors = reaction.steps[index].scene.bonds
    .filter(([a, b]) => a === selectedAtom || b === selectedAtom)
    .map(([a, b]) => reaction.atoms[a === selectedAtom ? b : a]);
  text('atom-label', `${ELEMENTS[symbol].name}，本幕结束时相连：${neighbors.join('、') || '无'}`);
}

function setMacroFocus(expanded) {
  if (expanded && !macro) return;
  stage.dataset.focus = expanded ? 'macro' : 'molecule';
  returnMolecule.hidden = !expanded;
  macroFocus.setAttribute('aria-pressed', String(expanded));
  const label = expanded ? '回到分子' : '放大烧杯';
  macroFocus.setAttribute('aria-label', label);
  macroFocus.title = label;
  macroFocus.firstElementChild.textContent = expanded ? '↙' : '⤢';
}

function writeLocation() {
  const url = new URL(location.href);
  url.searchParams.set('r', reaction.id);
  url.searchParams.set('step', stepAt(position) + 1);
  if (url.href !== location.href) history.replaceState(null, '', url);
}

function readLocation() {
  const params = new URLSearchParams(location.search);
  const item = REACTIONS.find(candidate => candidate.id === params.get('r')) || REACTIONS[0];
  const step = Number(params.get('step')) - 1;
  const index = Number.isInteger(step) && step > 0 ? Math.min(item.steps.length - 1, step) : 0;
  loadReaction(item, index);
}

function syncVoice() {
  voice.setAttribute('aria-pressed', String(sound && !soundFailed));
  voice.textContent = soundFailed ? '语音重试' : sound ? '语音开' : '语音关';
  voice.title = soundFailed ? '重试加载中文讲解' : sound ? '关闭语音' : '开启语音';
}

function syncPlay() {
  play.classList.toggle('playing', playing);
  const label = playing ? '暂停' : sound && !soundFailed ? '播放中文讲解' : '播放动画';
  play.setAttribute('aria-label', label);
  play.title = label;
  play.querySelector('b').textContent = playing ? '暂停' : '播放';
}

function stopPlayback() {
  generation += 1;
  playing = false;
  useAudio = false;
  cancelAnimationFrame(frame);
  speaker.pause();
  syncPlay();
}

function timeAt(value) {
  const index = stepAt(value);
  const clip = CLIPS[reaction.id][index];
  return clip.start + (value - index) * clip.duration;
}

function positionAt(time) {
  const clips = CLIPS[reaction.id];
  let index = clips.length - 1;
  while (index > 0 && time < clips[index].start) index -= 1;
  const clip = clips[index];
  return index + Math.min(1, Math.max(0, (time - clip.start) / clip.duration));
}

function audioFailed() {
  if (!playing || !useAudio) return;
  useAudio = false;
  soundFailed = true;
  speaker.pause();
  lastTime = performance.now();
  syncVoice();
}

function startPlayback(limit = reaction.steps.length) {
  playing = true;
  playbackLimit = limit;
  lastTime = performance.now();
  useAudio = sound && !soundFailed;
  if (useAudio) {
    const token = ++generation;
    try {
      speaker.currentTime = timeAt(position);
      speaker.play().catch(() => {
        if (token === generation) audioFailed();
      });
    } catch {
      audioFailed();
    }
  }
  syncPlay();
  frame = requestAnimationFrame(tick);
}

function tick(now) {
  const oldStep = stepAt(position);
  const delta = Math.min(Math.max(0, now - lastTime), 120);
  lastTime = now;
  const next = useAudio
    ? speaker.ended ? reaction.steps.length : Math.max(position, positionAt(speaker.currentTime))
    : position + delta / 3800;
  if (next >= playbackLimit) {
    setPosition(playbackLimit);
    stopPlayback();
    writeLocation();
    return;
  }
  if (next > position + 0.00001) {
    setPosition(next);
    if (stepAt(position) !== oldStep) writeLocation();
  }
  frame = requestAnimationFrame(tick);
}

function togglePlayback() {
  if (playing) {
    stopPlayback();
    writeLocation();
    return;
  }
  if (replaySharedChapter) {
    setPosition(stepAt(position));
    replaySharedChapter = false;
  } else if (position === reaction.steps.length) setPosition(0);
  startPlayback();
}

function playChapter(index) {
  stopPlayback();
  replaySharedChapter = false;
  const limit = settledPosition(index);
  if (motion.matches && !sound) {
    setPosition(limit);
  } else {
    setPosition(index);
    startPlayback(limit);
  }
  writeLocation();
}

function openGuide() {
  stopPlayback();
  dialog.showModal();
}

speaker.addEventListener('error', audioFailed);
voice.addEventListener('click', () => {
  const wasPlaying = playing;
  const limit = playbackLimit;
  stopPlayback();
  sound = soundFailed || !sound;
  if (soundFailed) speaker.load();
  soundFailed = false;
  syncVoice();
  syncPlay();
  if (wasPlaying) startPlayback(limit);
});
byId('electron-toggle').addEventListener('click', event => {
  electron = !electron;
  event.currentTarget.setAttribute('aria-pressed', String(electron));
  syncNumbers();
  setPosition(position);
});
byId('labels-toggle').addEventListener('click', event => {
  labels = !labels;
  event.currentTarget.setAttribute('aria-pressed', String(labels));
  setPosition(position);
});
byId('numbers-toggle').addEventListener('change', event => {
  showNumbers = event.currentTarget.checked;
  syncNumbers();
  setPosition(position);
});
macroFocus.addEventListener('click', () => setMacroFocus(stage.dataset.focus !== 'macro'));
returnMolecule.addEventListener('click', () => {
  setMacroFocus(false);
  macroFocus.focus();
});
byId('zoom-in').addEventListener('click', () => renderer?.zoom(1));
byId('zoom-out').addEventListener('click', () => renderer?.zoom(-1));
byId('reset-view').addEventListener('click', () => renderer?.reset());
byId('clear-atom').addEventListener('click', () => selectAtom(null));
byId('open-info').addEventListener('click', openGuide);
byId('fallback-info').addEventListener('click', openGuide);
play.addEventListener('click', togglePlayback);
byId('restart').addEventListener('click', () => {
  stopPlayback();
  replaySharedChapter = false;
  setPosition(0);
  writeLocation();
});
progress.addEventListener('input', () => {
  stopPlayback();
  replaySharedChapter = false;
  setPosition(Number(progress.value));
});
progress.addEventListener('change', writeLocation);
document.addEventListener('keydown', event => {
  if (event.code !== 'Space' || dialog.open || event.repeat || event.altKey || event.ctrlKey || event.metaKey
      || event.target.closest?.('input, button, a, textarea, select, [contenteditable]')) return;
  event.preventDefault();
  togglePlayback();
});
window.addEventListener('popstate', readLocation);
readLocation();
if (location.hash === '#guide') openGuide();
