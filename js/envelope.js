import * as THREE from 'three';

// An illustrative molecular outline. The compact radial kernels below use the
// diagram's spacing, not physical radii, electron density or a quantum model.
const TINT = {
  C: '#445d79', O: '#ee332c', N: '#2867ed', H: '#e4eaff',
  S: '#ffb630', Cl: '#32bf79', Na: '#9b82ee',
};
const ISO = 16 / 81; // (1 - d² / 3r²)^4 at d = r

// Surface nets. One vertex per crossed cell, at the mean of its edge cuts.
// Precompute the 12 possible edges for each pattern of eight inside/outside bits.
const CUTS = Array.from({ length: 256 }, (_, mask) => {
  const cuts = [];
  for (let a = 0; a < 8; a++) {
    for (let axis = 1; axis <= 4; axis *= 2) {
      const b = a | axis;
      if (((mask >> a) ^ (mask >> b)) & 1) cuts.push(a, b);
    }
  }
  return cuts;
});

function porcelain() {
  // View-space studio lights stay legible during a full orbit. Evaluate the room
  // analytically in the reflection direction, without an HDR download or PMREM.
  return new THREE.ShaderMaterial({
    vertexColors: true,
    vertexShader: `
      varying vec3 pigment, viewNormal, toEye;
      void main() {
        vec4 p = modelViewMatrix * vec4(position, 1.);
        pigment = color;
        viewNormal = normalMatrix * normal;
        toEye = -p.xyz;
        gl_Position = projectionMatrix * p;
      }
    `,
    fragmentShader: `
      varying vec3 pigment, viewNormal, toEye;
      vec3 studio(vec3 ray) {
        // Large diffused softbox, narrow right-hand strip and cool floor bounce.
        float box = max(dot(ray, normalize(vec3(-.51, .66, .57))), 0.);
        float strip = smoothstep(.78, .99, dot(ray, normalize(vec3(.92, .25, -.32))));
        vec3 room = mix(vec3(.06,.08,.18), vec3(.60,.81,1.13), smoothstep(.13,.59,ray.y));
        float floorBounce = pow(max(0., dot(ray, normalize(vec3(-.45,-.84,-.21)))), 10.);
        return room + vec3(1., .975, .98) * (2.4*pow(box, 9.) + 17.*pow(box, 86.))
                    + vec3(2.3,3.3,5.1)*strip + vec3(.49,.94,1.71)*floorBounce;
      }
      void main() {
        vec3 n = normalize(viewNormal);
        vec3 eye = normalize(toEye);
        float key = max(0., .16 + .84 * dot(n, normalize(vec3(-.52,.68,.75))));
        float fill = max(0., dot(n, normalize(vec3(.8,-.35,.6))));
        vec3 light = mix(vec3(.058,.075,.15), vec3(.34,.37,.47), .5+.5*n.y)
                   + vec3(.99,.94,.89)*key + vec3(.11,.12,.18)*fill;
        float edge = 1.0 - clamp(dot(eye, n), 0.0, 1.0);
        float gloss = .037 + .18 * edge*edge*edge;
        vec3 reflection = studio(reflect(-eye, n)) * gloss;
        float side = smoothstep(-.42, .84, dot(n, vec3(.86,.5,-.1)));
        vec3 rim = mix(vec3(.041,.178,.39), vec3(.48,.30,.97), side) * edge*edge;
        gl_FragColor = vec4(pigment * light + reflection + rim, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
}

function dynamic(array, size) {
  return new THREE.BufferAttribute(array, size).setUsage(THREE.DynamicDrawUsage);
}

function publish(attribute, count) {
  attribute.clearUpdateRanges();
  attribute.addUpdateRange(0, count * attribute.itemSize);
  attribute.needsUpdate = true;
}

export class Envelope {
  constructor() {
    this.group = new THREE.Group();
    this.group.name = 'Molecular envelope';
    this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), porcelain());
    this.mesh.raycast = () => {}; // Picking is handled by the original atom proxies.
    this.mesh.visible = false;
    this.group.add(this.mesh);
    this.atoms = [];
  }

  load(reaction, elements) {
    this.mesh.visible = false;
    this.atoms = Object.entries(reaction.atoms).map(([id, symbol]) => {
      const element = elements[symbol];
      const color = new THREE.Color(element.color);
      if (TINT[symbol]) color.lerp(new THREE.Color(TINT[symbol]), .85);
      // Small hydrogens still protrude from their parent; C–C spans ~0.75.
      const radius = symbol === 'H' ? .29 : symbol === 'C' ? .47 : .21 + .84 * element.radius;
      return { id, x: NaN, y: NaN, z: NaN, color, scale: 1 / (3 * radius * radius) };
    });
    this.box = new THREE.Box3();
    const v = new THREE.Vector3();
    for (const { scene } of reaction.steps || []) {
      for (const xyz of Object.values(scene.positions)) this.box.expandByPoint(v.fromArray(xyz));
    }
    this.grid = null;
  }

  update(atomPosition) {
    if (!this.atoms.length) return;
    let changed = false;
    for (const atom of this.atoms) {
      const p = atomPosition(atom.id);
      if (atom.x === p.x && atom.y === p.y && atom.z === p.z) continue;
      changed = true;
      atom.x = p.x;
      atom.y = p.y;
      atom.z = p.z;
      if (!this.box.containsPoint(p)) {
        this.box.expandByPoint(p);
        this.grid = null;
      }
    }
    if (!changed) return;
    if (!this.grid) this.allocate();
    this.sample();
    this.extract();
  }

  // All steps share a fixed lattice, avoiding grid jitter during interpolation.
  allocate() {
    const mobile = globalThis.matchMedia?.('(pointer: coarse), (max-width: 760px)').matches;
    const step = mobile ? .093 : .067;
    const size = this.box.getSize(new THREE.Vector3()).addScalar(2.3);
    const nx = Math.ceil(size.x / step) + 1;
    const ny = Math.ceil(size.y / step) + 1;
    const nz = Math.ceil(size.z / step) + 1;
    const layer = nx * ny;
    const origin = this.box.getCenter(new THREE.Vector3()).sub(
      new THREE.Vector3(nx - 1, ny - 1, nz - 1).multiplyScalar(step / 2)
    );
    this.grid = {
      nx, ny, nz, step, layer, origin,
      values: new Float32Array(layer * nz),
      ids: new Uint16Array(layer * nz),
      left: new Int32Array(ny * nz), right: new Int32Array(ny * nz),
      corners: [0, 1, nx, nx+1, layer, layer+1, layer+nx, layer+nx+1],
    };
    const geo = this.mesh.geometry;
    if (!geo.index) {
      const capacity = mobile ? 28000 : 52000;
      for (const key of ['position', 'normal', 'color']) {
        geo.setAttribute(key, dynamic(new Float32Array(3 * capacity), 3));
      }
      geo.setIndex(dynamic(new Uint16Array(7 * capacity), 1));
    }
    geo.boundingBox = this.box.clone().expandByScalar(1.15);
    geo.boundingSphere = geo.boundingBox.getBoundingSphere(new THREE.Sphere());
  }

  // Deposit each atom only into its compact support. No global atom loop per voxel.
  sample() {
    const { nx, ny, step, origin, values, left, right } = this.grid;
    values.fill(0);
    left.fill(nx);
    right.fill(-1);
    for (const atom of this.atoms) {
      const cx = (atom.x - origin.x) / step;
      const cy = (atom.y - origin.y) / step;
      const cz = (atom.z - origin.z) / step;
      const k = step * step * atom.scale;
      const r = 1 / Math.sqrt(k);
      const start = Math.ceil(cx - r);
      const end = Math.floor(cx + r);
      for (let z = Math.ceil(cz - r); z <= cz + r; z++) {
        const zTerm = 1 - (z - cz) * (z - cz) * k;
        for (let y = Math.ceil(cy - r); y <= cy + r; y++) {
          const yz = zTerm - (y - cy) * (y - cy) * k;
          if (yz <= 0) continue;
          const row = z * ny + y;
          left[row] = Math.min(left[row], start);
          right[row] = Math.max(right[row], end);
          const offset = row * nx;
          for (let x = start; x <= end; x++) {
            const w = yz - (x - cx) * (x - cx) * k;
            if (w > 0) values[offset + x] += w * w * w * w;
          }
        }
      }
    }
  }

  // Evaluate the analytic gradient at the actual cut, avoiding faceted highlights.
  // The spread of the contributing directions approximates occlusion in creases.
  shade(i, x, y, z) {
    let gx = 0, gy = 0, gz = 0, moment = 0, mass = 0;
    let red = 0, green = 0, blue = 0, sum = 0;
    for (let j = 0; j < this.atoms.length; j++) {
      const atom = this.atoms[j];
      const dx = x - atom.x, dy = y - atom.y, dz = z - atom.z;
      const d2 = dx * dx + dy * dy + dz * dz;
      const w = 1 - atom.scale * d2;
      if (w <= 0) continue;
      const cube = w * w * w;
      const grad = atom.scale * cube;
      gx += dx * grad;
      gy += dy * grad;
      gz += dz * grad;
      mass += grad;
      moment += grad * d2;
      const pigment = cube * cube;
      red += atom.color.r * pigment;
      green += atom.color.g * pigment;
      blue += atom.color.b * pigment;
      sum += pigment;
    }
    const length2 = gx * gx + gy * gy + gz * gz;
    const inv = 1 / Math.sqrt(Math.max(length2, 1e-16));
    const openness = length2 / Math.max(mass * moment, 1e-16);
    const ao = .28 + .72 * openness * openness;
    const gain = ao / Math.max(sum, 1e-16);
    const { position, normal, color } = this.mesh.geometry.attributes;
    position.setXYZ(i, x, y, z);
    normal.setXYZ(i, gx * inv, gy * inv, gz * inv);
    color.setXYZ(i, red * gain, green * gain, blue * gain);
  }

  extract() {
    const { nx, ny, nz, layer, step, origin, values, ids, corners, left, right } = this.grid;
    const geo = this.mesh.geometry;
    const indices = geo.index.array;
    let count = 0, used = 0;
    const quad = (cell, u, v, inside) => {
      const a = ids[cell], c = ids[cell - u - v];
      const b = ids[cell - (inside ? u : v)], d = ids[cell - (inside ? v : u)];
      indices[used++] = a; indices[used++] = b; indices[used++] = c;
      indices[used++] = c; indices[used++] = d; indices[used++] = a;
    };
    for (let z = 0; z < nz - 1; z++) {
      for (let y = 0; y < ny - 1; y++) {
        // Skip empty margins, including the space above and below a flat molecule.
        const row = z * ny + y;
        const start = Math.min(left[row], left[row+1], left[row+ny], left[row+ny+1]) - 1;
        const end = Math.max(right[row], right[row+1], right[row+ny], right[row+ny+1]);
        for (let x = start, cell = row * nx + start; x <= end; x++, cell++) {
          const p = cell + layer;
          const mask = (values[cell] >= ISO)
            | (values[cell+1] >= ISO) << 1
            | (values[cell+nx] >= ISO) << 2
            | (values[cell+nx+1] >= ISO) << 3
            | (values[p] >= ISO) << 4
            | (values[p+1] >= ISO) << 5
            | (values[p+nx] >= ISO) << 6
            | (values[p+nx+1] >= ISO) << 7;
          if (mask === 0 || mask === 255) continue;
          const cuts = CUTS[mask];
          let sx = 0, sy = 0, sz = 0;
          for (let j = 0; j < cuts.length; j += 2) {
            const a = cuts[j], b = cuts[j+1];
            const f = values[cell + corners[a]];
            const t = (ISO - f) / (values[cell + corners[b]] - f);
            sx += (a & 1) + (b - a === 1 ? t : 0);
            sy += ((a >> 1) & 1) + (b - a === 2 ? t : 0);
            sz += (a >> 2) + (b - a === 4 ? t : 0);
          }
          const k = step * 2 / cuts.length;
          ids[cell] = count;
          this.shade(count++, origin.x + x*step + sx*k, origin.y + y*step + sy*k, origin.z + z*step + sz*k);
          // Emit each crossed edge's quad exactly once, wound toward lower density.
          const inside = mask & 1;
          if (inside !== ((mask >> 1) & 1)) quad(cell, nx, layer, inside);
          if (inside !== ((mask >> 2) & 1)) quad(cell, layer, 1, inside);
          if (inside !== ((mask >> 4) & 1)) quad(cell, 1, nx, inside);
        }
      }
    }
    publish(geo.index, used);
    for (const a of Object.values(geo.attributes)) publish(a, count);
    geo.setDrawRange(0, used);
    this.mesh.visible = used > 0;
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.group.clear();
    this.grid = null;
    this.atoms = [];
  }
}
