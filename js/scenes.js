// scenes.js — 宏观烧杯场景（MacroRig）与原子/电子场景（AtomicRig）
import * as W from './world.js';

const { THREE, clamp01, lerp, easeInOut, easeOut, smooth } = W;
const win = (p, a, b) => smooth(clamp01((p - a) / (b - a)));

/* ==================== 宏观烧杯 ==================== */
export class MacroRig {
  constructor(scene, cfg) {
    this.cfg = cfg;
    this.group = new THREE.Group();
    scene.add(this.group);

    // 台面
    this.group.add(W.makeFloor(9));

    // 玻璃烧杯
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: 0x9fc4ff, transparent: true, opacity: 0.16, roughness: 0.06,
      metalness: 0, side: THREE.DoubleSide, depthWrite: false,
    });
    const glass = new THREE.Mesh(new THREE.CylinderGeometry(1.08, 0.96, 2.35, 48, 1, true), glassMat);
    glass.position.y = 1.25;
    const bottom = new THREE.Mesh(new THREE.CircleGeometry(0.96, 48), glassMat);
    bottom.rotation.x = -Math.PI / 2; bottom.position.y = 0.08;
    const rim = new THREE.Mesh(new THREE.TorusGeometry(1.08, 0.035, 10, 48),
      new THREE.MeshStandardMaterial({ color: 0x7fb2e8, transparent: true, opacity: 0.5, roughness: 0.3 }));
    rim.rotation.x = Math.PI / 2; rim.position.y = 2.42;
    this.group.add(glass, bottom, rim);

    // 液体
    this.liquidLevel = 0;
    this.liquidMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(cfg.color0), transparent: true, opacity: 0.85,
      roughness: 0.15, emissive: new THREE.Color(cfg.color0), emissiveIntensity: 0.3,
    });
    this.liquid = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.85, 1, 40), this.liquidMat);
    this.liquid.visible = false;
    this.group.add(this.liquid);
    this._c0 = new THREE.Color(cfg.color0);
    this._c1 = new THREE.Color(cfg.color0);

    // 有色布条
    this.clothMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(cfg.clothColor || '#cc3366'), roughness: 0.7,
      emissive: new THREE.Color(cfg.clothColor || '#cc3366'), emissiveIntensity: 0.25,
    });
    this.cloth = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.5, 0.05), this.clothMat);
    this.cloth.position.set(0.15, 0.55, 0.2);
    this.cloth.rotation.set(0.15, 0.4, 0.08);
    this.cloth.visible = false;
    this.group.add(this.cloth);
    this._clothC0 = new THREE.Color(cfg.clothColor || '#cc3366');
    this._clothC1 = new THREE.Color('#dfe4ec');

    // 滴管 ×2
    this.droppers = [];
    const mkDropper = (x, label, color) => {
      const g = new THREE.Group();
      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 1.15, 20),
        new THREE.MeshPhysicalMaterial({ color: 0xbfd8f5, transparent: true, opacity: 0.35, roughness: 0.1 }));
      const fluid = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.75, 16),
        new THREE.MeshStandardMaterial({ color, transparent: true, opacity: 0.85, emissive: color, emissiveIntensity: 0.3 }));
      fluid.position.y = -0.1;
      const tip = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.28, 14),
        new THREE.MeshStandardMaterial({ color: 0x8fa8c8, roughness: 0.4 }));
      tip.position.y = -0.7; tip.rotation.x = Math.PI;
      const lbl = W.makeLabel(label, { size: 0.5, color: '#cfe6ff' });
      lbl.position.y = 0.82;
      g.add(body, fluid, tip, lbl);
      g.position.set(x, 3.3, 0);
      g.rotation.z = x > 0 ? -0.42 : 0.42;
      this.group.add(g);
      this.droppers.push({ g, tipLocal: new THREE.Vector3(x > 0 ? 0.28 : -0.28, -0.85, 0) });
      return g;
    };
    mkDropper(-2.1, cfg.r1Label, cfg.r1Color);
    mkDropper(2.1, cfg.r2Label, cfg.r2Color);

    // 酒精灯
    this.burner = new THREE.Group();
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.38, 0.3, 24),
      new THREE.MeshStandardMaterial({ color: 0x546a8a, roughness: 0.5, metalness: 0.4 }));
    base.position.y = -0.28;
    this.flame = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.66, 20),
      new THREE.MeshBasicMaterial({ color: 0xff8a3c, transparent: true, opacity: 0.85 }));
    this.flame.position.y = 0.18;
    const flameCore = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.4, 16),
      new THREE.MeshBasicMaterial({ color: 0xffe08a, transparent: true, opacity: 0.95 }));
    flameCore.position.y = 0.12;
    this.flameGlow = W.makeGlow('#ff8a3c', 2.2, 0.8);
    this.flameGlow.position.y = 0.25;
    this.heatLight = new THREE.PointLight(0xff8a3c, 0, 12);
    this.heatLight.position.y = 0.6;
    this.burner.add(base, this.flame, flameCore, this.flameGlow, this.heatLight);
    this.burner.position.set(0, -0.15, 0);
    this.burner.scale.setScalar(0.001);
    this.group.add(this.burner);
    this.heatOn = 0;

    // 反应内光
    this.reactLight = new THREE.PointLight(new THREE.Color(cfg.color0), 0, 10);
    this.reactLight.position.set(0, 1.0, 0);
    this.group.add(this.reactLight);

    // 粒子：滴落 / 气泡 / 蒸汽
    this.dropSys = new W.Particles(scene, { color: 0xbfe3ff, size: 0.06, max: 300 });
    this.bubbleSys = new W.Particles(scene, { color: 0xd8f4ff, size: 0.075, max: 600 });
    this.steamSys = new W.Particles(scene, { color: 0xcfd8e8, size: 0.16, max: 300 });

    this.pourAmount = 0;
    this.bubbleRate = 0;
    this.steamRate = 0;
    this._pourAcc = 0; this._bubAcc = 0; this._steamAcc = 0;
  }

  setLevel(p) {
    this.liquidLevel = clamp01(p);
    const h = Math.max(0.001, this.liquidLevel * 1.65);
    this.liquid.visible = this.liquidLevel > 0.02;
    this.cloth.visible = this.liquidLevel > 0.25;
    this.liquid.scale.y = h;
    this.liquid.position.y = 0.09 + h / 2;
  }
  liquidTop() { return 0.09 + this.liquidLevel * 1.65; }

  mixLiquid(hex, p) {
    this._c1.set(hex);
    this.liquidMat.color.lerpColors(this._c0, this._c1, clamp01(p));
    this.liquidMat.emissive.copy(this.liquidMat.color);
  }
  setBaseColor(hex) { this._c0.set(hex); this._c1.set(hex); this.mixLiquid(hex, 1); }

  fadeCloth(p) {
    this.clothMat.color.lerpColors(this._clothC0, this._clothC1, clamp01(p));
    this.clothMat.emissive.copy(this.clothMat.color);
    this.clothMat.emissiveIntensity = 0.25 * (1 - clamp01(p));
  }

  setHeat(p) {
    this.heatOn = clamp01(p);
    const s = Math.max(0.001, this.heatOn);
    this.burner.scale.setScalar(s);
  }

  pulseLight(p, color) {
    if (color) this.reactLight.color.set(color);
    this.reactLight.intensity = 26 * Math.sin(clamp01(p) * Math.PI);
  }

  tick(dt, absT, playing) {
    // 滴落
    if (playing && this.pourAmount > 0 && this.pourAmount < 0.85) {
      this._pourAcc += dt * 26;
      while (this._pourAcc > 1) {
        this._pourAcc -= 1;
        for (const d of this.droppers) {
          const tip = d.tipLocal.clone().add(d.g.position);
          this.dropSys.emitOne(
            new THREE.Vector3(tip.x + (Math.random() - 0.5) * 0.08, tip.y, tip.z + (Math.random() - 0.5) * 0.08),
            new THREE.Vector3(0, -2.2 - Math.random(), 0), 0.75);
        }
      }
    }
    // 气泡
    if (this.bubbleRate > 0 && this.liquidLevel > 0.1) {
      this._bubAcc += dt * this.bubbleRate;
      while (this._bubAcc > 1) {
        this._bubAcc -= 1;
        const a = Math.random() * Math.PI * 2, r = Math.random() * 0.65;
        const vy = 1.0 + Math.random() * 0.6;
        const top = this.liquidTop();
        this.bubbleSys.emitOne(
          new THREE.Vector3(Math.cos(a) * r, 0.15, Math.sin(a) * r),
          new THREE.Vector3((Math.random() - 0.5) * 0.15, vy, (Math.random() - 0.5) * 0.15),
          Math.max(0.15, (top - 0.15) / vy));
      }
    }
    // 蒸汽
    if (this.steamRate > 0 && this.liquidLevel > 0.1) {
      this._steamAcc += dt * this.steamRate;
      while (this._steamAcc > 1) {
        this._steamAcc -= 1;
        const a = Math.random() * Math.PI * 2, r = Math.random() * 0.6;
        this.steamSys.emitOne(
          new THREE.Vector3(Math.cos(a) * r, this.liquidTop() + 0.05, Math.sin(a) * r),
          new THREE.Vector3((Math.random() - 0.5) * 0.3, 0.7 + Math.random() * 0.5, (Math.random() - 0.5) * 0.3),
          1.4);
      }
    }
    // 火焰闪烁
    if (this.heatOn > 0) {
      const f = 0.9 + Math.sin(absT * 26) * 0.08 + Math.random() * 0.05;
      this.flame.scale.set(f, 1 + Math.sin(absT * 31) * 0.12, f);
      this.heatLight.intensity = this.heatOn * 30 * (0.9 + Math.random() * 0.2);
      this.flameGlow.material.opacity = this.heatOn * 0.75;
    }
    this.dropSys.update(dt);
    this.bubbleSys.update(dt);
    this.steamSys.update(dt);
  }
}

