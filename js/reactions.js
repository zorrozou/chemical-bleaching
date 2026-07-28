// reactions.js — 反应元数据 + 分子级动画脚本（球棍模型 / 断键成键 / 电子转移）
//
// 时间轴一致性约定（支持任意拖动进度条）：
//  - 引擎每帧按序调用所有步骤 update(clampP, ctx)，ctx.activeIdx 为当前进行中的步骤序号
//  - 原子移动、跨步骤"延续型"属性（上一步亮起、本步熄灭的标签/光晕/键）：仅当 ctx.activeIdx >= 本步序号时写入
//  - 自包含属性（在本步内亮起又熄灭的标签、本步生成/断裂一次的键）：始终按窗口函数写入（p=0 时天然为关闭态）
import * as W from './world.js';

const { THREE, clamp01, lerp, easeInOut, easeOut, smooth } = W;

/* ============ 通用小工具 ============ */
const v = (x, y, z) => [x, y, z];

// 窗口函数：p 在 [a,b] 内从 0 平滑到 1
const win = (p, a, b) => smooth(clamp01((p - a) / (b - a)));

// 直线+弧线插值：h>0 时走抛物线弧
function arcPos(out, from, to, p, h = 0) {
  const e = easeInOut(p);
  out[0] = lerp(from[0], to[0], e);
  out[1] = lerp(from[1], to[1], e) + Math.sin(Math.PI * clamp01(p)) * h;
  out[2] = lerp(from[2], to[2], e);
  return out;
}

// 移动原子（from→to，可带弧高）
const _tmp = [0, 0, 0];
function mv(sys, i, from, to, p, h = 0) {
  arcPos(_tmp, from, to, p, h);
  sys.atoms[i].position.set(_tmp[0], _tmp[1], _tmp[2]);
}

// 键断裂动画：p 在 [a,b] 内闪烁并消失
function bondBreak(sys, k, p, a, b) {
  const q = win(p, a, b);
  if (q <= 0) { sys.bondVisible(k, true, 1); return; }
  let o = 1 - q;
  if (q > 0.55 && q < 1) o *= 0.55 + 0.45 * Math.sin(q * 60); // 闪烁
  sys.bondVisible(k, o > 0.04, Math.max(0, o));
}

// 新键生成动画
function bondForm(sys, k, p, a, b) {
  const q = win(p, a, b);
  sys.bondVisible(k, q > 0.02, q);
}

// 标签透明度
function setLbl(lbl, o) { if (lbl) lbl.material.opacity = clamp01(o); }

// 电子对飞行（两个蓝色光球沿弧线）
function flyPair(e1, e2, from, to, p, h = 0.9) {
  if (p <= 0 || p >= 1) { e1.material.opacity = 0; e2.material.opacity = 0; return; }
  e1.material.opacity = 0.95; e2.material.opacity = 0.95;
  const q = clamp01(p);
  const off = 0.035;
  const pos1 = arcPos([0, 0, 0], from, to, q, h);
  const pos2 = arcPos([0, 0, 0], from, to, clamp01(q - off), h);
  e1.position.set(...pos1); e2.position.set(...pos2);
}

/* ============ 色素分子（共轭链，品红色发光） ============ */
function mkDye(sys, origin, { glowColor = '#e0447c', emissive = 0xd63384 } = {}) {
  const carbons = [], hydrogens = [], cBase = [], hBase = [];
  for (let i = 0; i < 6; i++) {
    const x = origin[0] + (i - 2.5) * 1.02;
    const z = origin[2] + ((i % 2) ? 0.30 : -0.30);
    const y = origin[1];
    carbons.push(sys.addAtom('C', [x, y, z], { emissive, emissiveIntensity: 1.15 }));
    cBase.push([x, y, z]);
  }
  const orders = [2, 1, 2, 1, 2];
  const bonds = [];
  for (let i = 0; i < 5; i++) bonds.push(sys.addBond(carbons[i], carbons[i + 1], orders[i]));
  for (let i = 0; i < 6; i++) {
    const [x, y, z] = cBase[i];
    const out = z >= origin[2] ? 1 : -1;
    const hPos = [x, y + (i % 2 ? 0.18 : -0.18), z + out * 0.68];
    hydrogens.push(sys.addAtom('H', hPos));
    hBase.push(hPos);
    sys.addBond(carbons[i], hydrogens[i], 1);
  }
  // 端基各补一个 H
  const hEnd1 = sys.addAtom('H', [cBase[0][0] - 0.62, cBase[0][1] - 0.2, cBase[0][2]]);
  const hEnd2 = sys.addAtom('H', [cBase[5][0] + 0.62, cBase[5][1] + 0.2, cBase[5][2]]);
  sys.addBond(carbons[0], hEnd1, 1); sys.addBond(carbons[5], hEnd2, 1);
  hydrogens.push(hEnd1, hEnd2);
  hBase.push([cBase[0][0] - 0.62, cBase[0][1] - 0.2, cBase[0][2]], [cBase[5][0] + 0.62, cBase[5][1] + 0.2, cBase[5][2]]);

  const glow = W.makeGlow(glowColor, 5.2, 0.7);
  glow.position.set(...origin);
  sys.group.add(glow);

  const cOrig = new THREE.Color(0x9aa5b1), cGray = new THREE.Color(0x6d7480);
  return {
    carbons, hydrogens, bonds, glow, origin,
    // p=0 有色共轭链；p=1 被氧化：共轭破坏、链断裂、褪色
    setOx(p, { split = true } = {}) {
      p = clamp01(p);
      for (const ci of carbons) {
        const m = sys.atoms[ci].material;
        m.emissiveIntensity = 1.15 * (1 - p) + 0.03;
        m.color.lerpColors(cOrig, cGray, p);
      }
      glow.material.opacity = 0.7 * (1 - p);
      const s = split ? easeOut(p) * 1.05 : 0;
      for (let k = 0; k < 6; k++) {
        const dir = k < 3 ? -1 : 1;
        const lift = split ? (k < 3 ? -0.15 : 0.3) * p : 0;
        sys.atoms[carbons[k]].position.set(cBase[k][0] + dir * s, cBase[k][1] + lift, cBase[k][2]);
      }
      for (let k = 0; k < hydrogens.length; k++) {
        const ci = k >= 6 ? (k === 6 ? 0 : 5) : k;
        const dir = ci < 3 ? -1 : 1;
        const lift = split ? (ci < 3 ? -0.15 : 0.3) * p : 0;
        sys.atoms[hydrogens[k]].position.set(hBase[k][0] + dir * s, hBase[k][1] + lift, hBase[k][2]);
      }
    },
    midPos() { // 中间双键中点
      return [(cBase[2][0] + cBase[3][0]) / 2, (cBase[2][1] + cBase[3][1]) / 2, (cBase[2][2] + cBase[3][2]) / 2];
    },
  };
}

