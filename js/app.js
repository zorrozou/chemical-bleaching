// app.js — 时间轴引擎 + UI 编排
import * as W from './world.js';
import { REACTIONS, MOL_BUILDERS } from './reactions.js';
import { buildMacro, buildAtomic } from './scenes.js';

/* ---------- DOM ---------- */
const $ = s => document.querySelector(s);
const stageEl = $('#stage3d');
const tabsEl = $('#reaction-tabs');
const pillsEl = $('#scene-pills');
const captionLabel = $('#step-label');
const captionDesc = $('#step-desc');
const eqEl = $('#equation-display');
const condEl = $('#conditions-area');
const explEl = $('#explanation-text');
const prodEl = $('#products-area');
const consEl = $('#conservation-area');
const playBtn = $('#play-btn');
const replayBtn = $('#replay-btn');
const slider = $('#time-slider');
const timeLbl = $('#time-label');
const speedSel = $('#speed-sel');
const styleToggle = $('#style-toggle');
const heatBtn = $('#heat-btn');
const atomicPanel = $('#atomic-panel');
const atomicNote = $('#atomic-note');
const atomicBadge = $('#atomic-badge');
const elLegend = $('#el-legend');
const stepDots = $('#step-dots');

/* ---------- 状态 ---------- */
const stage = new W.Stage(stageEl);
let reactionIdx = 0;
let sceneType = 'mol'; // 'macro' | 'mol' | 'atomic'
let cache = {}; // 每个反应的三种场景 ctx
let ctx = null; // 当前场景 ctx
let t = 0, playing = false, speed = 1;
let lastStepIdx = -1, lastLocalP = 0;
let gateReleased = false, gateClamped = false;
let seeking = false;

const R = () => REACTIONS[reactionIdx];
const stepStarts = () => {
  const arr = []; let acc = 0;
  for (const s of R().steps) { arr.push(acc); acc += s.dur; }
  return arr;
};
const total = () => R().steps.reduce((a, s) => a + s.dur, 0);

/* ---------- 场景构建 ---------- */
function getCtx(type) {
  cache[type] = cache[type] ||
    (type === 'mol' ? MOL_BUILDERS[R().id]() :
     type === 'macro' ? buildMacro(R().id) :
     buildAtomic(R().id, atomicBadge));
  return cache[type];
}

function activateScene(type, keepProgress = true) {
  const norm = total() ? t / total() : 0;
  sceneType = type;
  ctx = getCtx(type);
  const steps = R().steps;
  let camPos, camLook;
  if (type === 'mol') {
    // 找当前步骤的相机
    const idx = stepIdxAt(norm * total());
    camPos = steps[idx].cam.pos; camLook = steps[idx].cam.look;
  } else {
    camPos = ctx.cam.pos; camLook = ctx.cam.look;
  }
  stage.setScene(ctx.scene, camPos, camLook);
  lastStepIdx = -1;
  if (keepProgress) { t = norm * total(); } else { t = 0; }
  gateReleased = false; gateClamped = false;
  applyFrame(0, 0, true);
  pillsEl.querySelectorAll('.pill').forEach(p => p.classList.toggle('active', p.dataset.scene === type));
  styleToggle.style.display = type === 'mol' ? 'flex' : 'none';
  elLegend.style.display = type === 'mol' ? 'flex' : 'none';
  atomicPanel.style.display = type === 'atomic' ? 'block' : 'none';
}

function stepIdxAt(time) {
  const starts = stepStarts();
  for (let i = starts.length - 1; i >= 0; i--) if (time >= starts[i] - 1e-6) return i;
  return 0;
}

