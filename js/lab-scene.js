import * as T from 'three';
import { OrbitControls } from '../assets/OrbitControls.js';
import { Density } from './electrons.js';
import { Envelope } from './envelope.js';
import { ELEMENTS, finish, rgb, solution, Sparks } from './optics.js';
import { bondState, changes, smooth, timeline } from './choreography.js';

const V = T.Vector3;
const Y = new V(0, 1, 0),
  Z = new V(0, 0, 1);
const mint = [0.23, 1, 0.79],
  gold = [1, 0.68, 0.24],
  violet = [0.68, 0.33, 1],
  ice = [0.13, 0.53, 1],
  pink = [1, 0.12, 0.5];
const WHITE = rgb('#e7f4ff'),
  ROD = rgb('#bbd7ef');
const colors = Object.fromEntries(Object.entries(ELEMENTS).map(([el, e]) => [el, rgb(e.color)]));
const direction = new V(),
  middle = new V(),
  q = new T.Quaternion(),
  matrix = new T.Matrix4(),
  scale = new V();
const tip = new V(),
  temp = new V(),
  offset = new V();
const coord = (p) => new V().fromArray(p);
const keySites = {
  naclo: ['l-c3', 'r-c3'],
  h2o2: ['l-c3', 'r-c3'],
  so2: ['f-center'],
  na2o2: ['a-o1', 'a-o2', 'b-o1', 'b-o2'],
};
function ends(endpoint, pos) {
  if (typeof endpoint === 'string') return pos[endpoint];
  if (Array.isArray(endpoint)) return coord(endpoint);
  return endpoint.atoms.reduce((p, id) => p.add(pos[id]), new V()).divideScalar(endpoint.atoms.length);
}
function batch(geometry, shader, n) {
  const b = new T.InstancedMesh(geometry, shader, n);
  b.frustumCulled = false;
  b.instanceMatrix.setUsage(T.DynamicDrawUsage);
  b.setColorAt(0, WHITE);
  b.instanceColor.setUsage(T.DynamicDrawUsage);
  return b;
}
function commit(b) {
  b.instanceMatrix.needsUpdate = b.instanceColor.needsUpdate = true;
  b.boundingSphere = null;
}
function arc(a, b, side, camRight, eye) {
  const diff = b.clone().sub(a),
    len = diff.length();
  const lift = eye.clone().cross(diff).normalize();
  if (lift.dot(camRight) * side < 0) lift.negate();
  const c = a
    .clone()
    .lerp(b, 0.5)
    .addScaledVector(lift, Math.min(1.78, len * 0.65))
    .addScaledVector(eye, Math.min(1.5, len * 0.65 + 0.4));
  return new T.QuadraticBezierCurve3(a, c, b);
}