/* ============ 品红分子（中心碳 + 三个苯环，示意） ============ */
function mkFuchsin(sys, origin) {
  const atoms = [], ringBonds = [];
  const center = sys.addAtom('C', origin, { emissive: 0xe255a9, emissiveIntensity: 1.25 });
  atoms.push(center);
  const angles = [Math.PI / 2, Math.PI / 2 + 2 * Math.PI / 3, Math.PI / 2 + 4 * Math.PI / 3];
  const ringCarbons = [];
  for (const th of angles) {
    const cx = origin[0] + Math.cos(th) * 1.65;
    const cz = origin[2] + Math.sin(th) * 1.65;
    const ring = [];
    for (let k = 0; k < 6; k++) {
      const a = th + Math.PI + (k - 0.5) * Math.PI / 3;
      const x = cx + Math.cos(a) * 0.82, z = cz + Math.sin(a) * 0.82;
      const ci = sys.addAtom('C', [x, origin[1], z], { emissive: 0xe255a9, emissiveIntensity: 1.0 });
      ring.push(ci); atoms.push(ci);
    }
    for (let k = 0; k < 6; k++) ringBonds.push(sys.addBond(ring[k], ring[(k + 1) % 6], 1));
    // 与中心碳最近的环碳
    let best = ring[0], bd = 1e9;
    for (const ci of ring) {
      const d = sys.atoms[ci].position.distanceTo(sys.atoms[center].position);
      if (d < bd) { bd = d; best = ci; }
    }
    ringBonds.push(sys.addBond(center, best, 1));
    ringCarbons.push(ring);
  }
  const glow = W.makeGlow('#ff5fa2', 6.5, 0.75);
  glow.position.set(origin[0], origin[1] + 0.1, origin[2]);
  sys.group.add(glow);
  const cOrig = new THREE.Color(0x9aa5b1), cGray = new THREE.Color(0x6d7480);
  return {
    center, atoms, glow,
    setOx(p) { // 褪色/复色
      p = clamp01(p);
      for (const ci of atoms) {
        const m = sys.atoms[ci].material;
        m.emissiveIntensity = (ci === center ? 1.25 : 1.0) * (1 - p) + 0.03;
        m.color.lerpColors(cOrig, cGray, p);
      }
      glow.material.opacity = 0.75 * (1 - p);
    },
  };
}

/* ============ 环境水分子（缓慢漂移） ============ */
function mkAmbient(scene, n = 5) {
  const g = new THREE.Group();
  scene.add(g);
  const units = [];
  for (let i = 0; i < n; i++) {
    const u = new THREE.Group();
    const o = W.makeAtom('O'); o.material.opacity = 0.4; o.scale.setScalar(0.34);
    const h1 = W.makeAtom('H'); h1.material.opacity = 0.4; h1.position.set(0.42, 0.3, 0); h1.scale.setScalar(0.2);
    const h2 = W.makeAtom('H'); h2.material.opacity = 0.4; h2.position.set(-0.42, 0.3, 0.1); h2.scale.setScalar(0.2);
    u.add(o, h1, h2);
    const ang = (i / n) * Math.PI * 2 + 0.7;
    const rad = 4.6 + (i % 3) * 0.9;
    u.userData = { ang, rad, y: -1.6 + (i % 4) * 1.05, spin: 0.1 + (i % 3) * 0.06 };
    g.add(u);
    units.push(u);
  }
  return {
    group: g,
    tick(absT) {
      for (const u of units) {
        const { ang, rad, y, spin } = u.userData;
        const a = ang + absT * spin * 0.4;
        u.position.set(Math.cos(a) * rad, y + Math.sin(absT * 0.5 + ang) * 0.25, Math.sin(a) * rad);
        u.rotation.y = absT * spin;
      }
    },
  };
}