/* ---------- 帧推进 ---------- */
function applyFrame(dt, absT, forceCam = false) {
  const steps = R().steps;
  const starts = stepStarts();
  let idx = stepIdxAt(t);
  const localP = steps[idx].dur > 0 ? W.clamp01((t - starts[idx]) / steps[idx].dur) : 1;

  // gated 步骤：播放到门口暂停
  const step = steps[idx];
  if (step.gated && playing && !gateReleased && localP < 0.999) {
    t = starts[idx];
    playing = false;
    gateClamped = true;
    playBtn.textContent = '▶';
    heatBtn.style.display = 'inline-flex';
    return applyFrame(0, absT, forceCam);
  }

  const ctxLive = { playing, prevP: lastStepIdx === idx ? lastLocalP : 0, dt, absT, stage, activeIdx: idx };
  const ctxIdle = { playing: false, prevP: 0, dt: 0, absT, stage, activeIdx: idx };
  for (let i = 0; i < steps.length; i++) {
    const h = ctx.handlers[i];
    if (!h) continue;
    if (i < idx) h.update(1, ctxIdle);
    else if (i === idx) h.update(localP, ctxLive);
    else h.update(0, ctxIdle);
  }
  if (ctx.sys) ctx.sys.refreshAll();

  // 相机（分子场景跟随步骤）
  if (sceneType === 'mol' && (idx !== lastStepIdx || forceCam)) {
    const c = steps[idx].cam;
    if (playing && !forceCam) stage.tweenCamera(c.pos, c.look, 1.8);
    else { stage.camera.position.set(...c.pos); stage.controls.target.set(...c.look); }
  }

  // UI
  if (idx !== lastStepIdx || forceCam) {
    captionLabel.textContent = steps[idx].label;
    captionDesc.textContent = steps[idx].desc;
    eqEl.querySelectorAll('.eq-seg').forEach((el, k) => {
      el.classList.toggle('hl', steps[idx].eq.includes(k));
    });
    stepDots.querySelectorAll('.dot').forEach((d, k) => {
      d.classList.toggle('active', k === idx);
      d.classList.toggle('done', k < idx);
    });
  }

  lastStepIdx = idx;
  lastLocalP = localP;

  if (!seeking) slider.value = String(Math.round((t / total()) * 1000));
  timeLbl.textContent = `${t.toFixed(1)}s / ${total().toFixed(1)}s`;
  playBtn.textContent = playing ? '⏸' : '▶';

  // 播完
  if (playing && t >= total() - 1e-3) {
    playing = false;
    playBtn.textContent = '▶';
  }
}

stage.onFrame((dt, absT) => {
  if (playing) {
    t += dt * speed;
    if (t > total()) t = total();
  }
  applyFrame(dt, absT);
  if (ctx && ctx.tick) ctx.tick(dt, absT, playing);
});

/* ---------- UI 渲染 ---------- */
function renderReaction() {
  const r = R();
  // tabs
  tabsEl.querySelectorAll('.tab-btn').forEach((b, i) => b.classList.toggle('active', i === reactionIdx));
  // 方程式（分段）
  eqEl.innerHTML = r.equation.map((seg, i) =>
    `<div class="eq-seg" data-k="${i}">${seg}</div>`).join('');
  condEl.innerHTML = r.conditions.map(c => `<span class="condition-tag ${c.cls}">${c.label}</span>`).join('');
  explEl.innerHTML = r.explanation;
  prodEl.innerHTML = r.products.map(p => `
    <div class="product-card"><div class="formula">${p.formula}</div><div class="name">${p.name}</div></div>`).join('');
  consEl.innerHTML = r.conservation.map(([el, a, b]) => `
    <div class="cons-chip"><span class="el-dot" style="background:#${(W.EL[el]?.c ?? 0x888888).toString(16).padStart(6, '0')}"></span>${el}<span class="cons-num">${a} → ${b}</span><span class="cons-ok">✓</span></div>`).join('');
  atomicNote.innerHTML = r.atomicNote;
  atomicBadge.textContent = r.atomicBadge[0];
  atomicBadge.parentElement.classList.remove('on');
  stepDots.innerHTML = r.steps.map(() => '<span class="dot"></span>').join('');
  heatBtn.style.display = 'none';
}

function switchReaction(i) {
  reactionIdx = i;
  cache = {}; // 释放旧场景（GC）
  t = 0; playing = false; gateReleased = false; gateClamped = false;
  renderReaction();
  activateScene(sceneType, false);
  playing = !FREEZE;
}