export class LabScene {
  constructor(mount, frame, onPick, onManual) {
    const renderer = (this.renderer = new T.WebGLRenderer({
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
    }));
    const canvas = renderer.domElement;
    mount.append(canvas);
    this.mount = mount;
    this.frame = frame;
    this.scene = new T.Scene();
    this.cam = new T.PerspectiveCamera(34, 1, 0.05, 140);
    this.cam.position.set(0, 0, 12);
    this.liquid = solution(this.scene);
    this.controls = new OrbitControls(this.cam, canvas);
    this.controls.enablePan = false;
    this.controls.rotateSpeed = 0.72;
    this.controls.maxDistance = 68;
    this.controls.minDistance = 2.4;
    this.controls.addEventListener('start', onManual);
    this.controls.addEventListener('change', () => (this.dirty = true));
    const ray = new T.Raycaster();
    let start;
    canvas.addEventListener('pointerdown', (e) => {
      start = e.isPrimary ? [e.clientX, e.clientY] : null;
    });
    canvas.addEventListener('pointerup', (e) => {
      if (!start || Math.hypot(e.clientX - start[0], e.clientY - start[1]) > 5) return;
      const box = canvas.getBoundingClientRect();
      ray.setFromCamera(
        {
          x: ((e.clientX - box.left) * 2) / box.width - 1,
          y: 1 - ((e.clientY - box.top) * 2) / box.height,
        },
        this.cam,
      );
      const hit = ray.intersectObject(this.atoms, false)[0];
      onPick(hit ? this.ids[hit.instanceId] : null);
    });
    const ball = new T.SphereGeometry(1, 44, 28);
    this.nb = Array.from({ length: 4 }, (_, i) => {
      const attribute = new T.InstancedBufferAttribute(new Float32Array(3 * 64), 3);
      ball.setAttribute('nb' + i, attribute);
      return attribute;
    });
    this.atoms = batch(ball, finish(), 64);
    this.rods = batch(new T.CylinderGeometry(1, 1, 1, 18, 1, true), finish(true), 280);
    this.surface = new Envelope();
    this.cloud = new Density();
    this.scene.add(this.cloud);
    this.stars = new Sparks();
    this.tips = batch(new T.ConeGeometry(1, 1, 20), new T.MeshBasicMaterial(), 6);
    this.scene.add(this.atoms, this.rods, this.surface.group, this.stars, this.tips);
    this.eye = new V();
    this.right = new V();
    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(mount);
    this.observer.observe(frame);
    this.resize();
  }
  resize() {
    const a = this.mount.getBoundingClientRect(),
      b = this.frame.getBoundingClientRect();
    if (!a.width || !a.height) return;
    const { width: w, height: h } = a;
    this.ratio = Math.min(devicePixelRatio, 2, Math.sqrt(2500000 / (w * h)));
    this.renderer.setPixelRatio(this.ratio);
    this.renderer.setSize(w, h, false);
    this.cam.setViewOffset(
      w,
      h,
      w / 2 - b.left + a.left - b.width / 2,
      h / 2 - b.top + a.top - b.height / 2,
      w,
      h,
    );
    this.focal = (0.5 * h) / Math.tan((this.cam.fov * Math.PI) / 360);
    this.width = w;
    this.height = h;
    this.fw = b.width;
    this.fh = b.height;
    this.dirty = true;
  }
  load(r) {
    this.reaction = r;
    this.steps = timeline(r);
    this.sites = keySites[r.id];
    this.ids = Object.keys(r.atoms);
    this.atoms.count = this.ids.length;
    this.pos = Object.fromEntries(this.ids.map((id) => [id, new V()]));
    this.radii = Object.fromEntries(this.ids.map((id) => [id, ELEMENTS[r.atoms[id]].radius]));
    this.network = this.steps[0].pairs.filter(({ a, b }) => {
      if (r.id === 'na2o2') return /^[ab]-o/.test(a) && /^[ab]-o/.test(b);
      if (r.id === 'so2') return a.startsWith('f-') && b.startsWith('f-');
      return [a, b].every((id) => /^[lr]-(c|n$)/.test(id));
    });
    this.surface.load(r, ELEMENTS);
    this.dirty = true;
  }
  zoom(factor) {
    const delta = this.cam.position.clone().sub(this.controls.target);
    delta.setLength(T.MathUtils.clamp(delta.length() * factor, 2.4, 68));
    this.cam.position.copy(this.controls.target).add(delta);
    this.controls.update();
  }
  // Fit the current structure inside the unobscured part of the stage, allowing
  // for depth, perspective, sphere radius, phone portrait and cinematic crops.
  compose(s, time, mode, selected) {
    const narrow = this.fw < this.fh * 1.2;
    const { close, detail, soda, sulfur } = s;
    const phase = time * 0.18;
    const yaw =
      -0.34 +
      0.14 * Math.sin(phase) +
      0.54 * close +
      0.45 * detail -
      (this.focus && sulfur ? 0.68 * detail : 0);
    const active = s.i + s.f;
    const exchange = smooth(active, 1.44, 2.22) - smooth(active, 3.06, 3.7);
    const pitch =
      0.52 +
      0.12 * Math.cos(0.81 * phase) +
      0.26 * close -
      0.21 * detail +
      (this.focus ? (sulfur ? -0.55 : 0.85 - 0.93 * exchange) : 0);
    const eye = new V(yaw, pitch, 1).normalize();
    const right = Y.clone().cross(eye).normalize(),
      up = eye.clone().cross(right);
    const center = new V(),
      box = new T.Box3(),
      local = new V();
    for (const id of this.ids) {
      const p = this.pos[id];
      const size = this.radii[id] + (mode === 'surface' ? 0.2 : 0.02);
      local.set(p.dot(right), p.dot(up), p.dot(eye));
      box.expandByPoint(local.addScalar(size));
      box.expandByPoint(local.addScalar(-2 * size));
    }
    const mid = box.getCenter(new V());
    center.addScaledVector(right, mid.x).addScaledVector(up, mid.y).addScaledVector(eye, mid.z);
    let dist = 0;
    for (const id of this.ids) {
      local.subVectors(this.pos[id], center);
      const size = this.radii[id] + (mode === 'surface' ? 0.23 : 0.065);
      dist = Math.max(
        dist,
        local.dot(eye) +
          2 *
            this.focal *
            Math.max(
              (Math.abs(local.dot(right)) + size) / this.fw,
              (Math.abs(local.dot(up)) + size) / this.fh,
            ),
      );
    }
    let push = soda
      ? 0.16 * detail + 0.04 * close
      : sulfur
        ? 0.3 * detail + 0.12 * close
        : 0.28 * detail + 0.31 * close;
    if (narrow) push *= 0.9;
    if (selected) {
      center.lerp(this.pos[selected], 0.3);
      push = 0.19;
    } else if (sulfur) {
      center.lerp(this.pos['f-center'], 0.7 * detail);
    } else if (soda) {
      center.lerp(this.pos['a-o1'], 0.08 * close);
    }
    if (!this.focus && mode === 'film' && sulfur) push += 0.07 * detail;
    if (this.focus) {
      const origin = sulfur ? this.pos['f-center'] : soda ? this.pos['a-o1'] : this.pos['l-c3'];
      const partner = sulfur ? this.pos['s-center'] : soda ? this.pos['a-o2'] : this.pos['r-c3'];
      const site = origin.clone().lerp(partner, 0.5);
      if (!sulfur && !soda) site.lerp(this.pos['l-addedO'], exchange * 0.48);
      if (soda && detail > 0.01) site.lerp(this.pos['b-o1'], detail * 0.57);
      if (selected) site.copy(this.pos[selected]);
      center.copy(site);
      const span = soda
        ? 2.9 + detail * 3.5
        : sulfur
          ? Math.max(3.1, origin.distanceTo(partner) + 1.6)
          : 2.7 + exchange * 1.2 + 1.09 * smooth(active, 3.2, 3.86);
      dist =
        this.focal *
        Math.max(span / this.fw, (soda ? 2.6 : sulfur ? 2.36 : 1.95 + 2.06 * exchange) / this.fh);
      push = 0;
    }
    this.controls.target.copy(center);
    this.cam.position.copy(center).addScaledVector(eye, dist * (1 - push));
    this.controls.update();
  }
  project(p) {
    const q = p.clone().project(this.cam);
    return { x: ((1 + q.x) * this.width) / 2, y: ((1 - q.y) * this.height) / 2 };
  }
  draw(p, time, mode, follow, selected) {
    const s = changes(this.reaction, p);
    const { i, mix, sulfur, soda, dye } = s;
    const { prev, next, pairs, flows } = this.steps[i];
    const attention = this.focus && !sulfur && !soda ? smooth(p, 1.39, 2.03) - smooth(p, 3.05, 3.57) : 0;
    const involved = (id) => /^l-(c3|addedO|chlorine|waterO|movingH|waterH)$/.test(id);
    const { pos, atoms, rods, tips, stars, cam } = this;
    const surface = mode === 'surface',
      cinematic = mode === 'film';
    this.dirty = false;
    const shade = sulfur ? pink : soda ? mint : ice;
    const neighbours = {};
    for (const id of this.ids) {
      pos[id].fromArray(prev[id]).lerp(temp.fromArray(next[id]), mix);
      neighbours[id] = [];
    }
    if (follow) this.compose(s, time, mode, selected);
    cam.updateMatrixWorld();
    this.eye.setFromMatrixColumn(cam.matrixWorld, 2);
    this.right.setFromMatrixColumn(cam.matrixWorld, 0);
    this.liquid(time, this.width / this.height, this.ratio, sulfur ? 1 : soda ? 2 : 0, soda ? 0.86 : dye);
    this.surface.group.visible = surface;
    if (surface) this.surface.update((id) => pos[id]);
    atoms.visible = rods.visible = !surface;
    rods.count = tips.count = 0;
    const hot = (cinematic && i === 3) || (cinematic && sulfur && i === 2);
    if (!surface)
      for (const pair of pairs) {
        const { a, b } = pair;
        const state = bondState(pair, mix);
        const { reach, hot: heat } = state;
        const orbital =
          cinematic &&
          this.focus &&
          ((this.sites.includes(a) && this.sites.includes(b)) ||
            [a, b].some((x) => x.endsWith('addedO')));
        const order = orbital ? 1 : state.order;
        if (reach < 0.003) continue;
        if (reach > 0.5) {
          neighbours[a].push(b);
          neighbours[b].push(a);
        }
        const A = pos[a],
          B = pos[b],
          d = A.distanceTo(B);
        const thick = (order > 1 ? 0.036 : 0.05) * (cinematic ? 0.73 : 1);
        direction.subVectors(B, A).normalize();
        q.setFromUnitVectors(Y, direction);
        offset
          .crossVectors(direction, this.eye)
          .normalize()
          .multiplyScalar(0.079 * (order - 1));
        const featured = this.sites.includes(a) && this.sites.includes(b);
        const color = ROD.clone();
        if (featured && cinematic) color.setRGB(1.55, 0.82, 0.16);
        if (attention && !(involved(a) && involved(b))) color.multiplyScalar(1 - attention * 0.65);
        if (heat && cinematic)
          color.lerp(rgb(heat < 0 ? '#ff803d' : '#52ffcd').multiplyScalar(3), Math.abs(heat));
        for (let side = 0; side < (order > 1 ? 2 : 1); side++) {
          for (let half = 0; half < 2; half++) {
            middle
              .copy(half ? B : A)
              .lerp(half ? A : B, 0.25 * reach)
              .addScaledVector(offset, side ? 1 : -1);
            const width = thick * Math.sqrt(reach);
            scale.set(width, d * 0.505 * reach, width);
            rods.setMatrixAt(rods.count, matrix.compose(middle, q, scale));
            rods.setColorAt(rods.count++, color);
          }
        }
        if (cinematic && heat) {
          const light = heat < 0 ? gold : mint;
          for (let k = 0; k < 2; k++) {
            tip.copy(k ? A : B).lerp(k ? B : A, 0.5 * reach);
            stars.dot(tip, 0.94, light, 0.65 * Math.abs(heat));
            stars.dot(tip, 0.19, light, 1.2 * Math.abs(heat));
          }
        }
      }
    this.ids.forEach((id, j) => {
      const r = this.radii[id],
        symbol = this.reaction.atoms[id];
      const selectedHere = selected === id;
      const size =
        r *
        (selectedHere ? 1.07 : 1) *
        (cinematic ? 0.865 : 1) *
        (surface ? 1.48 : 1) *
        (involved(id) ? 1 : 1 - attention * 0.27);
      atoms.setMatrixAt(j, matrix.makeScale(size, size, size).setPosition(pos[id]));
      const color = colors[symbol].clone();
      if (selected && !selectedHere) color.multiplyScalar(0.68);
      if (attention && !involved(id)) color.multiplyScalar(1 - attention * 0.66);
      if (selectedHere) color.lerp(WHITE, 0.35).multiplyScalar(1.16);
      atoms.setColorAt(j, color);
      for (let k = 0; k < 4; k++) {
        const nb = neighbours[id][k];
        if (nb) temp.subVectors(pos[nb], pos[id]);
        else temp.set(0, 0, 0);
        this.nb[k].setXYZ(j, temp.x, temp.y, temp.z);
      }
      if (cinematic && ['Cl', 'O', 'S', 'N'].includes(symbol)) {
        stars.dot(pos[id], r * 6.1, colors[symbol].toArray(), 0.17);
      }
    });
    for (const nb of this.nb) nb.needsUpdate = true;
    commit(atoms);
    commit(rods);
    atoms.material.uniforms.time.value = time;
    this.cloud.visible = cinematic;
    if (cinematic) {
      this.cloud.update(pos, s, time, this.focal * this.ratio, this.steps[i], this.focus);
      this.field(time, shade, dye, soda);
      if (hot && mix > 0 && mix < 1 && !this.focus) this.flash(s);
      if (s.charge > 0)
        flows.forEach((flow, j) => {
          if (
            flow.kind === 'pair' ||
            (this.focus && sulfur && i >= 2) ||
            (this.focus && !soda && !sulfur && j > 0)
          )
            return; // the sulfur lone pair already morphs in 3D
          if (this.focus && this.reaction.id === 'h2o2' && flow.kind === 'electron') {
            flow.to.atoms.forEach((id, k) => this.flow({ ...flow, to: id, single: true }, k, s));
          } else this.flow(flow, j, s);
        });
    }
    if (selected) this.trace(selected, s);
    commit(tips);
    stars.flush(this.focal * this.ratio);
    this.renderer.render(this.scene, cam);
    return selected ? this.project(pos[selected]) : null;
  }
  // The light field follows the conjugated framework and fades as that
  // connection is lost. It illustrates connectivity, not an orbital solution.
  field(time, tint, amount, soda) {
    if (amount < 0.001 || soda) return;
    amount *= this.focus ? 0.38 : 0.84;
    const { pos, stars } = this;
    const wave = time * 1.43;
    for (const { a, b } of this.network) {
      const A = pos[a],
        B = pos[b];
      const strong = soda || (this.sites.includes(a) && this.sites.includes(b));
      if (strong) continue;
      for (let j = 0; j < 10; j++) {
        const p = middle.copy(A).lerp(B, j * 0.1);
        const amp = 0.64 + 0.31 * Math.sin(3 * p.x - wave + 1.35 * p.y);
        stars.dot(p, strong ? 1.7 : 1.19, tint, (strong ? 0.096 : 0.036) * amount * amp);
        for (let side = -1; side <= 1; side += 2) {
          const shift = side * 0.285;
          temp.copy(p);
          temp.z += shift + 0.048 * Math.sin(4 * p.x + 2 * p.y - wave);
          temp.y += shift * 0.37 * Math.cos(2 * p.x - wave * 0.6);
          stars.dot(temp, strong ? 0.5 : 0.4, tint, amount * 0.075 * amp);
        }
      }
    }
    for (const id of this.sites) {
      const p = pos[id];
      stars.dot(p, 1.86, tint, 0.23 * amount);
      stars.dot(p, 0.93, tint, 0.16 * amount);
    }
  }
  flow({ kind, from, to, single }, j, s) {
    const { stars, pos, tips } = this;
    const a = ends(from, pos),
      b = ends(to, pos);
    if (a.distanceTo(b) < 0.22) return;
    const curve = arc(a, b, single ? (j % 2 ? -1 : 1) : j % 2 ? 1 : -1, this.right, this.eye);
    const tint = kind === 'electron' ? violet : kind === 'pair' ? gold : mint;
    const intensity = s.charge;
    const end = 0.875;
    if (kind === 'electron') {
      const across = this.eye.clone().cross(b.clone().sub(a)).normalize();
      for (let k = 0; k < 365; k++) {
        const u = 0.065 + 0.82 * (k / 365);
        curve.getPoint(u, temp);
        const radius = (0.05 + 0.074 * Math.sin(u * Math.PI)) * (0.48 + 0.48 * Math.sin(12.6 * u));
        const theta = u * 16.4 - s.f * 17.4 + (k % 3) * 2.094;
        temp
          .addScaledVector(across, radius * Math.cos(theta))
          .addScaledVector(this.eye, radius * Math.sin(theta));
        stars.dot(temp, 0.038, tint, 0.29 * intensity);
        temp
          .addScaledVector(across, 0.112 * Math.sin(k * 2.78))
          .addScaledVector(this.eye, 0.119 * Math.cos(k * 3.73));
        stars.dot(temp, 0.033, tint, 0.33 * intensity);
      }
    }
    for (let k = 0; k <= 72; k++) {
      curve.getPoint(0.066 + (end - 0.066) * (k / 72), temp);
      stars.dot(temp, 0.22, tint, intensity * 0.09);
      stars.dot(temp, 0.077, tint, intensity * 0.47);
    }
    curve.getPoint(end, tip);
    q.setFromUnitVectors(Y, curve.getTangent(end));
    tips.setMatrixAt(
      tips.count,
      matrix.compose(tip, q, scale.set(0.088, 0.205, 0.088).multiplyScalar(intensity)),
    );
    tips.setColorAt(tips.count++, new T.Color().setRGB(...tint));
    for (let k = 0; k < (kind === 'proton' || single ? 1 : 2); k++) {
      const u = 0.123 + 0.593 * ((s.f * 2.75) % 1) + 0.088 * k;
      for (let trail = 0; trail < 16; trail++) {
        curve.getPoint(Math.max(0.1, u - trail * 0.008), tip);
        stars.dot(tip, 0.104, tint, intensity * (1 - trail / 16) * 0.38);
      }
      curve.getPoint(u, tip);
      stars.dot(tip, 0.69, tint, intensity * 0.64);
      stars.dot(tip, 0.193, tint, intensity * 1.9);
      stars.dot(tip, 0.113, [1, 1, 1], intensity * 2);
    }
  }
  flash(s) {
    const amp = Math.sin(Math.PI * s.mix);
    for (const id of this.sites) {
      const p = this.pos[id];
      const tint = s.mix < 0.5 ? gold : mint;
      this.stars.dot(p, 1.8, tint, 0.58 * amp);
      for (let j = 0; j < 68; j++) {
        const t = j * 2.39996,
          radius = (0.17 + 0.83 * ((j * 0.618) % 1)) * s.mix;
        temp
          .set(Math.cos(t), Math.sin(t), Math.sin(t * 7.2))
          .multiplyScalar(radius)
          .add(p);
        this.stars.dot(temp, 0.041 + (0.078 * (j % 3)) / 3, tint, amp * 0.9);
      }
    }
  }
  trace(id, s) {
    const { stars, pos } = this;
    stars.dot(pos[id], 2.15, gold, 0.48);
    stars.dot(pos[id], 1.21, gold, 1.08);
    for (let j = 1; j <= s.i; j++) {
      const a = coord(this.steps[j].prev[id]);
      const b = j === s.i ? pos[id] : coord(this.steps[j].next[id]);
      if (a.distanceTo(b) < 0.08) continue;
      const count = Math.ceil(a.distanceTo(b) * 13);
      for (let k = 0; k < count; k++) {
        stars.dot(temp.copy(a).lerp(b, k / count), 0.066, gold, 0.36 + (0.5 * k) / count);
      }
    }
  }
}