const MACRO_CFG = {
  naclo: {
    color0: '#2f86b8', r1Label: 'NaClO 溶液', r1Color: '#1a9ed4', r2Label: 'H₂O', r2Color: '#2a5580',
    clothColor: '#cc3366', result: '#7fd8b8',
  },
  h2o2: {
    color0: '#8c6fd4', r1Label: 'H₂O₂ 溶液', r1Color: '#8c6fd4', r2Label: '色素溶液', r2Color: '#c04040',
    clothColor: '#c04040', result: '#cfc4ee',
  },
  so2: {
    color0: '#cc3366', r1Label: 'SO₂ 水溶液', r1Color: '#d4aa30', r2Label: '品红溶液', r2Color: '#cc3366',
    clothColor: '#cc3366', result: '#e8ecf2',
  },
  na2o2: {
    color0: '#e8975a', r1Label: 'Na₂O₂ 悬浊液', r1Color: '#e87020', r2Label: 'H₂O', r2Color: '#2a5580',
    clothColor: '#cc3366', result: '#ffe4b0',
  },
};

export function buildMacro(id) {
  const cfg = MACRO_CFG[id];
  const scene = new THREE.Scene();
  W.addLights(scene);
  const rig = new MacroRig(scene, cfg);
  const cam = { pos: [0, 3.2, 8.2], look: [0, 1.2, 0] };
  let handlers;

  const pourStep = {
    update(p, ctx) {
      rig.pourAmount = p;
      rig.setLevel(win(p, 0.1, 0.85));
      rig.bubbleRate = 0; rig.steamRate = 0;
      if (ctx.playing && ctx.prevP < 0.5 && p >= 0.5) { /* nothing */ }
    },
  };
  const calmStep = {
    update() { rig.bubbleRate = 2; rig.steamRate = 0; rig.pulseLight(0); },
  };

  if (id === 'naclo') {
    handlers = [
      pourStep,
      { update(p) { rig.bubbleRate = 6; } },
      { update(p) { rig.bubbleRate = 10; rig.pulseLight(p, '#88eecc'); } },
      { update(p, ctx) { rig.bubbleRate = 8; rig.mixLiquid(cfg.result, win(p, 0.2, 0.9)); rig.fadeCloth(win(p, 0.25, 0.9)); if (ctx.playing && ctx.prevP < 0.25 && p >= 0.25) ctx.stage.flash(0.12, 0.3); } },
      calmStep,
    ];
  } else if (id === 'h2o2') {
    handlers = [
      pourStep,
      { update(p) { rig.bubbleRate = 8; rig.pulseLight(p, '#b39ddb'); } },
      { update(p, ctx) { rig.bubbleRate = 7; rig.mixLiquid(cfg.result, win(p, 0.2, 0.9)); rig.fadeCloth(win(p, 0.25, 0.9)); if (ctx.playing && ctx.prevP < 0.25 && p >= 0.25) ctx.stage.flash(0.12, 0.3); } },
      calmStep,
    ];
  } else if (id === 'so2') {
    handlers = [
      pourStep,
      { update(p) { rig.bubbleRate = 3; rig.mixLiquid(cfg.result, win(p, 0.25, 0.95)); rig.fadeCloth(win(p, 0.3, 0.95)); } },
      { update() { rig.bubbleRate = 1; } },
      { // 加热复色
        update(p, ctx) {
          rig.setHeat(win(p, 0.05, 0.35));
          rig.steamRate = win(p, 0.2, 0.5) * 14;
          rig.bubbleRate = win(p, 0.2, 0.5) * 10;
          const restore = win(p, 0.35, 0.9);
          rig.mixLiquid('#cc3366', restore);
          rig.fadeCloth(1 - restore);
          if (ctx.playing && ctx.prevP < 0.35 && p >= 0.35) ctx.stage.flash(0.1, 0.3);
        },
      },
    ];
  } else { // na2o2
    handlers = [
      pourStep,
      {
        update(p, ctx) {
          rig.bubbleRate = 30 * Math.sin(clamp01(p) * Math.PI) + 6;
          rig.steamRate = 20 * Math.sin(clamp01(p) * Math.PI);
          rig.pulseLight(p, '#ffb74d');
          rig.mixLiquid(cfg.result, win(p, 0.3, 0.95));
          if (ctx.playing && ctx.prevP < 0.12 && p >= 0.12) { ctx.stage.flash(0.4, 0.45); ctx.stage.shake(0.1, 0.5); }
        },
      },
      { update(p) { rig.bubbleRate = 16 * (1 - p * 0.6); rig.steamRate = 6 * (1 - p); } },
      { update(p, ctx) { rig.bubbleRate = 4; rig.fadeCloth(win(p, 0.25, 0.9)); if (ctx.playing && ctx.prevP < 0.3 && p >= 0.3) ctx.stage.flash(0.12, 0.3); } },
    ];
  }

  return {
    scene, cam, handlers,
    tick(dt, absT, playing) { rig.tick(dt, absT, playing); },
    setStyle() {},
  };
}

