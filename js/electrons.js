import * as T from 'three';
import { smooth } from './choreography.js';

// A schematic valence-density layer. Samples represent a distribution, not
// particles with fixed paths. Two lobes of a pi bond share a single pair.
const V = T.Vector3,
  X = new V(1, 0, 0),
  Z = new V(0, 0, 1);
const cyan = [0.09, 0.85, 1],
  amber = [1, 0.57, 0.12],
  lilac = [0.63, 0.32, 1],
  rose = [1, 0.09, 0.39];
const along = new V(),
  mid = new V(),
  up = new V(),
  normal = new V(),
  matrix = new T.Matrix4();
const MAX = 28,
  N = 750;
export class Density extends T.Group {
  constructor() {
    super();
    const attr = (size) =>
      new T.InstancedBufferAttribute(new Float32Array(MAX * size), size).setUsage(T.DynamicDrawUsage);
    const ellipsoid = new T.SphereGeometry(1, 42, 28);
    const strength = attr(1);
    ellipsoid.setAttribute('intensity', strength);
    const uniform = { clock: { value: 0 }, scale: { value: 0 } };
    const additive = {
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
      uniforms: uniform,
    };
    const veil = new T.ShaderMaterial({
      ...additive,
      vertexShader: `
        attribute float intensity;
        varying vec3 local, color, n, v;
        void main(){
          local=position;
          color=instanceColor*intensity;
          vec4 p=modelViewMatrix*instanceMatrix*vec4(position,1.);
          v=-p.xyz;
          mat3 m=mat3(instanceMatrix);
          vec3 lengths=vec3(dot(m[0],m[0]),dot(m[1],m[1]),dot(m[2],m[2]));
          n=normalMatrix*m*(normal/max(lengths,vec3(.00001)));
          gl_Position=projectionMatrix*p;
        }`,
      fragmentShader: `
        uniform float clock;
        varying vec3 local,color,n,v;
        void main(){
          float a=abs(dot(normalize(n),normalize(v)));
          float r=pow(1.-a,2.);
          float ripple=pow(.5+.5*sin(local.x*29.+clock*1.3+local.y*3.),5.);
          float strength=.065+.61*r+.15*ripple*(r+.18)+.10*a*a;
          gl_FragColor=vec4(color*strength,1.);
        }`,
    });
    this.lobes = new T.InstancedMesh(ellipsoid, veil, MAX);
    this.lobes.setColorAt(0, new T.Color());
    this.lobes.frustumCulled = false;
    this.lobes.renderOrder = 1;
    const grain = new T.InstancedBufferGeometry();
    const sample = [];
    // Fixed seeds make reversing a reaction spatially reproducible.
    let z = 7907;
    const rnd = () => (z = (Math.imul(z, 1664525) + 1013904223) >>> 0) / 4294967296;
    for (let i = 0; i < N; i++) {
      const r = 0.995 * Math.pow(rnd(), 0.475),
        h = rnd() * 2 - 1,
        phi = rnd() * 6.283;
      const xz = Math.sqrt(1 - h * h) * r;
      sample.push(Math.sin(phi) * xz, h * r, Math.cos(phi) * xz);
    }
    grain.setAttribute('position', new T.Float32BufferAttribute(sample, 3));
    grain.setAttribute('intensity', strength);
    grain.setAttribute('xform', this.lobes.instanceMatrix);
    grain.setAttribute('tint', this.lobes.instanceColor);
    const spray = new T.ShaderMaterial({
      ...additive,
      vertexShader: `
        uniform float scale,clock;
        attribute mat4 xform;
        attribute vec3 tint;
        attribute float intensity;
        varying vec3 glow;
        void main(){
          vec3 p=position;
          float seed=p.x*41.+p.z*77.;
          float f=.56+.44*sin(seed+clock*1.5);
          p+=.038*vec3(sin(seed+clock),cos(seed*5.+clock),sin(seed-clock*.8));
          vec4 v=modelViewMatrix*xform*vec4(p,1.);
          float s=min(length(xform[0]),length(xform[1]));
          float width=scale*s*.082/max(-v.z,.1);
          gl_PointSize=clamp(width*(.36+.79*f),1.,6.);
          glow=tint*intensity*(.13+.66*f*f)*clamp(width*.5,.16,1.);
          gl_Position=projectionMatrix*v;
        }`,
      fragmentShader: `varying vec3 glow;
        void main(){ vec2 p=gl_PointCoord-.5;
          gl_FragColor=vec4(glow*exp(-14.*dot(p,p)),1.); }`,
    });
    this.points = new T.Points(grain, spray);
    this.points.frustumCulled = false;
    this.points.renderOrder = 2;
    this.add(this.lobes, this.points);
    this.uniform = uniform;
    this.strength = strength;
  }
  lobe(p, axis, normalAxis, length, width, depth, color, gain) {
    if (gain < 0.002 || this.lobes.count >= MAX) return;
    const k = this.lobes.count++;
    along.copy(axis).normalize();
    up.crossVectors(normalAxis, along).normalize();
    if (up.lengthSq() < 0.01) up.crossVectors(X, along).normalize();
    normal.crossVectors(along, up).normalize();
    matrix
      .makeBasis(along.multiplyScalar(length), up.multiplyScalar(width), normal.multiplyScalar(depth))
      .setPosition(p);
    this.lobes.setMatrixAt(k, matrix);
    this.lobes.instanceColor.setXYZ(k, ...color);
    this.strength.setX(k, gain);
  }
  bond(a, b, amp, pi = false, n = Z, tint = cyan) {
    if (amp < 0.002) return;
    const axis = b.clone().sub(a),
      len = axis.length();
    mid.copy(a).lerp(b, 0.5);
    this.lobe(mid, axis, n, Math.min(0.53, len * 0.55), 0.154, 0.154, amber, amp * 1.38);
    if (!pi) return;
    for (const side of [-1, 1]) {
      mid
        .copy(a)
        .lerp(b, 0.5)
        .addScaledVector(n, side * 0.389);
      this.lobe(mid, axis, n, len * 0.5 + 0.176, 0.19, 0.185, tint, amp);
    }
  }
  update(pos, s, time, scale, chapter, focus) {
    this.lobes.count = 0;
    const { mix, sulfur, soda, i } = s;
    // Contiguous haze on either side of the conjugated framework. The same
    // tint above and below denotes one region of delocalization, not charge.
    if (!soda && !focus) {
      const sites = sulfur ? ['f-0c0', 'f-1c0', 'f-2c0'] : ['l-c3', 'r-c3'];
      for (const id of sites) {
        const a = pos[id],
          b = pos[sulfur ? id.slice(0, -1) + '3' : id[0] + '-c5'];
        const axis = b.clone().sub(a);
        for (const h of [-1, 1]) {
          mid
            .copy(a)
            .lerp(b, 0.5)
            .addScaledVector(Z, 0.32 * h);
          this.lobe(mid, axis, Z, axis.length() * 0.58, 0.53, 0.15, sulfur ? rose : cyan, 0.19 * s.dye);
        }
      }
    }
    const t = i === 3 ? mix : 0;
    if (sulfur) {
      const c = pos['f-center'],
        S = pos['s-center'];
      const addition = i < 2 ? 0 : i === 2 ? mix : 1 - mix;
      const share = smooth(addition, 0.72, 0.99);
      const lone = i === 0 ? 0 : i === 1 ? smooth(mix, 0.62, 0.99) : 1;
      for (const h of [-1, 1]) {
        mid.copy(c).addScaledVector(Z, h * 0.36);
        this.lobe(mid, X, Z, 0.38, 0.36, 0.287, rose, (1 - smooth(addition, 0.2, 0.8)) * 0.9);
      }
      // Localized lone pair on S reshapes into the shared C–S region.
      const axis = c.clone().sub(S);
      mid.copy(S).addScaledVector(axis.clone().normalize(), 0.384).lerp(c.clone().lerp(S, 0.5), share);
      this.lobe(mid, axis, Z, 0.275 + 0.178 * share, 0.209, 0.208, amber, 1.3 * lone);
    } else if (soda) {
      this.bond(pos['a-o1'], pos['a-o2'], 1 - 0.84 * smooth(t, 0.23, 0.68));
      this.bond(pos['b-o1'], pos['b-o2'], 1 - smooth(t, 0.02, 0.4));
      this.bond(pos['a-o1'], pos['a-o2'], smooth(t, 0.4, 0.85), true);
    } else {
      this.bond(pos['l-c3'], pos['r-c3'], 1 - smooth(t, 0.005, 0.34), true);
      for (const side of ['l-', 'r-']) {
        const O = pos[side + 'addedO'],
          C = pos[side + 'c3'];
        const partner = pos[side + 'waterO'] || pos[side + 'chlorine'];
        this.bond(O, partner, 0.95 * (1 - smooth(t, 0.05, 0.33)));
        this.bond(C, O, 1.1 * smooth(t, 0.74, 0.991), true, Z, cyan);
        if (pos[side + 'chlorine']) {
          const axis = partner.clone().sub(O).normalize();
          mid.copy(partner).addScaledVector(axis, -0.36);
          this.lobe(mid, axis, Z, 0.265, 0.23, 0.23, lilac, 1.18 * smooth(t, 0.35, 0.78));
        }
      }
    }
    // Local O–H bond pairs in proton-transfer chapters. Old pair stays
    // with the oxygen, another pair forms the new O–H bond.
    for (const pair of chapter.pairs) {
      if (pair.from === pair.to) continue;
      const [o, h] = pair.a.includes('-h') ? [pair.b, pair.a] : [pair.a, pair.b];
      if (!h.includes('-h') || (!o.endsWith('o') && !/o\d$/.test(o))) continue;
      const from = pair.from > 0;
      const a = pos[o],
        b = pos[h],
        axis = b.clone().sub(a);
      const gain = from ? 1 - smooth(mix, 0.35, 0.96) : smooth(mix, 0.02, 0.65);
      const shift = from ? 1 - smooth(mix, 0, 0.39) : smooth(mix, 0.55, 1);
      mid.copy(a).addScaledVector(axis.clone().normalize(), 0.31 - 0.07 * shift);
      this.lobe(mid, axis, Z, 0.183 + shift * 0.083, 0.124, 0.124, cyan, gain);
    }
    this.uniform.clock.value = time;
    this.uniform.scale.value = scale;
    this.points.geometry.instanceCount = this.lobes.count;
    this.lobes.instanceColor.needsUpdate =
      this.lobes.instanceMatrix.needsUpdate =
      this.strength.needsUpdate =
        true;
  }
}
