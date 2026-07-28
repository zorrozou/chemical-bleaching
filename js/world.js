// world.js — 3D 基础设施：舞台、原子/键构建、粒子、标签、缓动
import * as THREE from 'three';
import { OrbitControls } from '../assets/OrbitControls.js';

export { THREE };

/* ---------------- 元素表（CPK 配色） ---------------- */
export const EL = {
  H:  { c: 0xf5f7fa, r: 0.26, rs: 0.42, name: '氢' },
  C:  { c: 0x9aa5b1, r: 0.48, rs: 0.77, name: '碳' },
  N:  { c: 0x3f6cff, r: 0.50, rs: 0.75, name: '氮' },
  O:  { c: 0xff4136, r: 0.48, rs: 0.73, name: '氧' },
  Na: { c: 0xab5cf2, r: 0.70, rs: 1.02, name: '钠' },
  S:  { c: 0xf5d90a, r: 0.70, rs: 1.02, name: '硫' },
  Cl: { c: 0x1ff01f, r: 0.68, rs: 1.00, name: '氯' },
};

/* ---------------- 缓动 ---------------- */
export const clamp01 = t => Math.max(0, Math.min(1, t));
export const lerp = (a, b, t) => a + (b - a) * t;
export const easeInOut = t => { t = clamp01(t); return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; };
export const easeOut = t => 1 - Math.pow(1 - clamp01(t), 3);
export const smooth = t => { t = clamp01(t); return t * t * (3 - 2 * t); };
export const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
export const arr = v => [v.x, v.y, v.z];

/* ---------------- 舞台 ---------------- */
export class Stage {
  constructor(container) {
    this.container = container;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    container.appendChild(this.renderer.domElement);

    this.camera = new THREE.PerspectiveCamera(45, 1, 0.1, 200);
    this.camera.position.set(0, 2, 9);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.minDistance = 2.5;
    this.controls.maxDistance = 30;

    this.scene = null;
    this._tweens = [];
    this._fns = [];
    this._shake = { amp: 0, until: 0 };
    this._clock = new THREE.Clock();

    // 闪光 overlay
    this.flashEl = document.createElement('div');
    this.flashEl.style.cssText = 'position:absolute;inset:0;pointer-events:none;background:#fff;opacity:0;border-radius:inherit;z-index:5;';
    container.appendChild(this.flashEl);
    this._flash = { t0: 0, dur: 0, peak: 0 };

    this.controls.addEventListener('start', () => { this._tweens = []; });
    window.addEventListener('resize', () => this._resize());
    this._resize();
    this._loop();
  }