/* ============ 反应元数据 ============ */
export const REACTIONS = [
  {
    id: 'naclo', tab: '次氯酸钠漂白', name: 'NaClO',
    equation: [
      'NaClO + H<sub>2</sub>O ⇌ HClO + NaOH',
      'HClO → HCl + [O]',
      '有机色素 + [O] → 无色产物',
    ],
    conditions: [{ label: '水溶液', cls: 'tag-acid' }, { label: '氧化漂白', cls: 'tag-catalyst' }, { label: '不可逆', cls: 'tag-heat' }],
    explanation: `次氯酸钠（84消毒液主要成分）溶于水生成<span class="highlight">次氯酸(HClO)</span>，HClO 分解出<span class="highlight">活性氧[O]</span>，攻击有机色素的<span class="highlight">共轭双键</span>，发色体系被破坏，颜色永久消失。`,
    products: [{ formula: 'HClO', name: '次氯酸' }, { formula: 'NaOH', name: '氢氧化钠' }, { formula: '[O]', name: '活性氧' }],
    conservation: [['Na', 1, 1], ['Cl', 1, 1], ['O', 2, 2], ['H', 2, 2]],
    atomicNote: '以氧原子为例：得到电子后达到 8 电子稳定结构。<b>原子核（8 个质子 + 8 个中子）在反应前后完全没有变化</b>——化学反应只改变核外电子的排布与成键，这就是质量守恒的微观本质。',
    atomicBadge: ['O：最外层 6 电子', 'O：得到 2 个电子 → 8 电子稳定结构（化合价降低，被还原）'],
    steps: [
      { key: 'diss', label: '① 溶解与解离', desc: 'NaClO 在水中解离出 Na⁺ 与 ClO⁻', dur: 3.0, eq: [0], cam: { pos: [0.4, 2.6, 10.6], look: [0, 0.1, 0] } },
      { key: 'proton', label: '② ClO⁻ 夺取水中的氢', desc: '注意看：一个 H 原子带着电子对从 H₂O 转移到 ClO⁻，生成 HClO 和 OH⁻', dur: 4.2, eq: [0], cam: { pos: [-0.3, 2.2, 7.2], look: [0.3, 0.6, 0] } },
      { key: 'decomp', label: '③ HClO 分解', desc: 'H–O–Cl 中 O–Cl 键断裂，H 转移到 Cl 上，释放出活性氧 [O]', dur: 3.6, eq: [1], cam: { pos: [0.2, 2.0, 7.2], look: [0.2, 0.4, 0] } },
      { key: 'oxidize', label: '④ [O] 氧化色素', desc: '活性氧攻击色素分子的共轭双键，共轭体系断裂——颜色消失的根源', dur: 4.6, eq: [2], cam: { pos: [2.6, 1.6, 6.6], look: [3.0, -0.5, -0.5] } },
      { key: 'summary', label: '⑤ 反应完成', desc: '漂白不可逆：发色基团已被永久破坏', dur: 2.6, eq: [0, 1, 2], cam: { pos: [0, 3.4, 11.5], look: [0, 0, 0] } },
    ],
  },
  {
    id: 'h2o2', tab: '双氧水漂白', name: 'H₂O₂',
    equation: [
      'H<sub>2</sub>O<sub>2</sub> → H<sub>2</sub>O + [O]',
      '有机色素 + [O] → 无色产物',
    ],
    conditions: [{ label: '弱酸性', cls: 'tag-acid' }, { label: '氧化漂白', cls: 'tag-catalyst' }, { label: '产物为水·无污染', cls: 'tag-base' }],
    explanation: `双氧水分子中的 <span class="highlight">O–O 键很弱</span>，容易断裂释放活性氧 [O]，氧化破坏色素的共轭结构。产物只有水，是<span class="highlight">绿色漂白剂</span>，常用于纸浆、纺织品和毛发漂白。`,
    products: [{ formula: 'H₂O', name: '水' }, { formula: '[O]', name: '活性氧' }, { formula: '无色物', name: '漂白产物' }],
    conservation: [['H', 2, 2], ['O', 2, 2]],
    atomicNote: 'H₂O₂ 中氧为 -1 价，反应后变为 -2 价（H₂O 中）：<b>氧原子核始终不变</b>，只是最外层多得到了电子，达到 8 电子稳定结构。',
    atomicBadge: ['O：最外层 6 电子（-1 价）', 'O：-1 → -2 价，得到电子，达到 8 电子稳定结构'],
    steps: [
      { key: 'show', label: '① 认识双氧水分子', desc: 'H–O–O–H，中间的 O–O 单键脆弱（闪烁处），是反应的突破口', dur: 2.8, eq: [0], cam: { pos: [1.3, 2.0, 9.0], look: [1.2, -0.2, -0.2] } },
      { key: 'split', label: '② O–O 键断裂', desc: 'O–O 键拉长、断裂；一个 H 转移到另一侧，生成 H₂O，释放活性氧 [O]', dur: 3.8, eq: [0], cam: { pos: [0, 1.8, 6.8], look: [0.2, 0, 0] } },
      { key: 'oxidize', label: '③ [O] 氧化色素', desc: '活性氧切断色素的共轭双键，颜色褪去', dur: 4.6, eq: [1], cam: { pos: [2.6, 1.6, 6.6], look: [3.0, -0.5, -0.5] } },
      { key: 'summary', label: '④ 反应完成', desc: '产物只有水和无色有机物，绿色环保', dur: 2.6, eq: [0, 1], cam: { pos: [0, 3.2, 11], look: [0, 0, 0] } },
    ],
  },
  {
    id: 'so2', tab: 'SO₂漂白', name: 'SO₂',
    equation: [
      'SO<sub>2</sub> + H<sub>2</sub>O ⇌ H<sub>2</sub>SO<sub>3</sub>',
      'H<sub>2</sub>SO<sub>3</sub> + 品红 → 无色化合物',
      '无色化合物 —<span style="color:#ef9a9a">Δ</span>→ H<sub>2</sub>SO<sub>3</sub> + 品红（复色）',
    ],
    conditions: [{ label: '化合漂白', cls: 'tag-acid' }, { label: '可逆！', cls: 'tag-heat' }, { label: '加热复色', cls: 'tag-light' }],
    explanation: `SO₂ 漂白是<span class="highlight">化合漂白</span>：生成的亚硫酸与品红结合成<span class="highlight">不稳定的无色加合物</span>，色素结构并未被破坏。加热后加合物分解，<span class="highlight">红色恢复</span>——这是它与氧化漂白的本质区别，也是检验 SO₂ 的依据。`,
    products: [{ formula: 'H₂SO₃', name: '亚硫酸' }, { formula: '无色物', name: '不稳定加合物' }],
    conservation: [['S', 1, 1], ['O', 3, 3], ['H', 2, 2]],
    atomicNote: '以硫原子为例：反应前后都是 +4 价，<b>没有电子得失，只有电子对的共用（化合）</b>，所以这不是氧化还原反应——这正是 SO₂ 漂白可逆的微观原因。',
    atomicBadge: ['S：最外层 6 电子（+4 价）', 'S：与 O 共用电子对形成加合物，化合价不变'],
    steps: [
      { key: 'dissolve', label: '① SO₂ 与水化合', desc: 'H₂O 的 O 进攻 S 原子，两个 H 转移到 SO₂ 的氧上，生成 H₂SO₃', dur: 3.8, eq: [0], cam: { pos: [0.4, 2.2, 9.2], look: [0.4, 0.1, 0] } },
      { key: 'combine', label: '② 与品红化合成无色物', desc: 'H₂SO₃ 与品红分子结合为无色加合物——品红结构还在，只是"暂时隐身"', dur: 4.2, eq: [1], cam: { pos: [0, 0.6, 8.8], look: [0, -0.5, 0] } },
      { key: 'rest', label: '③ 静置：无色的加合物', desc: '加合物不稳定……点击「🔥 加热」看看会发生什么', dur: 2.2, eq: [1], cam: { pos: [0, 0.8, 8.8], look: [0, -0.5, 0] } },
      { key: 'heat', label: '④ 加热：加合物分解，复色！', desc: '受热后加合物断裂，H₂SO₃ 脱离，品红恢复红色——可逆！', dur: 4.6, eq: [2], gated: true, cam: { pos: [0, 0.8, 8.8], look: [0, -0.3, 0] } },
    ],
  },
  {
    id: 'na2o2', tab: 'Na₂O₂漂白', name: 'Na₂O₂',
    equation: [
      '2Na<sub>2</sub>O<sub>2</sub> + 2H<sub>2</sub>O → 4NaOH + O<sub>2</sub>↑',
      '生成的 O<sub>2</sub> 及 [O] 氧化漂白',
    ],
    conditions: [{ label: '与水剧烈反应', cls: 'tag-base' }, { label: '放热', cls: 'tag-heat' }, { label: '氧化漂白·不可逆', cls: 'tag-catalyst' }],
    explanation: `过氧化钠遇水<span class="highlight">剧烈反应放热</span>，生成 NaOH 和 O₂，同时产生活性氧 [O] 氧化色素。注意动画中 O–O 键的断裂与重组，以及 Na⁺ 的迁移。`,
    products: [{ formula: 'NaOH', name: '氢氧化钠' }, { formula: 'O₂', name: '氧气' }, { formula: '[O]', name: '活性氧' }],
    conservation: [['Na', 4, 4], ['O', 6, 6], ['H', 4, 4]],
    atomicNote: '这是歧化反应：Na₂O₂ 中 -1 价的氧，一部分变为 -2 价（NaOH 中），一部分变为 0 价（O₂ 中）。<b>变的是电子，不变的是原子核。</b>',
    atomicBadge: ['O：-1 价（过氧根）', '歧化：一部分 O → -2 价，一部分 O → 0 价（O₂）'],
    steps: [
      { key: 'meet', label: '① Na₂O₂ 遇水', desc: '水分子靠近过氧化钠（Na–O–O–Na，离子晶体）', dur: 2.6, eq: [0], cam: { pos: [-0.4, 2.6, 10.2], look: [-0.6, 0.2, 0] } },
      { key: 'react', label: '② 剧烈反应', desc: 'Na–O 键断裂，Na⁺ 脱离；O–O 键断裂重组；H 转移生成 4 个 NaOH，两个 O 结合成 O₂', dur: 4.4, eq: [0], cam: { pos: [-0.5, 2.2, 8.2], look: [-0.5, 0.6, 0] } },
      { key: 'gas', label: '③ O₂ 逸出', desc: '生成的氧气以气泡形式逸出液面', dur: 3.0, eq: [0], cam: { pos: [0, 2.6, 8.6], look: [0, 2.0, 0] } },
      { key: 'bleach', label: '④ 活性氧漂白', desc: '同时产生的 [O] 攻击色素共轭键，完成漂白', dur: 4.4, eq: [1], cam: { pos: [2.8, 1.6, 7.0], look: [3.0, -0.6, -0.4] } },
    ],
  },
];

/* ============ 分子场景构建 ============ */