/* ==================== 原子 / 电子场景 ==================== */
function mulberry32(seed) {
  return function () {
    seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class AtomicRig {
  constructor(scene, cfg) {
    // cfg: { Z, N, shells:[2,6], keyStep, pairMode:'gain'|'share', badgeDom, badgeTexts:[t0,t1] }
    this.cfg = cfg;
    this.group = new THREE.Group();
    scene.add(this.group);

    const rand = mulberry32(cfg.Z * 100 + cfg.N);
    // 原子核
    this.nucleons = [];
    const total = cfg.Z + cfg.N;
    const R = 0.34 + 0.09 * Math.cbrt(total);
    for (let i = 0; i < total; i++) {
      const isP = i < cfg.Z;
      const m = new THREE.Mesh(
        new THREE.SphereGeometry(0.155, 18, 14),
        new THREE.MeshStandardMaterial({
          color: isP ? 0xff6b6b : 0x9aa5b1, roughness: 0.35,
          emissive: isP ? 0xff6b6b : 0x9aa5b1, emissiveIntensity: 0.25,
        }));
      // 球内均匀随机
      let x, y, z, d;
      do { x = rand() * 2 - 1; y = rand() * 2 - 1; z = rand() * 2 - 1; d = x * x + y * y + z * z; } while (d > 1);
      m.position.set(x * R * 0.8, y * R * 0.8, z * R * 0.8);
      m.userData.base = m.position.clone();
      m.userData.ph = rand() * Math.PI * 2;
      this.group.add(m);
      this.nucleons.push(m);
    }
    const nucGlow = W.makeGlow('#ff9a9a', 1.6, 0.5);
    this.group.add(nucGlow);
    const nucLbl = W.makeLabel(`原子核：${cfg.Z}p + ${cfg.N}n（反应中不变）`, { color: '#ffb3b3', size: 0.52 });
    nucLbl.position.set(0, 1.05, 0);
    this.group.add(nucLbl);

    // 电子层
    this.shells = [];
    this.electrons = [];
    cfg.shells.forEach((n, k) => {
      const Rk = 1.35 + k * 0.95;
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(Rk, 0.014, 8, 90),
        new THREE.MeshBasicMaterial({ color: 0x3a5a8c, transparent: true, opacity: 0.55 }));
      ring.rotation.x = Math.PI / 2 + (k - (cfg.shells.length - 1) / 2) * 0.35;
      this.group.add(ring);
      const els = [];
      for (let i = 0; i < n; i++) {
        const e = new THREE.Group();
        const dot = new THREE.Mesh(new THREE.SphereGeometry(0.1, 14, 10),
          new THREE.MeshStandardMaterial({ color: 0x7dd0ff, emissive: 0x7dd0ff, emissiveIntensity: 1.2 }));
        const gl = W.makeGlow('#7dd0ff', 0.42, 0.85);
        e.add(dot, gl);
        this.group.add(e);
        els.push({ g: e, ph: (i / n) * Math.PI * 2 });
        this.electrons.push(e);
      }
      this.shells.push({ R: Rk, ring, els, speed: 0.55 / (k + 1) + 0.2, tilt: (k - (cfg.shells.length - 1) / 2) * 0.35 });
    });

    // 外来电子对（gain 模式）
    this.pair = [W.makeGlow('#aee6ff', 0.5, 0.95), W.makeGlow('#aee6ff', 0.5, 0.95)];
    this.pair.forEach(s => { s.material.opacity = 0; this.group.add(s); });
    this.pairFrom = new THREE.Vector3(4.0, 1.4, 0.6);
    this.pairP = 0;
    this.extraEls = []; // 已加入外层的新电子
    const Rk = 1.35 + (cfg.shells.length - 1) * 0.95;
    for (let i = 0; i < 2; i++) {
      const e = new THREE.Group();
      const dot = new THREE.Mesh(new THREE.SphereGeometry(0.1, 14, 10),
        new THREE.MeshStandardMaterial({ color: 0xaee6ff, emissive: 0xaee6ff, emissiveIntensity: 1.4 }));
      const gl = W.makeGlow('#aee6ff', 0.5, 0.95);
      e.add(dot, gl);
      e.visible = false;
      this.group.add(e);
      this.extraEls.push({ g: e, ph: 2.1 + i * 2.3, R: Rk });
    }

    // share 模式：外来 O 原子
    if (cfg.pairMode === 'share') {
      this.oAtom = W.makeAtom('O');
      this.oAtom.position.set(4.6, 0, 0);
      this.group.add(this.oAtom);
      const oLbl = W.makeLabel('H₂O 的 O', { size: 0.45 });
      oLbl.position.set(4.6, 0.9, 0);
      this.group.add(oLbl);
      this.oLbl = oLbl;
      this.shareP = 0;
    }

    this.sparks = new W.Particles(scene, { color: 0x7dd0ff, size: 0.06, max: 300 });
    this._badgeState = -1;
  }

  setPairProgress(p, playing) {
    this.pairP = clamp01(p);
    const joined = this.pairP >= 0.985;
    for (const e of this.extraEls) e.g.visible = joined;
    if (this.pairP <= 0.005 || joined) {
      this.pair.forEach(s => { s.material.opacity = 0; });
    } else {
      const Rk = 1.35 + (this.cfg.shells.length - 1) * 0.95;
      this.pair.forEach((s, i) => {
        s.material.opacity = 0.95;
        const q = clamp01(this.pairP - i * 0.04);
        const e = easeInOut(q);
        const tx = Math.cos(2.1 + i * 2.3) * Rk, ty = Math.sin(2.1 + i * 2.3) * Rk * 0.4, tz = Math.sin(2.1 + i * 2.3) * Rk * 0.8;
        s.position.set(
          lerp(this.pairFrom.x, tx, e),
          lerp(this.pairFrom.y, ty, e) + Math.sin(Math.PI * q) * 0.8,
          lerp(this.pairFrom.z, tz, e));
        if (playing && Math.random() < 0.5) {
          this.sparks.emitOne(s.position.clone(), new THREE.Vector3(0, 0, 0), 0.35);
        }
      });
    }
  }

  setShareProgress(p) {
    if (!this.oAtom) return;
    this.shareP = clamp01(p);
    const e = easeInOut(this.shareP);
    this.oAtom.position.x = lerp(4.6, 3.1, e);
    this.oLbl.position.x = this.oAtom.position.x;
    this.oLbl.material.opacity = 0.4 + 0.6 * e;
    // 共用电子对：在 S—O 之间绕中点旋转（tick 中实现）
  }

  setBadge(state) {
    if (state === this._badgeState || !this.cfg.badgeDom) return;
    this._badgeState = state;
    this.cfg.badgeDom.textContent = this.cfg.badgeTexts[state];
    this.cfg.badgeDom.parentElement.classList.toggle('on', state === 1);
  }

  tick(dt, absT) {
    // 核颤动
    for (const n of this.nucleons) {
      const b = n.userData.base, ph = n.userData.ph;
      n.position.set(
        b.x + Math.sin(absT * 2.6 + ph) * 0.022,
        b.y + Math.cos(absT * 3.1 + ph) * 0.022,
        b.z + Math.sin(absT * 2.2 + ph * 2) * 0.022);
    }
    // 电子绕核
    for (const s of this.shells) {
      const a0 = absT * s.speed;
      for (const e of s.els) {
        const a = a0 + e.ph;
        const x = Math.cos(a) * s.R, z = Math.sin(a) * s.R;
        // 与 ring 相同的倾角
        const y = Math.sin(a) * s.R * Math.sin(s.tilt);
        e.g.position.set(x, y, z * Math.cos(s.tilt));
      }
    }
    for (const e of this.extraEls) {
      if (!e.g.visible) continue;
      const s = this.shells[this.shells.length - 1];
      const a = absT * s.speed + e.ph;
      e.g.position.set(Math.cos(a) * e.R, Math.sin(a) * e.R * Math.sin(s.tilt), Math.sin(a) * e.R * Math.cos(s.tilt));
    }
    // 共用电子对（share）
    if (this.oAtom && this.shareP > 0.4) {
      const mid = new THREE.Vector3().lerpVectors(new THREE.Vector3(0, 0, 0), this.oAtom.position, 0.62);
      this.pair.forEach((s, i) => {
        s.material.opacity = 0.95 * clamp01((this.shareP - 0.4) / 0.3);
        const a = absT * 1.6 + i * Math.PI;
        s.position.set(mid.x + Math.cos(a) * 0.4, mid.y + Math.sin(a) * 0.4, mid.z + Math.sin(a * 0.7) * 0.15);
      });
    }
    this.group.rotation.y = absT * 0.08;
    this.sparks.update(dt);
  }
}

export function buildAtomic(id, badgeDom) {
  const scene = new THREE.Scene();
  W.addLights(scene);
  const cam = { pos: [0, 0.6, 7.6], look: [0, 0, 0] };
  const floor = W.makeFloor(9); floor.position.y = -3.2; scene.add(floor);

  let rig, keyStep;
  if (id === 'so2') {
    rig = new AtomicRig(scene, {
      Z: 16, N: 16, shells: [2, 8, 6], pairMode: 'share',
      badgeDom, badgeTexts: ['S：最外层 6 电子（+4 价）', 'S：与 O 共用电子对，化合价不变（非氧化还原）'],
    });
    keyStep = 1;
  } else {
    rig = new AtomicRig(scene, {
      Z: 8, N: 8, shells: [2, 6], pairMode: 'gain',
      badgeDom,
      badgeTexts: id === 'h2o2'
        ? ['O：最外层 6 电子（-1 价）', 'O：-1 → -2 价，得到电子达 8 电子稳定结构']
        : id === 'na2o2'
          ? ['O：-1 价（过氧根 O₂²⁻）', '歧化：部分 O 得电子 → -2 价，部分失电子 → 0 价（O₂）']
          : ['O：最外层 6 电子', 'O：得到 2 个电子 → 8 电子稳定结构（被还原）'],
    });
    keyStep = id === 'naclo' ? 3 : id === 'na2o2' ? 1 : 2;
  }

  // 生成与 steps 等长的 handlers
  const stepCount = { naclo: 5, h2o2: 4, so2: 4, na2o2: 4 }[id];
  const handlers = [];
  for (let i = 0; i < stepCount; i++) {
    if (i === keyStep) {
      handlers.push({
        update(p, ctx) {
          if (rig.cfg.pairMode === 'share') {
            rig.setShareProgress(win(p, 0.15, 0.75));
            rig.setBadge(p > 0.7 ? 1 : 0);
          } else {
            rig.setPairProgress(win(p, 0.25, 0.85), ctx.playing);
            rig.setBadge(p > 0.8 ? 1 : 0);
          }
        },
      });
    } else if (i < keyStep) {
      handlers.push({ update() { if (rig.cfg.pairMode === 'share') rig.setShareProgress(0); else rig.setPairProgress(0); rig.setBadge(0); } });
    } else {
      handlers.push({
        update(p, ctx) { // 仅当时间轴真正到达本步后才呈现"终态"
          const on = ctx.activeIdx >= i;
          if (rig.cfg.pairMode === 'share') rig.setShareProgress(on ? 1 : 0);
          else rig.setPairProgress(on ? 1 : 0);
          rig.setBadge(on ? 1 : 0);
        },
      });
    }
  }

  return {
    scene, cam, handlers,
    tick(dt, absT) { rig.tick(dt, absT); },
    setStyle() {},
  };
}