  _resize() {
    const w = this.container.clientWidth, h = this.container.clientHeight;
    if (!w || !h) return;
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  setScene(scene, camPos, camLook) {
    this.scene = scene;
    this._tweens = [];
    if (camPos) this.camera.position.set(...camPos);
    if (camLook) this.controls.target.set(...camLook);
    this.controls.update();
    this._resize();
  }

  tweenCamera(pos, look, dur = 1.4) {
    this._tweens = [{
      t: 0, dur,
      p0: this.camera.position.clone(), p1: V3(...pos),
      l0: this.controls.target.clone(), l1: V3(...look),
    }];
  }

  flash(peak = 0.5, dur = 0.45) { this._flash = { t0: performance.now(), dur: dur * 1000, peak }; }
  shake(amp = 0.06, dur = 0.5) { this._shake = { amp, until: performance.now() + dur * 1000 }; }
  onFrame(fn) { this._fns.push(fn); }

  _loop() {
    requestAnimationFrame(() => this._loop());
    const dt = Math.min(this._clock.getDelta(), 0.05);
    const absT = this._clock.elapsedTime;

    // camera tween
    if (this._tweens.length) {
      const tw = this._tweens[0];
      tw.t += dt;
      const p = easeInOut(tw.t / tw.dur);
      this.camera.position.lerpVectors(tw.p0, tw.p1, p);
      this.controls.target.lerpVectors(tw.l0, tw.l1, p);
      if (p >= 1) this._tweens.shift();
    }
    this.controls.update();

    // shake
    if (performance.now() < this._shake.until) {
      const a = this._shake.amp;
      this.camera.position.x += (Math.random() - 0.5) * a;
      this.camera.position.y += (Math.random() - 0.5) * a;
      this.camera.position.z += (Math.random() - 0.5) * a;
    }

    // flash
    if (this._flash.dur) {
      const e = performance.now() - this._flash.t0;
      const p = e / this._flash.dur;
      this.flashEl.style.opacity = p >= 1 ? 0 : (this._flash.peak * (1 - p)).toFixed(3);
      if (p >= 1) this._flash.dur = 0;
    }

    for (const fn of this._fns) fn(dt, absT);
    if (this.scene) this.renderer.render(this.scene, this.camera);
  }
}

/* ---------------- 灯光 ---------------- */
export function addLights(scene) {
  scene.add(new THREE.HemisphereLight(0x9fc4ff, 0x241a3f, 0.85));
  const key = new THREE.DirectionalLight(0xffffff, 1.6);
  key.position.set(6, 9, 7);
  scene.add(key);
  const rim = new THREE.PointLight(0x64b5f6, 60, 40);
  rim.position.set(-7, 4, -6);
  scene.add(rim);
  const fill = new THREE.PointLight(0xb39ddb, 30, 40);
  fill.position.set(6, -3, -4);
  scene.add(fill);
}

/* ---------------- 原子 ---------------- */
const sphereGeo = new THREE.SphereGeometry(1, 40, 28);

export function makeAtom(el, opts = {}) {
  const def = EL[el];
  const mat = new THREE.MeshStandardMaterial({
    color: def.c, roughness: 0.32, metalness: 0.08,
    emissive: opts.emissive ?? def.c, emissiveIntensity: opts.emissiveIntensity ?? 0.12,
    transparent: true,
  });
  const m = new THREE.Mesh(sphereGeo, mat);
  m.scale.setScalar(def.r);
  m.userData.el = el;
  m.userData.baseR = def.r;
  return m;
}

/* ---------------- 化学键（半色圆柱，支持单/双/三键） ---------------- */
const cylGeo = new THREE.CylinderGeometry(1, 1, 1, 14, 1, true);
const UP = new THREE.Vector3(0, 1, 0);

export class Bond {
  constructor(order = 1) {
    this.group = new THREE.Group();
    this.order = order;
    this.halves = [];
    const n = order;
    for (let k = 0; k < n * 2; k++) {
      const mat = new THREE.MeshStandardMaterial({ color: 0xcfd8e3, roughness: 0.4, metalness: 0.1, transparent: true });
      const mesh = new THREE.Mesh(cylGeo, mat);
      this.group.add(mesh);
      this.halves.push(mesh);
    }
    this._offsets = [];
    const off = order === 1 ? [0] : order === 2 ? [-0.11, 0.11] : [-0.15, 0, 0.15];
    this._offsets = off;
  }

  setColors(elA, elB) {
    const n = this.order;
    const cA = new THREE.Color(EL[elA].c).lerp(new THREE.Color(0xffffff), 0.45);
    const cB = new THREE.Color(EL[elB].c).lerp(new THREE.Color(0xffffff), 0.45);
    for (let k = 0; k < n; k++) {
      this.halves[k * 2].material.color.copy(cA);
      this.halves[k * 2 + 1].material.color.copy(cB);
    }
  }

  set(a, b, radius = 0.075) {
    // a, b: Vector3（世界/组内坐标一致）
    const dir = new THREE.Vector3().subVectors(b, a);
    const len = dir.length();
    if (len < 1e-6) return;
    dir.normalize();
    // 垂直偏移方向
    let perp = new THREE.Vector3(1, 0, 0);
    if (Math.abs(dir.x) > 0.9) perp.set(0, 0, 1);
    perp.cross(dir).normalize();
    const quat = new THREE.Quaternion().setFromUnitVectors(UP, dir);
    const n = this.order;
    for (let k = 0; k < n; k++) {
      const offset = perp.clone().multiplyScalar(this._offsets[k]);
      const midA = new THREE.Vector3().lerpVectors(a, b, 0.25).add(offset);
      const midB = new THREE.Vector3().lerpVectors(a, b, 0.75).add(offset);
      for (const [mesh, mid] of [[this.halves[k * 2], midA], [this.halves[k * 2 + 1], midB]]) {
        mesh.position.copy(mid);
        mesh.quaternion.copy(quat);
        mesh.scale.set(radius, len / 2, radius);
      }
    }
  }