// NaClO —— 场景构建
function buildMolNaClO() {
  const scene = new THREE.Scene();
  W.addLights(scene);
  const floor = W.makeFloor(15); floor.position.y = -2.2; scene.add(floor);
  const sys = new W.MolSystem(scene);
  const amb = mkAmbient(scene, 5);

  const Na = sys.addAtom('Na', [-3.2, 0.2, 0], { label: 'Na⁺' });
  const Cl = sys.addAtom('Cl', [-1.35, 0, 0]);
  const Oc = sys.addAtom('O', [0.0, 0, 0]);
  const bClO = sys.addBond(Cl, Oc, 1);
  const Ow = sys.addAtom('O', [1.75, 1.3, 0.35]);
  const Hw1 = sys.addAtom('H', [1.3, 2.0, 0.2]);
  const Hw2 = sys.addAtom('H', [2.45, 1.65, 0.55]);
  const bOwH1 = sys.addBond(Ow, Hw1, 1);
  const bOwH2 = sys.addBond(Ow, Hw2, 1);
  const bOcH = sys.addBond(Oc, Hw1, 1); sys.bondVisible(bOcH, false, 0); // HClO 的 O-H（后生成）
  const bClH = sys.addBond(Cl, Hw1, 1); sys.bondVisible(bClH, false, 0); // HCl（后生成）
  const dye = mkDye(sys, [3.6, -0.8, -0.8]);
  const bCO = sys.addBond(dye.carbons[2], Oc, 1); sys.bondVisible(bCO, false, 0); // 氧化后 C-O

  const glowO = W.makeGlow('#ffd54f', 2.0, 0); sys.group.add(glowO);
  const lblO = W.makeLabel('[O] 活性氧', { color: '#ffd54f', size: 0.55 }); lblO.material.opacity = 0; sys.group.add(lblO);
  const lblHClO = W.makeLabel('HClO 次氯酸', { size: 0.55 }); lblHClO.material.opacity = 0; sys.group.add(lblHClO);
  const lblNaOH = W.makeLabel('NaOH', { size: 0.5 }); lblNaOH.material.opacity = 0; sys.group.add(lblNaOH);
  const lblHCl = W.makeLabel('HCl', { size: 0.5 }); lblHCl.material.opacity = 0; sys.group.add(lblHCl);
  const e1 = W.makeGlow('#7dd0ff', 0.4, 0.95), e2 = W.makeGlow('#7dd0ff', 0.4, 0.95);
  e1.material.opacity = 0; e2.material.opacity = 0; sys.group.add(e1, e2);
  const sparks = new W.Particles(scene, { color: 0xffd54f, size: 0.07 });

  // —— 关键位姿常量 ——
  const P = {
    Na0: v(-3.2, 0.2, 0), Na1: v(-3.9, 0.5, 0.9), Na2: v(1.0, 1.7, 0.9),
    Cl0: v(-1.35, 0, 0), Cl1: v(-1.05, 0.05, 0.05), Cl2: v(-0.6, 0.3, 0.4),
    Oc0: v(0.0, 0, 0), Oc1: v(0.3, 0.15, 0.05), Oc2: v(0.9, 0.1, -0.2),
    OcEnd: v(2.42, -0.32, -0.66), // 氧化后 O 连在链端
    Ow0: v(1.75, 1.3, 0.35),
    Hw1_0: v(1.3, 2.0, 0.2),
    Hw1_2: v(-0.15, 1.05, 0.55),   // HClO 中 H 的位置（O 的另一侧）
    Hw1_3: v(-1.25, 0.95, 0.5),    // HCl 中 H 的位置
    Hw2_0: v(2.45, 1.65, 0.55), Hw2_1: v(2.15, 1.05, 0.75),
  };
  const dyeMid = dye.midPos();
  const OcAttack = [dyeMid[0], dyeMid[1] + 0.75, dyeMid[2]];

  const handlers = [
    { // ① 解离
      update(p) {
        mv(sys, Na, P.Na0, P.Na1, win(p, 0.1, 0.9));
        mv(sys, Cl, P.Cl0, P.Cl1, win(p, 0.3, 0.9));
        mv(sys, Oc, P.Oc0, P.Oc1, win(p, 0.3, 0.9));
        setLbl(sys.atoms[Na].userData.label, win(p, 0.4, 0.8));
        sys.atoms[Na].userData.label?.position.copy(sys.atoms[Na].position).add(new THREE.Vector3(0, 1.3, 0));
        dye.setOx(0);
      },
    },
    { // ② 夺氢生成 HClO + NaOH
      update(p, ctx) {
        const A = ctx.activeIdx;
        const q = win(p, 0.15, 0.6);
        if (A >= 1) {
          mv(sys, Hw1, P.Hw1_0, P.Hw1_2, q, 0.9);
          mv(sys, Hw2, P.Hw2_0, P.Hw2_1, win(p, 0.2, 0.6));
          mv(sys, Na, P.Na1, P.Na2, win(p, 0.5, 0.95));
        }
        bondBreak(sys, bOwH1, p, 0.2, 0.5);
        bondForm(sys, bOcH, p, 0.5, 0.75);
        flyPair(e1, e2, P.Ow0, P.Hw1_2, win(p, 0.2, 0.55), 0.8);
        if (ctx.playing && ctx.prevP < 0.45 && p >= 0.45) sparks.burst(sys.atoms[Oc].position, 24, 1.4, 0.7);
        setLbl(lblHClO, win(p, 0.7, 0.95));
        lblHClO.position.copy(sys.atoms[Oc].position).add(new THREE.Vector3(-0.4, 1.3, 0));
        setLbl(lblNaOH, win(p, 0.75, 1));
        lblNaOH.position.copy(sys.atoms[Ow].position).add(new THREE.Vector3(0.4, 1.2, 0));
      },
    },
    { // ③ HClO 分解 → HCl + [O]
      update(p, ctx) {
        const A = ctx.activeIdx;
        const q = win(p, 0.15, 0.55);
        if (A >= 2) {
          mv(sys, Hw1, P.Hw1_2, P.Hw1_3, q, 0.7);
          mv(sys, Oc, P.Oc1, P.Oc2, win(p, 0.45, 0.95));
          mv(sys, Cl, P.Cl1, P.Cl2, win(p, 0.2, 0.7));
          bondBreak(sys, bOcH, p, 0.2, 0.5); // 跨步骤键：仅到达本步后接管
        }
        bondBreak(sys, bClO, p, 0.3, 0.6);
        bondForm(sys, bClH, p, 0.55, 0.8);
        const g = win(p, 0.55, 0.9);
        glowO.material.opacity = g * 0.9;
        glowO.position.copy(sys.atoms[Oc].position);
        setLbl(lblO, g);
        lblO.position.copy(sys.atoms[Oc].position).add(new THREE.Vector3(0.3, 1.1, 0));
        if (A >= 2) setLbl(lblHClO, 1 - win(p, 0.1, 0.4));
        setLbl(lblHCl, win(p, 0.7, 0.95));
        lblHCl.position.copy(sys.atoms[Cl].position).add(new THREE.Vector3(-0.5, 1.2, 0));
        if (ctx.playing && ctx.prevP < 0.6 && p >= 0.6) { sparks.burst(sys.atoms[Oc].position, 30, 1.8, 0.8); ctx.stage.flash(0.18, 0.3); }
      },
    },
    { // ④ [O] 氧化色素
      update(p, ctx) {
        const A = ctx.activeIdx;
        const go = win(p, 0.05, 0.45);
        if (A >= 3) {
          mv(sys, Oc, P.Oc2, OcAttack, go, 0.6);
          const end = win(p, 0.7, 1);
          if (end > 0) mv(sys, Oc, OcAttack, P.OcEnd, end, 0.3);
        }
        glowO.position.copy(sys.atoms[Oc].position);
        lblO.position.copy(sys.atoms[Oc].position).add(new THREE.Vector3(0.3, 1.1, 0));
        const hit = win(p, 0.5, 0.95);
        dye.setOx(hit);
        bondBreak(sys, dye.bonds[2], p, 0.55, 0.8); // 中间双键断裂
        bondForm(sys, bCO, p, 0.75, 0.95);
        flyPair(e1, e2, dyeMid, OcAttack, win(p, 0.4, 0.6), 0.5);
        if (ctx.playing && ctx.prevP < 0.5 && p >= 0.5) { sparks.burst(new THREE.Vector3(...dyeMid), 40, 2.0, 0.9); ctx.stage.flash(0.22, 0.35); }
        if (A >= 3) { // 延续型：上一步点亮的 [O] 光晕/标签，本步熄灭
          glowO.material.opacity = 0.9 * (1 - win(p, 0.7, 0.95));
          setLbl(lblO, 1 - win(p, 0.65, 0.9));
        }
      },
    },
    { // ⑤ 小结
      update(p, ctx) {
        if (ctx.activeIdx >= 4) {
          setLbl(lblHCl, 1 - win(p, 0.3, 0.8));
          setLbl(lblNaOH, 1 - win(p, 0.3, 0.8));
          setLbl(sys.atoms[Na].userData.label, 1 - win(p, 0.3, 0.8));
        }
      },
    },
  ];

  return {
    scene, sys,
    handlers,
    tick(dt, absT) { amb.tick(absT); sparks.update(dt); sys.tickStyle(dt); },
    setStyle(m) { sys.setStyle(m); },
  };
}

