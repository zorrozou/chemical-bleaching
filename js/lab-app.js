import { REACTIONS } from './lab-data.js';
import { ELEMENTS, LabScene } from './lab-scene.js?v=field-2';
import { MacroView } from './lab-macro.js';
import { LESSONS } from './lab-lesson.js?v=mandarin-2';
import { CLIPS } from './lab-clips.js?v=mandarin-2';
import { SHOTS, MACRO_SHOTS } from './lab-shots.js?v=mandarin-2';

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
const cameraToggle = byId('camera-toggle');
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
let cinematic = !motion.matches;
let filmSize;
let lastMacroAmount = -1;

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
  for (const id of ['camera-toggle', 'zoom-in', 'zoom-out', 'reset-view', 'electron-toggle', 'labels-toggle']) {
    byId(id).disabled = true;
  }
  if (reaction) setCinematic(false);
}

try {
  renderer = new LabScene(sceneMount, {
    onAtomSelect: selectAtom,
    onCameraControl: () => setCinematic(false),
  });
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
  text('lesson-kind', reaction.type);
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
  stage.dataset.reaction = item.id;
  displayStep = -1;
  selectedAtom = null;
  soundFailed = false;
  replaySharedChapter = requestedStep > 0;
  speaker.src = new URL(`../assets/narration/${item.id}.mandarin-2.mp3`, import.meta.url).href;
  reactionButtons.forEach((button, index) => {
    button.setAttribute('aria-pressed', String(REACTIONS[index] === reaction));
  });
  progress.max = String(reaction.steps.length);
  chapterButtons = reaction.steps.map((_, index) => {
    const lesson = LESSONS[item.id][index];
    const button = element('button', 'chapter');
    const ordinal = element('span', 'chapter-number', String(index + 1).padStart(2, '0'));
    ordinal.setAttribute('aria-hidden', 'true');
    button.append(ordinal, element('span', '', item.visual.phases[index]));
    button.type = 'button';
    button.title = lesson.title;
    button.setAttribute('aria-label', `第 ${index + 1} 幕，${lesson.title}`);
    button.addEventListener('click', () => playChapter(index));
    return button;
  });
  chapters.replaceChildren(...chapterButtons);
  const transcript = LESSONS[item.id].map(lesson => {
    const chapter = element('li');
    chapter.append(element('h3', '', lesson.title), element('p', '', lesson.lines.join('')));
    return chapter;
  });
  byId('transcript-chapters').replaceChildren(...transcript);

  if (renderer) {
    try {
      renderer.load({ ...reaction, visual: { ...reaction.visual, shots: SHOTS[reaction.id] } });
    } catch {
      turnOffWebGL();
    }
  }
  macro?.load(reaction);
  buildGuide();
  buildTracks();
  syncVoice();
  syncPlay();
  syncCamera();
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
    cinematic: cinematic && stage.dataset.focus !== 'macro',
  });
  macro?.render(index, fraction);
  syncFilm();
  const macroPhase = fraction < 0.55 ? Math.max(0, index - 1) : index;
  text('macro-state', reaction.visual.macro[macroPhase]);
  showAtom(index);
}

function showStep(index) {
  displayStep = index;
  const step = reaction.steps[index];
  stage.dataset.emphasis = index === reaction.guide?.step ? 'flow' : index === reaction.steps.length - 1 ? 'product' : 'overview';
  chapterButtons.forEach((button, stepIndex) => {
    if (index === stepIndex) button.setAttribute('aria-current', 'step');
    else button.removeAttribute('aria-current');
  });
  progress.setAttribute('aria-valuetext', `第 ${index + 1} 幕，${LESSONS[reaction.id][index].title}`);
  text('lesson-title', LESSONS[reaction.id][index].title);
  text('lesson-count', `第 ${index + 1} / ${reaction.steps.length} 幕`);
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
  lastMacroAmount = -1;
  if (reaction) setPosition(position);
}

function mixMacro(value) {
  const keys = MACRO_SHOTS[reaction.id];
  const next = keys.findIndex(([time]) => time > value);
  if (next === 0) return keys[0][1];
  if (next === -1) return keys.at(-1)[1];
  const [start, before] = keys[next - 1];
  const [end, after] = keys[next];
  const t = (value - start) / (end - start);
  const ease = t * t * (3 - 2 * t);
  return before + (after - before) * ease;
}

function measureFilm() {
  const style = getComputedStyle(stage);
  const width = parseFloat(style.getPropertyValue('--beaker-width'));
  const height = parseFloat(style.getPropertyValue('--beaker-height'));
  const inset = parseFloat(style.getPropertyValue('--beaker-inset'));
  const viewWidth = stage.clientWidth;
  const viewHeight = stage.clientHeight;
  const scale = Math.max(1, Math.min((viewWidth - 32) / width, (viewHeight - 96) / height, viewWidth < 500 ? 3.05 : 2.98));
  filmSize = {
    width: width * scale,
    height: height * scale,
    scale,
    x: (viewWidth + width * scale) / 2 - viewWidth + inset,
    y: (viewHeight - height * scale) / 2 - inset,
  };
  lastMacroAmount = -1;
  if (reaction) syncFilm();
}

function syncFilm() {
  const screening = cinematic && Boolean(macro) && stage.dataset.focus !== 'macro';
  // The poster shows both scales before the first shot moves towards the beaker.
  const opening = Math.min(1, position / 0.1);
  const amount = screening && filmSize ? mixMacro(position) * opening * opening * (3 - 2 * opening) : 0;
  if (Math.abs(amount - lastMacroAmount) < 0.0001) return;
  lastMacroAmount = amount;
  stage.dataset.screening = String(amount > 0.001);
  stage.dataset.beakerDominant = String(amount > 0.64);
  stage.style.setProperty('--macro-emphasis', amount.toFixed(4));
  if (filmSize && amount > 0.001) {
    const { width, height, scale, x, y } = filmSize;
    macroMount.style.setProperty('--film-width', `${width}px`);
    macroMount.style.setProperty('--film-height', `${height}px`);
    macroMount.style.setProperty('--film-x', `${x * amount}px`);
    macroMount.style.setProperty('--film-y', `${y * amount}px`);
    macroMount.style.setProperty('--film-scale', String((1 + (scale - 1) * amount) / scale));
  }
}

function syncCamera() {
  const following = Boolean(renderer && cinematic);
  cameraToggle.setAttribute('aria-pressed', String(following));
  cameraToggle.title = following ? '切到自由视角' : '恢复镜头跟拍';
  stage.dataset.cinematic = String(following);
}

function setCinematic(enabled) {
  if (cinematic === enabled) return;
  cinematic = enabled;
  syncCamera();
  if (reaction) setPosition(position);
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
    : positionAt(timeAt(position) + delta / 1000);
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
cameraToggle.addEventListener('click', () => setCinematic(!cinematic));
motion.addEventListener('change', event => {
  if (event.matches) setCinematic(false);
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
new ResizeObserver(measureFilm).observe(stage);
measureFilm();
readLocation();
if (location.hash === '#guide') openGuide();