  setVisible(v) { this.group.visible = v; }
  setOpacity(o) { this.halves.forEach(h => { h.material.opacity = o; }); }
  setScaleXZ(s) { this.group.children.forEach(c => { c.scale.x = c.scale.z = s; }); }
}

/* ---------------- 分子系统（扁平原子池 + 逻辑分子） ---------------- */
export class MolSystem {
  constructor(scene) {
    this.group = new THREE.Group();
    scene.add(this.group);
    this.atoms = [];
    this.bonds = [];
  }
  addAtom(el, pos, opts = {}) {
    const m = makeAtom(el, opts);
    m.position.set(...pos);
    m.userData.r0 = m.scale.x;
    this.group.add(m);
    this.atoms.push(m);
    if (opts.label) {
      const l = makeLabel(opts.label, { color: opts.labelColor || '#9fd8ff', size: opts.labelSize || 0.5 });
      l.position.set(pos[0], pos[1] + m.userData.r0 + 0.55, pos[2]);
      this.group.add(l);
      m.userData.label = l;
    }
    return this.atoms.length - 1;
  }
  addBond(i, j, order = 1) {
    const b = new Bond(order);
    b.setColors(this.atoms[i].userData.el, this.atoms[j].userData.el);
    b.set(this.atoms[i].position, this.atoms[j].position);
    this.group.add(b.group);
    const rec = { bond: b, i, j, rv: true, ro: 1, sv: true };
    this.bonds.push(rec);
    return this.bonds.length - 1;
  }
  _applyBond(rec) {
    rec.bond.group.visible = rec.rv && rec.sv;
    rec.bond.setOpacity(rec.ro);
  }
  refreshBond(idx) {
    const B = this.bonds[idx];
    B.bond.set(this.atoms[B.i].position, this.atoms[B.j].position);
  }
  refreshAll() { this.bonds.forEach((_, k) => this.refreshBond(k)); }
  bondVisible(k, v, opacity = 1) {
    const rec = this.bonds[k];
    rec.rv = v; rec.ro = opacity;
    this._applyBond(rec);
  }
  bondOpacity(k, o) {
    const rec = this.bonds[k];
    rec.ro = o;
    this._applyBond(rec);
  }
  setStyle(mode) {
    // stick: 显示键，原子用球棍半径；space: 隐藏键，原子用范德华半径
    for (const a of this.atoms) {
      const def = EL[a.userData.el];
      a.userData.targetR = mode === 'space' ? def.rs : def.r;
    }
    for (const rec of this.bonds) {
      rec.sv = (mode !== 'space');
      this._applyBond(rec);
    }
  }
  tickStyle(dt) {
    for (const a of this.atoms) {
      if (a.userData.targetR !== undefined) {
        const cur = a.scale.x, tgt = a.userData.targetR * (a.userData.r0 / EL[a.userData.el].r);
        const nv = lerp(cur, tgt, Math.min(1, dt * 8));
        a.scale.setScalar(nv);
      }
    }
  }
}

/* ---------------- 发光精灵 ---------------- */
let _glowTex = null;
function glowTexture() {
  if (_glowTex) return _glowTex;
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.35, 'rgba(255,255,255,0.45)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, 128, 128);
  _glowTex = new THREE.CanvasTexture(c);
  return _glowTex;
}

export function makeGlow(color = '#ffffff', size = 1.5, opacity = 0.8) {
  const mat = new THREE.SpriteMaterial({
    map: glowTexture(), color, transparent: true, opacity,
    blending: THREE.AdditiveBlending, depthWrite: false,
  });
  const s = new THREE.Sprite(mat);
  s.scale.setScalar(size);
  return s;
}

/* ---------------- 文字标签精灵 ---------------- */
export function makeLabel(text, { color = '#cfe6ff', size = 0.6, bg = 'rgba(8,14,30,0.55)' } = {}) {
  const c = document.createElement('canvas');
  const ctx = c.getContext('2d');
  const fs = 44;
  ctx.font = `600 ${fs}px 'PingFang SC', 'Microsoft YaHei', sans-serif`;
  const w = Math.ceil(ctx.measureText(text).width) + 36;
  c.width = w; c.height = 72;
  const ctx2 = c.getContext('2d');
  ctx2.fillStyle = bg;
  const r = 20;
  ctx2.beginPath();
  ctx2.roundRect(2, 2, c.width - 4, c.height - 4, r);
  ctx2.fill();
  ctx2.font = `600 ${fs}px 'PingFang SC', 'Microsoft YaHei', sans-serif`;
  ctx2.fillStyle = color;
  ctx2.textAlign = 'center'; ctx2.textBaseline = 'middle';
  ctx2.fillText(text, c.width / 2, c.height / 2 + 2);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false });
  const s = new THREE.Sprite(mat);
  const h = size;
  s.scale.set(h * c.width / c.height, h, 1);
  return s;
}