// H₂O₂ —— 场景构建
function buildMolH2O2() {
  const scene = new THREE.Scene();
  W.addLights(scene);
  const floor = W.makeFloor(15); floor.position.y = -2.2; scene.add(floor);
  const sys = new W.MolSystem(scene);
  const amb = mkAmbient(scene, 5);

  const O1 = sys.addAtom('O', [-0.55, 0, 0]);
  const O2 = sys.addAtom('O', [0.55, 0, 0]);
  const H1 = sys.addAtom('H', [-1.05, -0.72, 0.15]);
  const H2 = sys.addAtom('H', [1.05, 0.1, 0.72]);
  const bOO = sys.addBond(O1, O2, 1);
  const bO1H1 = sys.addBond(O1, H1, 1);
  const bO2H2 = sys.addBond(O2, H2, 1);
  const bO1H2 = sys.addBond(O1, H2, 1); sys.bondVisible(bO1H2, false, 0);
  const dye = mkDye(sys, [3.7, -0.8, -0.8]);
  const bCO = sys.addBond(dye.carbons[2], O2, 1); sys.bondVisible(bCO, false, 0);

  const glowO = W.makeGlow('#ffd54f', 2.0, 0); sys.group.add(glowO);
  const lblO = W.makeLabel('[O] 活性氧', { color: '#ffd54f', size: 0.55 }); lblO.material.opacity = 0; sys.group.add(lblO);
  const lblBond = W.makeLabel('脆弱的 O–O 键', { color: '#81d4fa', size: 0.5 }); lblBond.material.opacity = 0; sys.group.add(lblBond);
  const lblH2O = W.makeLabel('H₂O', { size: 0.5 }); lblH2O.material.opacity = 0; sys.group.add(lblH2O);
  const e1 = W.makeGlow('#7dd0ff', 0.4, 0.95), e2 = W.makeGlow('#7dd0ff', 0.4, 0.95);
  e1.material.opacity = 0; e2.material.opacity = 0; sys.group.add(e1, e2);
  const sparks = new W.Particles(scene, { color: 0xffd54f, size: 0.07 });

  const P = {
    O1_0: v(-0.55, 0, 0), O1_1: v(-0.95, -0.1, 0), O1_2: v(-1.6, -0.5, 0.3),
    O2_0: v(0.55, 0, 0), O2_1: v(1.0, 0.1, 0), O2_2: v(1.7, 0.3, -0.2),
    H1_0: v(-1.05, -0.72, 0.15), H1_1: v(-1.6, -0.9, 0.3),
    H2_0: v(1.05, 0.1, 0.72), H2_1: v(-0.9, 0.55, 0.75), // 转移到 O1 上
  };
  const dyeMid = dye.midPos();
  const O2Attack = [dyeMid[0], dyeMid[1] + 0.75, dyeMid[2]];
  const O2End = [dyeMid[0] - 1.25, dyeMid[1] + 0.42, dyeMid[2] + 0.1];

  const handlers = [
    { // ① 展示：O–O 键闪烁
      update(p) {
        const pulse = 0.7 + 0.3 * Math.sin(p * Math.PI * 6);
        sys.bondOpacity(bOO, pulse);
        setLbl(lblBond, win(p, 0.15, 0.5) * (1 - win(p, 0.7, 1)));
        lblBond.position.set(0, 1.2, 0);
        dye.setOx(0);
      },
    },
    { // ② 断裂
      update(p, ctx) {
        const A = ctx.activeIdx;
        const stretch = win(p, 0.05, 0.35);
        if (A >= 1) {
          mv(sys, O1, P.O1_0, P.O1_1, stretch);
          mv(sys, O2, P.O2_0, P.O2_1, stretch);
          const q = win(p, 0.4, 0.7);
          mv(sys, H2, P.H2_0, P.H2_1, q, 0.8);
          mv(sys, O1, P.O1_1, P.O1_2, win(p, 0.6, 0.95));
          mv(sys, H1, P.H1_0, P.H1_1, win(p, 0.6, 0.95));
          mv(sys, O2, P.O2_1, P.O2_2, win(p, 0.6, 0.95));
        }
        bondBreak(sys, bOO, p, 0.3, 0.55);
        bondBreak(sys, bO2H2, p, 0.42, 0.62);
        bondForm(sys, bO1H2, p, 0.65, 0.85);
        const g = win(p, 0.65, 0.95);
        glowO.material.opacity = g * 0.9;
        glowO.position.copy(sys.atoms[O2].position);
        setLbl(lblO, g);
        lblO.position.copy(sys.atoms[O2].position).add(new THREE.Vector3(0.3, 1.1, 0));
        setLbl(lblH2O, win(p, 0.75, 1));
        lblH2O.position.copy(sys.atoms[O1].position).add(new THREE.Vector3(-0.3, 1.2, 0));
        flyPair(e1, e2, P.O2_0, P.H2_1, win(p, 0.4, 0.62), 0.7);
        if (ctx.playing && ctx.prevP < 0.5 && p >= 0.5) { sparks.burst(sys.atoms[O2].position, 30, 1.8, 0.8); ctx.stage.flash(0.18, 0.3); }
      },
    },
    { // ③ 氧化色素
      update(p, ctx) {
        const A = ctx.activeIdx;
        const go = win(p, 0.05, 0.45);
        if (A >= 2) {
          mv(sys, O2, P.O2_2, O2Attack, go, 0.6);
          const end = win(p, 0.7, 1);
          if (end > 0) mv(sys, O2, O2Attack, O2End, end, 0.3);
        }
        glowO.position.copy(sys.atoms[O2].position);
        lblO.position.copy(sys.atoms[O2].position).add(new THREE.Vector3(0.3, 1.1, 0));
        const hit = win(p, 0.5, 0.95);
        dye.setOx(hit);
        bondBreak(sys, dye.bonds[2], p, 0.55, 0.8);
        bondForm(sys, bCO, p, 0.75, 0.95);
        flyPair(e1, e2, dyeMid, O2Attack, win(p, 0.4, 0.6), 0.5);
        if (ctx.playing && ctx.prevP < 0.5 && p >= 0.5) { sparks.burst(new THREE.Vector3(...dyeMid), 40, 2.0, 0.9); ctx.stage.flash(0.22, 0.35); }
        if (A >= 2) {
          glowO.material.opacity = 0.9 * (1 - win(p, 0.7, 0.95));
          setLbl(lblO, 1 - win(p, 0.65, 0.9));
        }
      },
    },
    { // ④ 小结
      update(p, ctx) {
        if (ctx.activeIdx >= 3) setLbl(lblH2O, 1 - win(p, 0.3, 0.8));
      },
    },
  ];

  return {
    scene, sys, handlers,
    tick(dt, absT) { amb.tick(absT); sparks.update(dt); sys.tickStyle(dt); },
    setStyle(m) { sys.setStyle(m); },
  };
}

