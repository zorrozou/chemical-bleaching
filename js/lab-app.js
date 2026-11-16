import { REACTIONS } from './lab-data.js';
import { ELEMENTS, LabScene } from './lab-scene.js';

const byId = id => document.getElementById(id);
const reactionNav = byId('reaction-nav');
const chapters = byId('chapters');
const progress = byId('progress');
const play = byId('play');
const sceneMount = byId('scene');
const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
const edge = 0.01;

let renderer;
let reaction;
let position = 0;
let displayStep = -1;
let selectedAtom = null;
let chapterButtons = [];
let playing = false;
let playbackLimit = 0;
let frames = 0;
let lastTime = 0;
let electron = true;
let labels = true;

function element(tag, className, content) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (content !== undefined) node.textContent = content;
  return node;
}

function text(id, value) {
  byId(id).textContent = value;
}

function turnOffWebGL() {
  renderer = null;
  sceneMount.hidden = true;
  byId('scene-fallback').hidden = false;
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

function createReactionButton(item) {
  const button = element('button', 'reaction-button');
  button.type = 'button';
  button.setAttribute('aria-pressed', 'false');
  const copy = element('span');
  copy.append(element('span', 'reaction-label', item.name), element('span', 'reaction-kind', item.type));
  button.append(element('span', 'reaction-formula', item.formula), copy);
  button.addEventListener('click', () => {
    if (item === reaction) return;
    loadReaction(item);
    writeLocation();
  });
  return button;
}

const reactionButtons = REACTIONS.map(createReactionButton);
reactionNav.append(...reactionButtons);

function createRole(item) {
  const row = element('div', 'role');
  row.dataset.tone = item.tone;
  const dot = element('span', 'role-dot');
  dot.setAttribute('aria-hidden', 'true');
  const copy = element('div');
  const name = element('div', 'role-name', item.name);
  name.append(element('span', '', item.role));
  copy.append(name, element('p', '', item.detail));
  row.append(dot, copy);
  return row;
}

function createLedgerRow(item) {
  const row = element('div', 'ledger-row');
  row.dataset.tone = item.tone;
  const line = element('div', 'ledger-top');
  line.append(element('span', '', item.label), element('span', 'ledger-change', item.change));
  row.append(line, element('p', '', item.detail));
  return row;
}

function createSource(item) {
  const listItem = element('li');
  const link = element('a', '', item.label);
  link.href = item.url;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  listItem.append(link);
  return listItem;
}

function setSampleColor(id, color) {
  byId(id).style.setProperty('--sample', color);
}

function buildReactionDetails() {
  text('reaction-type', reaction.type);
  text('reaction-name', `${reaction.name} · ${reaction.formula}`);
  text('reaction-summary', reaction.summary);
  text('reaction-equation', reaction.equation);
  text('color-description', reaction.color.description);
  byId('roles').replaceChildren(...reaction.roles.map(createRole));
  byId('ledger').replaceChildren(...reaction.ledger.map(createLedgerRow));
  byId('sources').replaceChildren(...reaction.sources.map(createSource));
  setSampleColor('before-color', reaction.color.before);
  setSampleColor('after-color', reaction.color.after);
}

function buildElementKey() {
  const symbols = [...new Set(Object.values(reaction.atoms))].sort();
  const items = symbols.map(symbol => {
    const item = element('span', 'element');
    const dot = element('i');
    dot.style.setProperty('--element', ELEMENTS[symbol].color);
    dot.setAttribute('aria-hidden', 'true');
    item.append(dot, element('span', '', `${symbol} ${ELEMENTS[symbol].name}`));
    return item;
  });
  byId('element-key').replaceChildren(...items);
}

function loadReaction(item, requestedStep = 0) {
  stopPlayback();
  reaction = item;
  displayStep = -1;
  selectedAtom = null;
  reactionButtons.forEach((button, index) => {
    button.setAttribute('aria-pressed', String(REACTIONS[index] === reaction));
  });
  progress.max = String(reaction.steps.length);
  chapters.style.setProperty('--step-count', reaction.steps.length);
  chapterButtons = reaction.steps.map((step, index) => {
    const button = element('button', 'chapter');
    button.type = 'button';
    button.append(element('span', 'chapter-number', String(index + 1).padStart(2, '0')), element('span', '', step.title));
    button.addEventListener('click', () => seekChapter(index));
    return button;
  });
  chapters.replaceChildren(...chapterButtons);
  buildReactionDetails();
  buildElementKey();
  if (renderer) {
    try {
      renderer.load(reaction);
    } catch {
      turnOffWebGL();
    }
  }
  setPosition(requestedStep === 0 ? 0 : settledPosition(requestedStep));
}

function getStepIndex() {
  return Math.min(reaction.steps.length - 1, Math.floor(position));
}

function settledPosition(step) {
  return step === reaction.steps.length - 1 ? step + 1 : step + 1 - edge;
}

function setPosition(next) {
  position = Math.max(0, Math.min(reaction.steps.length, next));
  const stepIndex = getStepIndex();
  const fraction = position - stepIndex;
  if (stepIndex !== displayStep) showStep(stepIndex);
  progress.value = String(position);
  progress.style.setProperty('--progress', `${position * 100 / reaction.steps.length}%`);
  renderer?.render(stepIndex, fraction, { electron, labels, selectedAtom });
  showAtom(stepIndex);
}

function showStep(index) {
  displayStep = index;
  const step = reaction.steps[index];
  chapterButtons.forEach((button, stepIndex) => {
    if (index === stepIndex) button.setAttribute('aria-current', 'step');
    else button.removeAttribute('aria-current');
  });
  const stepText = `${index + 1} / ${reaction.steps.length}`;
  text('step-counter', stepText);
  progress.setAttribute('aria-valuetext', `${stepText} · ${step.title}`);
  text('step-title', step.title);
  text('step-caption', step.caption);
  text('step-detail', step.detail);
  text('step-equation', step.equation);
  const decolored = reaction.id === 'so2' ? index === 2 : index === reaction.steps.length - 1;
  byId('before-color').parentElement.dataset.active = String(!decolored);
  byId('after-color').parentElement.dataset.active = String(decolored);
}

function selectAtom(id) {
  selectedAtom = id;
  setPosition(position);
}

function showAtom(stepIndex) {
  const popover = byId('atom-popover');
  popover.hidden = !selectedAtom;
  if (!selectedAtom) return;
  const symbol = reaction.atoms[selectedAtom];
  const sameElement = Object.keys(reaction.atoms).filter(id => reaction.atoms[id] === symbol);
  const number = sameElement.indexOf(selectedAtom) + 1;
  const neighbors = reaction.steps[stepIndex].scene.bonds
    .filter(([a, b]) => a === selectedAtom || b === selectedAtom)
    .map(([a, b, order = 1]) => `${reaction.atoms[a === selectedAtom ? b : a]}${order === 1 ? '' : `（${order} 重键）`}`);
  const bonds = neighbors.length ? neighbors.join('、') : '无';
  text('atom-label', `${ELEMENTS[symbol].name} ${symbol}${number} · 步骤结束时成键 ${bonds}`);
}

function writeLocation() {
  const url = new URL(location.href);
  url.searchParams.set('r', reaction.id);
  url.searchParams.set('step', getStepIndex() + 1);
  history.replaceState(null, '', url);
}

function readLocation() {
  const params = new URLSearchParams(location.search);
  const requestedReaction = REACTIONS.find(item => item.id === params.get('r')) || REACTIONS[0];
  const requestedStep = Number(params.get('step')) - 1;
  const index = Number.isInteger(requestedStep) && requestedStep >= 0
    ? Math.min(requestedReaction.steps.length - 1, requestedStep) : 0;
  loadReaction(requestedReaction, index);
}

function syncPlay() {
  play.classList.toggle('playing', playing);
  play.setAttribute('aria-label', playing ? '暂停' : '播放');
  play.title = playing ? '暂停' : '播放';
}

function stopPlayback() {
  playing = false;
  cancelAnimationFrame(frames);
  syncPlay();
}

function startPlayback(limit = reaction.steps.length) {
  playing = true;
  playbackLimit = limit;
  lastTime = performance.now();
  syncPlay();
  frames = requestAnimationFrame(tick);
}

function tick(now) {
  const delta = Math.min(Math.max(0, now - lastTime), 100);
  const next = position + delta / 3150;
  lastTime = now;
  if (next >= playbackLimit) {
    setPosition(playbackLimit);
    stopPlayback();
    writeLocation();
    return;
  }
  const oldStep = getStepIndex();
  setPosition(next);
  if (getStepIndex() !== oldStep) writeLocation();
  frames = requestAnimationFrame(tick);
}

function togglePlayback() {
  if (playing) {
    stopPlayback();
    writeLocation();
    return;
  }
  if (position === reaction.steps.length) setPosition(0);
  startPlayback();
}

function seekChapter(index) {
  stopPlayback();
  const settled = settledPosition(index);
  if (index === 0 || motion.matches) setPosition(index === 0 ? 0 : settled);
  else {
    setPosition(index);
    startPlayback(settled);
  }
  writeLocation();
}

function adjustOverlay(button, next) {
  button.setAttribute('aria-pressed', String(next));
  setPosition(position);
}

byId('electron-toggle').addEventListener('click', event => {
  electron = !electron;
  adjustOverlay(event.currentTarget, electron);
});
byId('labels-toggle').addEventListener('click', event => {
  labels = !labels;
  adjustOverlay(event.currentTarget, labels);
});
byId('zoom-in').addEventListener('click', () => renderer?.zoom(1));
byId('zoom-out').addEventListener('click', () => renderer?.zoom(-1));
byId('reset-view').addEventListener('click', () => renderer?.reset());
byId('clear-atom').addEventListener('click', () => selectAtom(null));
play.addEventListener('click', togglePlayback);
byId('restart').addEventListener('click', () => seekChapter(0));
progress.addEventListener('input', () => {
  stopPlayback();
  setPosition(Number(progress.value));
});
progress.addEventListener('change', writeLocation);
document.querySelector('.guide-link').addEventListener('click', () => {
  byId('guide').open = true;
});
document.addEventListener('keydown', event => {
  if (event.code !== 'Space' || event.repeat || event.altKey || event.ctrlKey || event.metaKey
      || event.target.closest?.('input, button, a, summary, textarea, select, [contenteditable]')) return;
  event.preventDefault();
  togglePlayback();
});
window.addEventListener('popstate', readLocation);
readLocation();