/* ---------------- 粒子系统 ---------------- */
export class Particles {
  constructor(scene, { color = 0xffffff, size = 0.09, max = 800, blending = THREE.AdditiveBlending } = {}) {
    this.max = max;
    this.pos = new Float32Array(max * 3);
    this.col = new Float32Array(max * 3);
    this.vel = [];
    this.life = new Float32Array(max);
    this.life0 = new Float32Array(max);
    this.baseColor = new THREE.Color(color);
    for (let i = 0; i < max; i++) { this.pos[i * 3 + 1] = 9999; this.vel.push(new THREE.Vector3()); }
    this.cursor = 0;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(this.col, 3));
    this.mat = new THREE.PointsMaterial({
      size, vertexColors: true, transparent: true, opacity: 0.9,
      blending, depthWrite: false, sizeAttenuation: true,
    });
    this.points = new THREE.Points(geo, this.mat);
    this.points.frustumCulled = false;
    scene.add(this.points);
    this.gravity = new THREE.Vector3(0, 0, 0);
    this.drag = 1;
  }
  emitOne(p, v, life) {
    const i = this.cursor; this.cursor = (this.cursor + 1) % this.max;
    this.pos[i * 3] = p.x; this.pos[i * 3 + 1] = p.y; this.pos[i * 3 + 2] = p.z;
    this.vel[i].copy(v);
    this.life[i] = life; this.life0[i] = life;
  }
  burst(center, n, speed = 1.5, life = 0.8, spread = 0.2) {
    for (let k = 0; k < n; k++) {
      const dir = new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize();
      const p = center.clone().add(dir.clone().multiplyScalar(Math.random() * spread));
      const v = dir.multiplyScalar(speed * (0.4 + Math.random() * 0.8));
      this.emitOne(p, v, life * (0.6 + Math.random() * 0.8));
    }
  }
  update(dt) {
    for (let i = 0; i < this.max; i++) {
      if (this.life[i] <= 0) continue;
      this.life[i] -= dt;
      if (this.life[i] <= 0) { this.pos[i * 3 + 1] = 9999; this.col[i * 3] = this.col[i * 3 + 1] = this.col[i * 3 + 2] = 0; continue; }
      this.vel[i].addScaledVector(this.gravity, dt);
      this.vel[i].multiplyScalar(Math.pow(this.drag, dt * 60));
      this.pos[i * 3] += this.vel[i].x * dt;
      this.pos[i * 3 + 1] += this.vel[i].y * dt;
      this.pos[i * 3 + 2] += this.vel[i].z * dt;
      const f = this.life[i] / this.life0[i];
      this.col[i * 3] = this.baseColor.r * f;
      this.col[i * 3 + 1] = this.baseColor.g * f;
      this.col[i * 3 + 2] = this.baseColor.b * f;
    }
    this.points.geometry.attributes.position.needsUpdate = true;
    this.points.geometry.attributes.color.needsUpdate = true;
  }
  clear() {
    this.life.fill(0);
    for (let i = 0; i < this.max; i++) { this.pos[i * 3 + 1] = 9999; this.col[i * 3] = this.col[i * 3 + 1] = this.col[i * 3 + 2] = 0; }
  }
}

/* ---------------- 场景底板 ---------------- */
export function makeFloor(radius = 14) {
  const g = new THREE.Group();
  const disc = new THREE.Mesh(
    new THREE.CircleGeometry(radius, 64),
    new THREE.MeshStandardMaterial({ color: 0x0d1526, roughness: 0.85, metalness: 0.2, transparent: true, opacity: 0.9 })
  );
  disc.rotation.x = -Math.PI / 2;
  g.add(disc);
  const grid = new THREE.PolarGridHelper(radius, 12, 8, 64, 0x2a4a7c, 0x1a2c4c);
  grid.material.transparent = true;
  grid.material.opacity = 0.35;
  grid.position.y = 0.01;
  g.add(grid);
  return g;
}