// SO₂ —— 场景构建（可逆：含加热复色步骤）
function buildMolSO2() {
  const scene = new THREE.Scene();
  W.addLights(scene);
  const floor = W.makeFloor(15); floor.position.y = -2.2; scene.add(floor);
  const sys = new W.MolSystem(scene);
  const amb = mkAmbient(scene, 5);

  const S = sys.addAtom('S', [0, 1.5, 0]);
  const Os1 = sys.addAtom('O', [-0.9, 0.75, 0]);
  const Os2 = sys.addAtom('O', [0.9, 0.75, 0]);
  const bSO1 = sys.addBond(S, Os1, 2);
  const bSO2 = sys.addBond(S, Os2, 2);
  const Ow = sys.addAtom('O', [2.8, 1.9, 0.4]);
  const Hw1 = sys.addAtom('H', [3.35, 2.5, 0.3]);
  const Hw2 = sys.addAtom('H', [2.3, 2.45, 0.85]);
  const bOwH1 = sys.addBond(Ow, Hw1, 1);
  const bOwH2 = sys.addBond(Ow, Hw2, 1);
  const bSOw = sys.addBond(S, Ow, 1); sys.bondVisible(bSOw, false, 0);
  const bOs1H = sys.addBond(Os1, Hw2, 1); sys.bondVisible(bOs1H, false, 0);
  const bOs2H = sys.addBond(Os2, Hw1, 1); sys.bondVisible(bOs2H, false, 0);

  const fuch = mkFuchsin(sys, [0, -1.7, 0]);
  const bSC = sys.addBond(S, fuch.center, 1); sys.bondVisible(bSC, false, 0);

  const lblH2SO3 = W.makeLabel('H₂SO₃ 亚硫酸', { size: 0.55 }); lblH2SO3.material.opacity = 0; sys.group.add(lblH2SO3);
  const lblFuch = W.makeLabel('品红（有色）', { color: '#ff8fbf', size: 0.55 }); lblFuch.material.opacity = 0; sys.group.add(lblFuch);
  const lblAdduct = W.makeLabel('无色加合物（不稳定）', { color: '#aab4c4', size: 0.55 }); lblAdduct.material.opacity = 0; sys.group.add(lblAdduct);
  const lblHeat = W.makeLabel('🔥 加热分解', { color: '#ffab6e', size: 0.6 }); lblHeat.material.opacity = 0; sys.group.add(lblHeat);
  const heatGlow = W.makeGlow('#ff7a3c', 4.5, 0); sys.group.add(heatGlow);
  heatGlow.position.set(0, -1.9, 0);
  const e1 = W.makeGlow('#7dd0ff', 0.4, 0.95), e2 = W.makeGlow('#7dd0ff', 0.4, 0.95);
  e1.material.opacity = 0; e2.material.opacity = 0; sys.group.add(e1, e2);
  const sparks = new W.Particles(scene, { color: 0xffab6e, size: 0.07 });

  const P = {
    S0: v(0, 1.5, 0), S1: v(0, 1.15, 0), S2: v(0, -0.55, 0),      // S2: 与品红结合位
    Os1_0: v(-0.9, 0.75, 0), Os1_1: v(-0.95, 0.4, 0.05), Os1_2: v(-0.95, -1.3, 0.05),
    Os2_0: v(0.9, 0.75, 0), Os2_1: v(0.95, 0.4, 0.05), Os2_2: v(0.95, -1.3, 0.05),
    Ow0: v(2.8, 1.9, 0.4), Ow1: v(1.55, 1.5, 0.25), Ow2: v(1.55, -0.2, 0.25),
    Hw1_0: v(3.35, 2.5, 0.3), Hw1_1: v(1.6, 0.85, 0.35), Hw1_2: v(1.6, -0.85, 0.35), // → Os2
    Hw2_0: v(2.3, 2.45, 0.85), Hw2_1: v(-1.55, 0.85, 0.3), Hw2_2: v(-1.55, -0.85, 0.3), // → Os1
  };

  const handlers = [
    { // ① 生成 H₂SO₃
      update(p, ctx) {
        const q1 = win(p, 0.05, 0.4);
        mv(sys, Ow, P.Ow0, P.Ow1, q1);
        const qh = win(p, 0.35, 0.72);
        mv(sys, Hw1, P.Hw1_0, P.Hw1_1, qh, 0.7);
        mv(sys, Hw2, P.Hw2_0, P.Hw2_1, qh, 0.7);
        bondBreak(sys, bOwH1, p, 0.4, 0.62);
        bondBreak(sys, bOwH2, p, 0.4, 0.62);
        bondForm(sys, bOs1H, p, 0.65, 0.85);
        bondForm(sys, bOs2H, p, 0.65, 0.85);
        bondForm(sys, bSOw, p, 0.5, 0.8);
        mv(sys, S, P.S0, P.S1, win(p, 0.45, 0.8));
        mv(sys, Os1, P.Os1_0, P.Os1_1, win(p, 0.45, 0.8));
        mv(sys, Os2, P.Os2_0, P.Os2_1, win(p, 0.45, 0.8));
        setLbl(lblH2SO3, win(p, 0.75, 1));
        lblH2SO3.position.copy(sys.atoms[S].position).add(new THREE.Vector3(0, 1.5, 0));
        setLbl(lblFuch, win(p, 0.3, 0.7));
        lblFuch.position.copy(fuch.glow.position).add(new THREE.Vector3(0, 1.35, 0));
        flyPair(e1, e2, P.Ow1, P.S1, win(p, 0.45, 0.7), 0.5);
        if (ctx.playing && ctx.prevP < 0.7 && p >= 0.7) sparks.burst(sys.atoms[S].position, 24, 1.3, 0.7);
        fuch.setOx(0);
      },
    },
    { // ② 化合褪色
      update(p, ctx) {
        const A = ctx.activeIdx;
        const q = win(p, 0.05, 0.5);
        if (A >= 1) {
          mv(sys, S, P.S1, P.S2, q);
          mv(sys, Os1, P.Os1_1, P.Os1_2, q);
          mv(sys, Os2, P.Os2_1, P.Os2_2, q);
          mv(sys, Ow, P.Ow1, P.Ow2, q);
          mv(sys, Hw1, P.Hw1_1, P.Hw1_2, q);
          mv(sys, Hw2, P.Hw2_1, P.Hw2_2, q);
        }
        bondForm(sys, bSC, p, 0.5, 0.75);
        const fade = win(p, 0.55, 0.95);
        fuch.setOx(fade);
        if (A >= 1) {
          setLbl(lblH2SO3, 1 - win(p, 0.3, 0.6));
          setLbl(lblFuch, 1 - win(p, 0.5, 0.8));
        }
        setLbl(lblAdduct, win(p, 0.7, 1));
        lblAdduct.position.set(0, 0.4, 0);
        if (ctx.playing && ctx.prevP < 0.55 && p >= 0.55) sparks.burst(new THREE.Vector3(0, -1.2, 0), 26, 1.4, 0.8);
      },
    },
    { // ③ 静置
      update(p, ctx) {
        if (ctx.activeIdx >= 2) {
          // 轻微"不稳定"颤动（确定性）
          const j = Math.sin(p * Math.PI * 8) * 0.03;
          sys.atoms[S].position.y = P.S2[1] + j;
          setLbl(lblAdduct, 1);
          lblAdduct.position.set(0, 0.4, 0);
        }
      },
    },
    { // ④ 加热复色
      update(p, ctx) {
        const A = ctx.activeIdx;
        const heat = win(p, 0.02, 0.3);
        heatGlow.material.opacity = heat * 0.85;
        heatGlow.scale.setScalar(3 + heat * 2.5);
        setLbl(lblHeat, heat * (1 - win(p, 0.55, 0.85)));
        lblHeat.position.set(0, -3.0, 0);
        if (A >= 3) {
          setLbl(lblAdduct, 1 - win(p, 0.2, 0.45));
          bondBreak(sys, bSC, p, 0.3, 0.55); // 跨步骤键
          const q = win(p, 0.45, 0.85);
          mv(sys, S, P.S2, P.S1, q);
          mv(sys, Os1, P.Os1_2, P.Os1_1, q);
          mv(sys, Os2, P.Os2_2, P.Os2_1, q);
          mv(sys, Ow, P.Ow2, P.Ow1, q);
          mv(sys, Hw1, P.Hw1_2, P.Hw1_1, q);
          mv(sys, Hw2, P.Hw2_2, P.Hw2_1, q);
          const restore = win(p, 0.5, 0.92);
          fuch.setOx(1 - restore);
          setLbl(lblFuch, restore);
          setLbl(lblH2SO3, win(p, 0.7, 0.95));
          lblH2SO3.position.copy(sys.atoms[S].position).add(new THREE.Vector3(0, 1.5, 0));
        }
        lblFuch.position.copy(fuch.glow.position).add(new THREE.Vector3(0, 1.35, 0));
        if (ctx.playing) {
          if (ctx.prevP < 0.3 && p >= 0.3) { ctx.stage.flash(0.15, 0.3); }
          if (p > 0.1 && p < 0.6 && Math.random() < 0.25) {
            sparks.emitOne(new THREE.Vector3((Math.random() - 0.5) * 2, -2.4, (Math.random() - 0.5) * 1.5),
              new THREE.Vector3((Math.random() - 0.5) * 0.4, 1.6 + Math.random(), 0), 0.9);
          }
        }
      },
    },
  ];

  return {
    scene, sys, handlers,
    tick(dt, absT) { amb.tick(absT); sparks.update(dt); sys.tickStyle(dt); },
    setStyle(m) { sys.setStyle(m); },
  };
}