/* ---------- 事件 ---------- */
tabsEl.querySelectorAll('.tab-btn').forEach(b => {
  b.addEventListener('click', () => switchReaction(Number(b.dataset.idx)));
});
pillsEl.querySelectorAll('.pill').forEach(p => {
  p.addEventListener('click', () => activateScene(p.dataset.scene, true));
});
playBtn.addEventListener('click', () => {
  if (t >= total() - 1e-3) { t = 0; gateReleased = false; }
  playing = !playing;
});
replayBtn.addEventListener('click', () => {
  t = 0; gateReleased = false; gateClamped = false;
  heatBtn.style.display = 'none';
  playing = true;
});
slider.addEventListener('pointerdown', () => { seeking = true; });
slider.addEventListener('pointerup', () => { seeking = false; });
slider.addEventListener('input', () => {
  t = (Number(slider.value) / 1000) * total();
  const steps = R().steps;
  const idx = stepIdxAt(t);
  if (!steps[idx].gated) { /* ok */ }
  gateReleased = false; gateClamped = false;
  heatBtn.style.display = 'none';
  lastStepIdx = -1;
  applyFrame(0, 0, true);
});
speedSel.addEventListener('change', () => { speed = Number(speedSel.value); });
styleToggle.querySelectorAll('.pill').forEach(p => {
  p.addEventListener('click', () => {
    styleToggle.querySelectorAll('.pill').forEach(x => x.classList.toggle('active', x === p));
    if (ctx.setStyle) ctx.setStyle(p.dataset.style);
  });
});
heatBtn.addEventListener('click', () => {
  gateReleased = true; gateClamped = false;
  heatBtn.style.display = 'none';
  playing = true;
});

/* ---------- 元素图例 ---------- */
elLegend.innerHTML = Object.entries(W.EL).map(([k, v]) =>
  `<span class="legend-chip"><span class="el-dot" style="background:#${v.c.toString(16).padStart(6, '0')}"></span>${k} ${v.name}</span>`).join('');

/* ---------- 背景粒子（沿用 v1） ---------- */
(function bg() {
  const c = $('#bg-canvas'); const g = c.getContext('2d');
  let ps = [];
  const resize = () => { c.width = innerWidth; c.height = innerHeight; };
  const init = () => {
    ps = [];
    for (let i = 0; i < 50; i++) ps.push({
      x: Math.random() * c.width, y: Math.random() * c.height,
      r: Math.random() * 2 + 0.5,
      dx: (Math.random() - 0.5) * 0.25, dy: (Math.random() - 0.5) * 0.25,
      a: Math.random() * 0.35 + 0.08,
      color: ['#64b5f6', '#81d4fa', '#b39ddb', '#f48fb1', '#a5d6a7'][Math.floor(Math.random() * 5)],
    });
  };
  resize(); init();
  addEventListener('resize', () => { resize(); init(); });
  (function loop() {
    g.clearRect(0, 0, c.width, c.height);
    for (const p of ps) {
      g.beginPath(); g.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      g.fillStyle = p.color; g.globalAlpha = p.a; g.fill();
      p.x += p.dx; p.y += p.dy;
      if (p.x < 0) p.x = c.width; if (p.x > c.width) p.x = 0;
      if (p.y < 0) p.y = c.height; if (p.y > c.height) p.y = 0;
    }
    g.globalAlpha = 1;
    requestAnimationFrame(loop);
  })();
})();

/* ---------- 启动（支持 ?r=&scene=&t=&freeze=1 调试） ---------- */
const qs = new URLSearchParams(location.search);
const FREEZE = qs.get('freeze') === '1';
const r0 = Number(qs.get('r') ?? 0);
const scene0 = qs.get('scene') || 'mol';
const t0 = Number(qs.get('t') ?? 0);

reactionIdx = Math.max(0, Math.min(REACTIONS.length - 1, r0));
renderReaction();
activateScene(['macro', 'mol', 'atomic'].includes(scene0) ? scene0 : 'mol', false);
if (t0 > 0) { t = Math.min(t0, total()); lastStepIdx = -1; applyFrame(0, 0, true); }
playing = !FREEZE;

// 暴露调试句柄
window.__app = { stage, get ctx() { return ctx; }, seek: v => { t = v; lastStepIdx = -1; applyFrame(0, 0, true); } };