// Na₂O₂ —— 场景构建
function buildMolNa2O2() {
  const scene = new THREE.Scene();
  W.addLights(scene);
  const floor = W.makeFloor(15); floor.position.y = -2.2; scene.add(floor);
  const sys = new W.MolSystem(scene);
  const amb = mkAmbient(scene, 4);

  // 两个 Na₂O₂ 单元：Na-O-O-Na
  const NaA1 = sys.addAtom('Na', [-3.4, 1.5, 0]);
  const OA1 = sys.addAtom('O', [-2.2, 1.5, 0]);
  const OA2 = sys.addAtom('O', [-1.0, 1.5, 0]);
  const NaA2 = sys.addAtom('Na', [0.2, 1.5, 0]);
  const bNaAO1 = sys.addBond(NaA1, OA1, 1);
  const bOOA = sys.addBond(OA1, OA2, 1);
  const bNaAO2 = sys.addBond(OA2, NaA2, 1);

  const NaB1 = sys.addAtom('Na', [-3.4, -0.5, 0.5]);
  const OB1 = sys.addAtom('O', [-2.2, -0.5, 0.5]);
  const OB2 = sys.addAtom('O', [-1.0, -0.5, 0.5]);
  const NaB2 = sys.addAtom('Na', [0.2, -0.5, 0.5]);
  const bNaBO1 = sys.addBond(NaB1, OB1, 1);
  const bOOB = sys.addBond(OB1, OB2, 1);
  const bNaBO2 = sys.addBond(OB2, NaB2, 1);

  // 两个水
  const OW1 = sys.addAtom('O', [1.9, 2.2, 0.3]);
  const HW1a = sys.addAtom('H', [1.5, 2.9, 0.2]);
  const HW1b = sys.addAtom('H', [2.6, 2.6, 0.7]);
  const bOW1a = sys.addBond(OW1, HW1a, 1);
  const bOW1b = sys.addBond(OW1, HW1b, 1);
  const OW2 = sys.addAtom('O', [1.9, -0.1, 0.7]);
  const HW2a = sys.addAtom('H', [1.5, 0.6, 0.6]);
  const HW2b = sys.addAtom('H', [2.6, 0.3, 1.1]);
  const bOW2a = sys.addBond(OW2, HW2a, 1);
  const bOW2b = sys.addBond(OW2, HW2b, 1);

  // 产物键（初始隐藏）：2 个新 O-H + O≡O
  const bOH_A1 = sys.addBond(OA1, HW1a, 1); sys.bondVisible(bOH_A1, false, 0);
  const bOH_A2 = sys.addBond(OA2, HW2a, 1); sys.bondVisible(bOH_A2, false, 0);
  const bO2new = sys.addBond(OB1, OB2, 2); sys.bondVisible(bO2new, false, 0);

  const dye = mkDye(sys, [3.8, -1.1, -0.9]);
  const OX = sys.addAtom('O', [0.9, 0.6, -0.4], { emissive: 0xffd54f, emissiveIntensity: 0.7 }); // 额外活性氧
  const bCO = sys.addBond(dye.carbons[2], OX, 1); sys.bondVisible(bCO, false, 0);

  const lblO2 = W.makeLabel('O₂ ↑', { color: '#9fd8ff', size: 0.6 }); lblO2.material.opacity = 0; sys.group.add(lblO2);
  const lblNaOH = W.makeLabel('4 NaOH', { size: 0.55 }); lblNaOH.material.opacity = 0; sys.group.add(lblNaOH);
  const lblO = W.makeLabel('[O] 活性氧', { color: '#ffd54f', size: 0.55 }); lblO.material.opacity = 0; sys.group.add(lblO);
  const glowO = W.makeGlow('#ffd54f', 2.0, 0); sys.group.add(glowO);
  const sparks = new W.Particles(scene, { color: 0xffb74d, size: 0.08 });
  const bubbles = new W.Particles(scene, { color: 0x9fd8ff, size: 0.09 });
  const heat = new THREE.PointLight(0xff8a3c, 0, 18); scene.add(heat);
  heat.position.set(-1.2, 1.2, 1.5);

  const P = {
    OA1_1: v(-2.6, 1.1, 0.2), NaA1_1: v(-3.6, 0.9, 0.45), HW1a_1: v(-2.4, 1.95, 0.15),
    OA2_1: v(-0.9, 2.1, 0.3), NaA2_1: v(0.15, 2.35, 0.55), HW2a_1: v(-0.85, 2.95, 0.25),
    OB1_1: v(-0.55, -0.15, 0.55), OB2_1: v(0.55, 0.05, 0.45), // O₂ 靠近
    OW1_1: v(2.5, 1.7, 0.5), NaB1_1: v(3.35, 1.35, 0.75),
    OW2_1: v(2.5, -0.6, 0.9), NaB2_1: v(3.35, -0.95, 1.1),
    NaB1_0: v(-3.4, -0.5, 0.5), NaB2_0: v(0.2, -0.5, 0.5),
    NaA1_0: v(-3.4, 1.5, 0), NaA2_0: v(0.2, 1.5, 0),
    OA1_0: v(-2.2, 1.5, 0), OA2_0: v(-1.0, 1.5, 0),
    OB1_0: v(-2.2, -0.5, 0.5), OB2_0: v(-1.0, -0.5, 0.5),
    OW1_0: v(1.9, 2.2, 0.3), OW2_0: v(1.9, -0.1, 0.7),
    HW1a_0: v(1.5, 2.9, 0.2), HW1b_0: v(2.6, 2.6, 0.7),
    HW2a_0: v(1.5, 0.6, 0.6), HW2b_0: v(2.6, 0.3, 1.1),
    W1mid: v(1.35, 1.95, 0.25), W2mid: v(1.35, -0.05, 0.6),
    HW1a_mid: v(1.0, 2.6, 0.15), HW1b_mid: v(2.05, 2.35, 0.6),
    HW2a_mid: v(1.0, 0.65, 0.5), HW2b_mid: v(2.05, 0.35, 1.0),
    HW1b_1: v(2.9, 2.15, 0.9), HW2b_1: v(2.9, -0.15, 1.3),
    O2up: v(0.3, 4.2, 0.3), O2up2: v(1.1, 4.35, 0.1),
    OX0: v(0.9, 0.6, -0.4),
  };
  const dyeMid = dye.midPos();
  const OXAttack = [dyeMid[0], dyeMid[1] + 0.75, dyeMid[2]];
  const OXEnd = [dyeMid[0] - 1.25, dyeMid[1] + 0.42, dyeMid[2] + 0.1];

  const handlers = [
    { // ① 遇水
      update(p) {
        const q = win(p, 0.1, 0.8);
        mv(sys, OW1, P.OW1_0, P.W1mid, q);
        mv(sys, HW1a, P.HW1a_0, P.HW1a_mid, q);
        mv(sys, HW1b, P.HW1b_0, P.HW1b_mid, q);
        mv(sys, OW2, P.OW2_0, P.W2mid, q);
        mv(sys, HW2a, P.HW2a_0, P.HW2a_mid, q);
        mv(sys, HW2b, P.HW2b_0, P.HW2b_mid, q);
        // Na₂O₂ 轻微颤动预示不稳定
        const j = Math.sin(p * Math.PI * 6) * 0.02 * p;
        sys.atoms[OA1].position.set(P.OA1_0[0], P.OA1_0[1] + j, P.OA1_0[2]);
        sys.atoms[OA2].position.set(P.OA2_0[0], P.OA2_0[1] - j, P.OA2_0[2]);
        dye.setOx(0);
      },
    },
    { // ② 剧烈反应
      update(p, ctx) {
        const A = ctx.activeIdx;
        if (ctx.playing && ctx.prevP < 0.12 && p >= 0.12) {
          ctx.stage.flash(0.5, 0.5); ctx.stage.shake(0.12, 0.6);
          sparks.burst(new THREE.Vector3(-1.5, 0.8, 0.3), 60, 2.6, 1.0);
        }
        heat.intensity = 40 * Math.sin(clamp01(p) * Math.PI);
        bondBreak(sys, bNaAO1, p, 0.15, 0.4);
        bondBreak(sys, bNaAO2, p, 0.15, 0.4);
        bondBreak(sys, bNaBO1, p, 0.15, 0.4);
        bondBreak(sys, bNaBO2, p, 0.15, 0.4);
        bondBreak(sys, bOOA, p, 0.25, 0.5);
        bondBreak(sys, bOOB, p, 0.25, 0.5);
        bondBreak(sys, bOW1a, p, 0.35, 0.55);
        bondBreak(sys, bOW2a, p, 0.35, 0.55);
        bondForm(sys, bOH_A1, p, 0.6, 0.8);
        bondForm(sys, bOH_A2, p, 0.6, 0.8);
        bondForm(sys, bO2new, p, 0.65, 0.9);
        if (A >= 1) {
          const q = win(p, 0.3, 0.8);
          // A 单元两个 O 各得一个 H → 2 OH⁻
          mv(sys, OA1, P.OA1_0, P.OA1_1, q); mv(sys, OA2, P.OA2_0, P.OA2_1, q);
          mv(sys, HW1a, P.HW1a_mid, P.HW1a_1, q, 0.8);
          mv(sys, HW2a, P.HW2a_mid, P.HW2a_1, q, 0.8);
          // Na⁺ 迁移配对
          mv(sys, NaA1, P.NaA1_0, P.NaA1_1, win(p, 0.5, 0.9));
          mv(sys, NaA2, P.NaA2_0, P.NaA2_1, win(p, 0.5, 0.9));
          mv(sys, NaB1, P.NaB1_0, P.NaB1_1, win(p, 0.5, 0.9));
          mv(sys, NaB2, P.NaB2_0, P.NaB2_1, win(p, 0.5, 0.9));
          // 剩余水分子 + H 组成另 2 个 NaOH
          mv(sys, OW1, P.W1mid, P.OW1_1, q);
          mv(sys, HW1b, P.HW1b_mid, P.HW1b_1, q);
          mv(sys, OW2, P.W2mid, P.OW2_1, q);
          mv(sys, HW2b, P.HW2b_mid, P.HW2b_1, q);
          // B 单元两个 O 结合成 O₂
          mv(sys, OB1, P.OB1_0, P.OB1_1, q);
          mv(sys, OB2, P.OB2_0, P.OB2_1, q);
        }
        setLbl(lblNaOH, win(p, 0.75, 1));
        lblNaOH.position.set(-0.8, 3.4, 0.3);
      },
    },
    { // ③ O₂ 逸出
      update(p, ctx) {
        const A = ctx.activeIdx;
        const q = win(p, 0.1, 0.95);
        if (A >= 2) {
          mv(sys, OB1, P.OB1_1, P.O2up, q);
          mv(sys, OB2, P.OB2_1, P.O2up2, q);
        }
        setLbl(lblO2, win(p, 0.3, 0.7));
        lblO2.position.copy(sys.atoms[OB1].position).add(new THREE.Vector3(0.8, 0.6, 0));
        heat.intensity = 0;
        if (ctx.playing && p > 0.1 && p < 0.9 && Math.random() < 0.35) {
          bubbles.emitOne(
            new THREE.Vector3(sys.atoms[OB1].position.x + (Math.random() - 0.5) * 0.5, sys.atoms[OB1].position.y - 0.6, sys.atoms[OB1].position.z + (Math.random() - 0.5) * 0.5),
            new THREE.Vector3(0, 1.2 + Math.random() * 0.8, 0), 0.8);
        }
      },
    },
    { // ④ [O] 漂白
      update(p, ctx) {
        const A = ctx.activeIdx;
        if (A >= 3) {
          setLbl(lblO2, 1 - win(p, 0.05, 0.3));
          setLbl(lblNaOH, 1 - win(p, 0.3, 0.7));
        }
        const appear = win(p, 0.02, 0.2);
        sys.atoms[OX].material.emissiveIntensity = 0.7;
        const go = win(p, 0.1, 0.5);
        if (A >= 3) mv(sys, OX, P.OX0, OXAttack, go, 0.6);
        glowO.material.opacity = appear * 0.9 * (1 - win(p, 0.7, 0.95));
        glowO.position.copy(sys.atoms[OX].position);
        setLbl(lblO, appear * (1 - win(p, 0.6, 0.85)));
        lblO.position.copy(sys.atoms[OX].position).add(new THREE.Vector3(0.3, 1.1, 0));
        const hit = win(p, 0.55, 0.95);
        dye.setOx(hit);
        bondBreak(sys, dye.bonds[2], p, 0.6, 0.82);
        const end = win(p, 0.72, 1);
        if (A >= 3 && end > 0) mv(sys, OX, OXAttack, OXEnd, end, 0.3);
        bondForm(sys, bCO, p, 0.78, 0.95);
        if (ctx.playing && ctx.prevP < 0.55 && p >= 0.55) { sparks.burst(new THREE.Vector3(...dyeMid), 40, 2.0, 0.9); ctx.stage.flash(0.22, 0.35); }
      },
    },
  ];

  return {
    scene, sys, handlers,
    tick(dt, absT) { amb.tick(absT); sparks.update(dt); bubbles.update(dt); sys.tickStyle(dt); },
    setStyle(m) { sys.setStyle(m); },
  };
}

export const MOL_BUILDERS = {
  naclo: buildMolNaClO,
  h2o2: buildMolH2O2,
  so2: buildMolSO2,
  na2o2: buildMolNa2O2,
};
