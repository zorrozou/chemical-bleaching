import * as THREE from 'three';
import { OrbitControls } from '../assets/OrbitControls.js';
import { cameraPose, cameraShots } from './lab-camera.js';

export const ELEMENTS = {
  H: { name: '氢', color: '#e8e8f7', radius: 0.15 },
  C: { name: '碳', color: '#827899', radius: 0.23 },
  N: { name: '氮', color: '#7897ff', radius: 0.25 },
  O: { name: '氧', color: '#fc6576', radius: 0.27 },
  Na: { name: '钠', color: '#a38bf4', radius: 0.35 },
  S: { name: '硫', color: '#ffd063', radius: 0.32 },
  Cl: { name: '氯', color: '#78d5a0', radius: 0.33 },
};

const FLOW_STYLES = {
  electron: { color: '#c095ff', dots: 2 },
  pair: { color: '#ffbd7a', dots: 2 },
  proton: { color: '#8de5e0', dots: 1 },
};

const FLOW_ORIGIN = '#ffb487';
const FLOW_DESTINATION = '#c6aaff';
const TRACK_COLOR = '#f0dbff';
const CUE_COLOR = '#8af4dc';
const BOND_BREAK = new THREE.Color('#ff8c85');
const BOND_FORM = new THREE.Color('#6ef2c7');
const clamp = value => THREE.MathUtils.clamp(value, 0, 1);

const UP = new THREE.Vector3(0, 1, 0);
const FACE = new THREE.Vector3(0, 0, 1);
const CAMERA_DIRECTION = new THREE.Vector3(0.10, 0.13, 1).normalize();
const ARC_SEGMENTS = 30;
const smooth = value => value * value * (3 - 2 * value);
const bondPair = ([a, b]) => [a, b].sort().join('|');
const bondId = ([a, b, order = 1]) => bondPair([a, b]) + '|' + order;

function flowPoint(endpoint, atomPosition) {
  if (Array.isArray(endpoint)) return new THREE.Vector3(...endpoint);
  if (typeof endpoint === 'string') return atomPosition(endpoint).clone();
  const centroid = new THREE.Vector3();
  for (const id of endpoint.atoms) centroid.add(atomPosition(id));
  return centroid.divideScalar(endpoint.atoms.length);
}

function createLabel(parent, text, className) {
  const element = document.createElement('span');
  element.className = className;
  element.textContent = text;
  element.hidden = true;
  parent.append(element);
  return element;
}

function overlapArea(a, b) {
  const width = Math.min(a.right, b.right) - Math.max(a.left, b.left);
  const height = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
  return Math.max(0, width) * Math.max(0, height);
}

function setOpacity(mesh, opacity) {
  mesh.visible = opacity > 0.02;
  mesh.material.opacity = opacity;
  mesh.material.depthWrite = opacity >= 0.99;
}

function makeArc(from, to) {
  const axis = new THREE.Vector3().subVectors(to, from);
  const distance = axis.length();
  const direction = axis.normalize();
  from.addScaledVector(direction, Math.min(distance * 0.14, 0.52));
  to.addScaledVector(direction, -Math.min(distance * 0.12, 0.46));
  const control = from.clone().lerp(to, 0.5);
  control.y += THREE.MathUtils.clamp(distance * 0.66, 0.85, 3);
  control.z = Math.max(from.z, to.z) + 0.85;
  return new THREE.QuadraticBezierCurve3(from, control, to);
}

export class LabScene {
  constructor(mount, { onAtomSelect, onCameraControl } = {}) {
    this.mount = mount;
    this.onAtomSelect = onAtomSelect;
    this.onCameraControl = onCameraControl;
    this.renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.2;
    const canvas = this.renderer.domElement;
    canvas.className = 'lab-scene-canvas';
    canvas.setAttribute('aria-hidden', 'true');
    this.overlay = document.createElement('div');
    this.overlay.className = 'lab-scene-labels';
    this.overlay.setAttribute('aria-hidden', 'true');
    mount.append(canvas, this.overlay);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(34, 1, 0.1, 150);
    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enablePan = false;
    this.controls.rotateSpeed = 0.72;
    this.controls.zoomSpeed = 0.8;
    this.controls.addEventListener('start', () => { this.orbiting = true; });
    this.controls.addEventListener('end', () => { this.orbiting = false; });
    this.controls.addEventListener('change', () => {
      if (this.orbiting && !this.movingCamera) this.takeCameraControl();
      this.requestDraw();
    });
    this.scene.add(new THREE.HemisphereLight(0xded7ff, 0x39255e, 1.25));
    const key = new THREE.DirectionalLight(0xffefe6, 2.8);
    key.position.set(-3, 5, 6);
    const rim = new THREE.DirectionalLight(0xb98aff, 2.5);
    rim.position.set(4, 2, -5);
    const fill = new THREE.DirectionalLight(0xb4bbff, 0.8);
    fill.position.set(4, -3, 3);
    this.scene.add(key, rim, fill);

    this.atoms = new Map();
    this.bonds = new Map();
    this.stepLayers = [];
    this.highlightedFlows = [];
    this.cueRings = [];
    this.movieTime = null;
    this.movieEntry = null;
    this.root = new THREE.Group();
    this.scene.add(this.root);
    this.sphere = new THREE.SphereGeometry(1, 36, 24);
    this.cylinder = new THREE.CylinderGeometry(1, 1, 1, 18);
    this.tip = new THREE.ConeGeometry(0.145, 0.33, 16);
    this.ring = new THREE.TorusGeometry(1, 0.095, 8, 40);
    this.diamond = new THREE.RingGeometry(0.68, 1, 4);
    this.fitBox = new THREE.Box3(new THREE.Vector3(-5, -2, -1), new THREE.Vector3(5, 2, 1));
    this.focusBox = this.fitBox.clone();
    this.target = new THREE.Vector3();
    this.raycaster = new THREE.Raycaster();
    this.pointer = new THREE.Vector2();
    this.projected = new THREE.Vector3();
    this.trackPointer(canvas);
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(mount);
    this.resize();
  }

  trackPointer(canvas) {
    let pressed;
    canvas.addEventListener('pointerdown', event => {
      pressed = event.button === 0 && event.isPrimary
        ? { id: event.pointerId, x: event.clientX, y: event.clientY }
        : null;
    });
    canvas.addEventListener('pointercancel', () => { pressed = null; });
    canvas.addEventListener('pointerup', event => {
      if (!pressed || pressed.id !== event.pointerId) return;
      const { x, y } = pressed;
      pressed = null;
      if (Math.hypot(x - event.clientX, y - event.clientY) > 6) return;
      const bounds = canvas.getBoundingClientRect();
      this.pointer.set(
        2 * (event.clientX - bounds.left) / bounds.width - 1,
        1 - 2 * (event.clientY - bounds.top) / bounds.height,
      );
      this.camera.updateMatrixWorld();
      this.root.updateMatrixWorld(true);
      this.raycaster.setFromCamera(this.pointer, this.camera);
      const visibleAtoms = [...this.atoms.values()].filter(atom => atom.visible);
      const [hit] = this.raycaster.intersectObjects(visibleAtoms, false);
      this.onAtomSelect?.(hit?.object.userData.atomId ?? null);
    });
  }

  load(reaction) {
    this.root.traverse(object => {
      object.material?.dispose();
      if (object.isLine) object.geometry.dispose();
    });
    this.root.clear();
    this.overlay.replaceChildren();
    this.atoms.clear();
    this.bonds.clear();
    this.cueRings = [];
    this.reaction = reaction;
    this.shots = cameraShots(reaction);
    this.movieTime = null;
    this.movieEntry = null;
    this.fitBox.makeEmpty();
    this.stepBoxes = reaction.steps.map((step, index) => {
      const box = new THREE.Box3();
      const { positions, labels } = step.scene;
      for (const position of [...Object.values(positions), ...labels.map(label => label.at)]) {
        box.expandByPoint(new THREE.Vector3(...position));
      }
      const previous = reaction.steps[Math.max(0, index - 1)].scene.positions;
      for (const { from, to } of step.flows ?? []) {
        for (const frame of [previous, positions]) {
          const point = id => new THREE.Vector3(...(frame[id] ?? positions[id] ?? previous[id]));
          const arc = makeArc(flowPoint(from, point), flowPoint(to, point));
          const crest = arc.getPoint(0.5);
          crest.y += 0.55;
          box.expandByPoint(crest);
        }
      }
      box.expandByScalar(0.7);
      this.fitBox.union(box);
      return box;
    });
    this.focusBox.copy(this.stepBoxes[0]);
    this.fitBox.getCenter(this.target);

    for (const [id, symbol] of Object.entries(reaction.atoms)) {
      const element = ELEMENTS[symbol];
      const atom = new THREE.Mesh(this.sphere, new THREE.MeshPhysicalMaterial({
        color: element.color, emissive: element.color, emissiveIntensity: 0.13,
        roughness: 0.34, metalness: 0.06, clearcoat: 0.5, clearcoatRoughness: 0.24,
        transparent: true,
      }));
      atom.scale.setScalar(element.radius);
      atom.userData.atomId = id;
      this.root.add(atom);
      this.atoms.set(id, atom);
    }
    this.halo = new THREE.Mesh(this.sphere, new THREE.MeshBasicMaterial({
      color: '#d8b7ff', side: THREE.BackSide, transparent: true, opacity: 0.78,
    }));
    this.halo.visible = false;
    this.root.add(this.halo);
    this.trackTrace = this.makeTrackTrace();
    this.oxidationBadges = (reaction.visual?.badges ?? []).map(spec => this.makeAtomBadge(spec));
    this.trackBadge = this.makeAtomBadge({ tone: 'track' });

    for (const step of reaction.steps) {
      for (const bond of step.scene.bonds) {
        if (!this.bonds.has(bondId(bond))) this.bonds.set(bondId(bond), this.makeBond(bond));
      }
    }
    this.stepLayers = reaction.steps.map(step => this.makeStepLayer(step));
    this.activeLayer = null;
    this.labelLayer = null;
    this.highlightedFlows = [];
    this.frameOverview();
    this.render(0, 1, { electron: true, labels: true });
  }

  makeTrackTrace() {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3));
    geometry.setAttribute('lineDistance', new THREE.BufferAttribute(new Float32Array(2), 1));
    const trail = new THREE.Line(geometry, new THREE.LineDashedMaterial({
      color: TRACK_COLOR, dashSize: 0.095, gapSize: 0.115, transparent: true, opacity: 0.72,
      depthTest: false, depthWrite: false, toneMapped: false,
    }));
    const origin = new THREE.Mesh(this.ring, new THREE.MeshBasicMaterial({
      color: TRACK_COLOR, transparent: true, opacity: 0.48, depthTest: false,
      depthWrite: false, toneMapped: false,
    }));
    trail.frustumCulled = false;
    trail.renderOrder = 4;
    origin.renderOrder = 4;
    const group = new THREE.Group();
    group.add(trail, origin);
    group.visible = false;
    this.root.add(group);
    return { group, origin, trail };
  }

  makeAtomBadge(spec) {
    const element = createLabel(this.overlay, '', 'lab-scene-number lab-scene-number--' + spec.tone);
    const leader = document.createElement('i');
    leader.className = 'lab-scene-number-line lab-scene-number--' + spec.tone;
    leader.hidden = true;
    this.overlay.append(leader);
    return { ...spec, element, leader, active: false };
  }

  updateAtomBadge(badge, active, text = '') {
    badge.active = active;
    if (!active) {
      badge.element.hidden = true;
      badge.leader.hidden = true;
    } else if (badge.element.textContent !== text) {
      badge.element.textContent = text;
      badge.measure = null;
    }
  }

  updateAtomTracking(selectedAtom, previous) {
    const atom = this.atoms.get(selectedAtom);
    this.halo.visible = !!atom?.visible;
    if (this.halo.visible) {
      this.halo.position.copy(atom.position);
      this.halo.scale.copy(atom.scale).multiplyScalar(1.12);
    }
    const from = previous.positions[selectedAtom];
    const trace = this.trackTrace;
    trace.group.visible = !!from && this.halo.visible;
    if (!trace.group.visible) return;
    trace.origin.position.fromArray(from);
    trace.group.visible = trace.origin.position.distanceToSquared(atom.position) > 0.055;
    if (!trace.group.visible) return;
    trace.origin.scale.setScalar(atom.scale.x * 0.74);
    const positions = trace.trail.geometry.getAttribute('position');
    positions.setXYZ(0, ...from);
    positions.setXYZ(1, atom.position.x, atom.position.y, atom.position.z);
    positions.needsUpdate = true;
    const distances = trace.trail.geometry.getAttribute('lineDistance');
    distances.setX(1, trace.origin.position.distanceTo(atom.position));
    distances.needsUpdate = true;
  }

  updateCueRings(ids, phase) {
    const atoms = ids.map(id => this.atoms.get(id)).filter(atom => atom?.visible);
    for (const [index, atom] of atoms.entries()) {
      if (!this.cueRings[index]) {
        const ring = new THREE.Mesh(this.ring, new THREE.MeshBasicMaterial({
          color: CUE_COLOR, transparent: true, depthTest: false, depthWrite: false, toneMapped: false,
        }));
        ring.renderOrder = 4;
        this.cueRings[index] = ring;
        this.root.add(ring);
      }
      const ring = this.cueRings[index];
      const pulse = Math.sin(Math.PI * phase);
      ring.position.copy(atom.position);
      ring.scale.setScalar(atom.scale.x * (1.43 + pulse * 0.09));
      setOpacity(ring, 0.77 + pulse * 0.15);
    }
    for (let index = atoms.length; index < this.cueRings.length; index += 1) this.cueRings[index].visible = false;
  }

  makeBond([a, b, order = 1]) {
    const runs = Array.from({ length: order }, () => [a, b].map(id => {
      const color = ELEMENTS[this.reaction.atoms[id]].color;
      const material = new THREE.MeshStandardMaterial({
        color: new THREE.Color(color).lerp(new THREE.Color('#b5a4cc'), 0.58),
        roughness: 0.44, metalness: 0.14, transparent: true,
      });
      const mesh = new THREE.Mesh(this.cylinder, material);
      mesh.userData.color = material.color.clone();
      this.root.add(mesh);
      return mesh;
    }));
    return { a, b, runs, pair: bondPair([a, b]), order };
  }

  makeFlowMarkers(endpoint, color) {
    const anchors = endpoint.atoms ?? [endpoint];
    return anchors.map(anchor => {
      const atom = this.atoms.get(anchor);
      const mesh = new THREE.Mesh(atom ? this.ring : this.diamond, new THREE.MeshBasicMaterial({
        color, depthTest: false, depthWrite: false, transparent: true, toneMapped: false,
      }));
      mesh.visible = false;
      mesh.renderOrder = 3;
      this.root.add(mesh);
      return { anchor, atom, mesh, size: atom ? atom.scale.x * 1.36 : 0.19 };
    });
  }

  makeStepLayer(step) {
    const labels = step.scene.labels.map(({ text, at, tone = 'neutral' }) => ({
      element: createLabel(this.overlay, text, 'lab-scene-tag lab-scene-tag--' + tone),
      at: new THREE.Vector3(...at),
    }));
    const flows = (step.flows ?? []).map(flow => {
      const kind = flow.kind ?? 'electron';
      const style = FLOW_STYLES[kind];
      const material = new THREE.MeshBasicMaterial({ color: style.color, toneMapped: false });
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array((ARC_SEGMENTS + 1) * 3), 3));
      const line = new THREE.Line(geometry, new THREE.LineDashedMaterial({
        color: style.color, dashSize: 0.2, gapSize: 0.08, transparent: true, opacity: 0.94,
        depthTest: false, depthWrite: false, toneMapped: false,
      }));
      line.frustumCulled = false;
      line.renderOrder = 2;
      const tip = new THREE.Mesh(this.tip, material);
      const beads = Array.from({ length: style.dots }, () => {
        const bead = new THREE.Mesh(this.sphere, material);
        bead.scale.setScalar(kind === 'proton' ? 0.12 : 0.085);
        return bead;
      });
      const group = new THREE.Group();
      group.add(line, tip, ...beads);
      group.visible = false;
      this.root.add(group);
      const label = createLabel(this.overlay, flow.label, 'lab-scene-flow lab-scene-flow--' + kind);
      const markers = [
        ...this.makeFlowMarkers(flow.from, kind === 'proton' ? '#8de5e0' : FLOW_ORIGIN),
        ...this.makeFlowMarkers(flow.to, kind === 'proton' ? '#c2fbee' : FLOW_DESTINATION),
      ];
      return { ...flow, kind, line, tip, beads, group, label, markers, at: new THREE.Vector3() };
    });
    const bondOrders = new Map(step.scene.bonds.map(bond => [bondPair(bond), bond[2] ?? 1]));
    return { labels, flows, bondOrders, bondIds: new Set(step.scene.bonds.map(bondId)) };
  }

  updateBond(bond, opacity, color = null, tint = 0, separated = false) {
    const { a, b, runs } = bond;
    if (opacity <= 0.02) {
      for (const halves of runs) for (const mesh of halves) mesh.visible = false;
      return;
    }
    const start = this.atoms.get(a).position;
    const end = this.atoms.get(b).position;
    const axis = new THREE.Vector3().subVectors(end, start);
    const distance = axis.length();
    axis.normalize();
    const offset = new THREE.Vector3().crossVectors(axis, FACE);
    if (offset.lengthSq() < 0.01) offset.crossVectors(axis, UP);
    offset.normalize();
    const radius = runs.length === 1 ? 0.07 : 0.047;
    const reach = separated ? 0.42 + 0.58 * opacity : 1;
    for (const [i, halves] of runs.entries()) {
      const shift = (i - (runs.length - 1) / 2) * 0.135;
      for (const [j, mesh] of halves.entries()) {
        mesh.position.copy(start).lerp(end, j === 0 ? 0.25 * reach : 1 - 0.25 * reach).addScaledVector(offset, shift);
        mesh.quaternion.setFromUnitVectors(UP, axis);
        mesh.scale.set(radius, distance * 0.5 * reach + 0.013, radius);
        mesh.material.color.copy(mesh.userData.color);
        if (color) mesh.material.color.lerp(color, tint);
        mesh.material.emissive.set(0x000000);
        if (color) mesh.material.emissive.copy(color).multiplyScalar(tint * 0.33);
        setOpacity(mesh, opacity);
      }
    }
  }

  updateFlow(flow, fraction) {
    const point = id => this.atoms.get(id).position;
    const arc = makeArc(flowPoint(flow.from, point), flowPoint(flow.to, point));
    const positions = flow.line.geometry.getAttribute('position');
    const node = new THREE.Vector3();
    for (let i = 0; i <= ARC_SEGMENTS; i += 1) {
      arc.getPoint(i / ARC_SEGMENTS, node);
      positions.setXYZ(i, node.x, node.y, node.z);
    }
    positions.needsUpdate = true;
    const distances = flow.line.geometry.getAttribute('lineDistance');
    if (distances) {
      let length = 0;
      for (let i = 1; i <= ARC_SEGMENTS; i += 1) {
        length += Math.hypot(
          positions.getX(i) - positions.getX(i - 1),
          positions.getY(i) - positions.getY(i - 1),
          positions.getZ(i) - positions.getZ(i - 1),
        );
        distances.setX(i, length);
      }
      distances.needsUpdate = true;
    } else {
      flow.line.computeLineDistances();
    }
    flow.tip.position.copy(arc.v2);
    flow.tip.quaternion.setFromUnitVectors(UP, arc.getTangent(1));
    flow.beads.forEach((bead, index) => arc.getPoint(0.15 + fraction * 0.64 + index * 0.095, bead.position));
    arc.getPoint(0.5, flow.at);
    flow.at.y += 0.38;
  }

  showFlowMarkers(flow, opacity) {
    this.highlightedFlows.push(flow);
    for (const { anchor, atom, mesh, size } of flow.markers) {
      if (atom) mesh.position.copy(atom.position);
      else mesh.position.fromArray(anchor);
      mesh.scale.setScalar(size);
      setOpacity(mesh, opacity);
    }
  }

  render(stepIndex, fraction, {
    electron = true, labels = true, selectedAtom = null, cueAtoms = [], educational = false, cinematic = false,
  } = {}) {
    if (!this.reaction) return;
    const index = Math.max(0, Math.min(this.reaction.steps.length - 1, stepIndex));
    const current = this.reaction.steps[index].scene;
    const previous = this.reaction.steps[Math.max(0, index - 1)].scene;
    const phase = clamp(fraction);
    const blend = smooth(phase);
    if (!cinematic) {
      this.movieTime = null;
      this.movieEntry = null;
    }
    this.focusStep(index, blend, !cinematic);
    for (const [id, atom] of this.atoms) {
      const from = previous.positions[id];
      const to = current.positions[id];
      if (from || to) {
        atom.position.fromArray(from || to).lerp(this.projected.fromArray(to || from), blend);
      }
      setOpacity(atom, from ? (to ? 1 : 1 - blend) : (to ? blend : 0));
    }
    const layer = this.stepLayers[index];
    const previousLayer = this.stepLayers[Math.max(0, index - 1)];
    for (const [id, bond] of this.bonds) {
      const from = previousLayer.bondIds.has(id);
      const to = layer.bondIds.has(id);
      if (from === to) {
        this.updateBond(bond, Number(to));
        continue;
      }
      const otherOrder = (to ? previousLayer : layer).bondOrders.get(bond.pair) ?? 0;
      const changed = bond.order > otherOrder;
      const opacity = to ? smooth(clamp((phase - 0.18) / 0.64)) : 1 - smooth(clamp((phase - 0.08) / 0.53));
      const tint = electron && changed ? Math.min(1, Math.sin(Math.PI * phase) * 1.35) : 0;
      const color = tint > 0.01 ? (to ? BOND_FORM : BOND_BREAK) : null;
      this.updateBond(bond, opacity, color, tint, otherOrder === 0);
    }

    if (this.activeLayer && this.activeLayer !== layer) this.hideLayer(this.activeLayer);
    this.activeLayer = layer;
    const newLabelLayer = blend < 0.55 ? previousLayer : layer;
    if (this.labelLayer && this.labelLayer !== newLabelLayer) {
      for (const item of this.labelLayer.labels) item.element.hidden = true;
    }
    this.labelLayer = newLabelLayer;
    this.showLabels = labels;
    for (const item of newLabelLayer.labels) item.element.hidden = !labels;
    for (const flow of this.highlightedFlows) {
      for (const { mesh } of flow.markers) mesh.visible = false;
    }
    this.highlightedFlows = [];
    for (const flow of layer.flows) {
      flow.group.visible = electron;
      flow.label.hidden = !electron;
      if (electron) {
        this.updateFlow(flow, blend);
        this.showFlowMarkers(flow, 0.88);
      }
    }
    if (electron && layer.flows.length === 0 && phase < 0.42) {
      for (const flow of previousLayer.flows) {
        if (flow.kind === 'electron') this.showFlowMarkers(flow, 0.66 * (1 - phase / 0.42));
      }
    }

    const guideStep = this.reaction.guide?.step ?? Infinity;
    this.updateCueRings(this.highlightedFlows.length ? [] : cueAtoms, phase);
    const showOxidation = electron && !educational && index >= guideStep;
    const showResult = index > guideStep && blend >= 0.55;
    let selectedHasBadge = false;
    for (const badge of this.oxidationBadges) {
      const active = showOxidation && this.atoms.get(badge.id)?.visible;
      const value = showResult ? badge.to : `${badge.from} → ${badge.to}`;
      const selected = active && badge.id === selectedAtom;
      badge.element.classList.toggle('is-selected', selected);
      selectedHasBadge ||= selected;
      this.updateAtomBadge(badge, active, `${this.reaction.atoms[badge.id]} ${value}`);
      if (active) badge.element.style.setProperty('--number-progress', `${index > guideStep ? 100 : phase * 100}%`);
    }
    this.trackBadge.id = selectedAtom;
    this.updateAtomBadge(this.trackBadge, !!this.atoms.get(selectedAtom)?.visible && !selectedHasBadge,
      this.reaction.atoms[selectedAtom]);
    this.updateAtomTracking(selectedAtom, previous);
    if (cinematic) this.directCamera(index + phase);
    this.requestDraw();
  }

  hideLayer(layer) {
    for (const flow of layer.flows) {
      flow.group.visible = false;
      flow.label.hidden = true;
    }
  }

  focusStep(index, blend, adjustDistance) {
    const before = this.stepBoxes[Math.max(0, index - 1)];
    const after = this.stepBoxes[index];
    const lastFit = this.fitDistance();
    this.focusBox.min.copy(before.min).lerp(after.min, blend);
    this.focusBox.max.copy(before.max).lerp(after.max, blend);
    const fit = this.fitDistance();
    if (adjustDistance && Math.abs(fit - lastFit) > 0.00001) {
      this.setDistance(this.controls.getDistance() * fit / lastFit);
    }
  }

  directCamera(time) {
    if (this.movieTime === null) {
      this.movieEntry = {
        started: performance.now(),
        target: this.controls.target.clone(),
        offset: this.camera.position.clone().sub(this.controls.target),
      };
    }
    this.movieTime = time;
    this.moveMovieCamera(performance.now());
  }

  moveMovieCamera(now) {
    if (this.movieTime === null) return;
    const time = this.movieTime;
    const atomPoint = id => this.atoms.get(id)?.position;
    const sampleFlow = (step, index, fraction) => {
      const flow = this.reaction.steps[step]?.flows?.[index];
      if (!flow) return null;
      const { from, to } = flow;
      const arc = makeArc(flowPoint(from, atomPoint), flowPoint(to, atomPoint));
      const progress = fraction === 'bead' ? 0.15 + 0.64 * smooth(clamp(time - step)) : clamp(fraction);
      return arc.getPoint(progress);
    };
    const { target, offset } = cameraPose(this.shots, time, {
      box: this.camera.aspect < 1.5 ? this.focusBox : this.fitBox,
      camera: this.camera,
      atomPoint,
      flowPoint: sampleFlow,
    });
    if (this.movieEntry) {
      const entry = this.movieEntry;
      const blend = THREE.MathUtils.smootherstep(now, entry.started, entry.started + 550);
      target.lerp(entry.target, 1 - blend);
      offset.lerp(entry.offset, 1 - blend);
      if (blend >= 1) this.movieEntry = null;
    }
    this.controls.target.copy(target);
    this.camera.position.copy(target).add(offset);
    const fit = this.fitDistance();
    this.controls.minDistance = Math.min(fit * 0.32, offset.length() * 0.9);
    this.controls.maxDistance = Math.max(fit * 2.75, offset.length() * 1.1);
    this.updateCamera();
  }

  takeCameraControl() {
    if (this.movieTime === null) return;
    this.movieTime = null;
    this.movieEntry = null;
    this.onCameraControl?.();
  }

  fitDistance() {
    const narrow = this.camera.aspect < 1.5;
    const { min, max } = narrow ? this.focusBox : this.fitBox;
    const x = Math.max(this.target.x - min.x, max.x - this.target.x);
    const y = Math.max(this.target.y - min.y, max.y - this.target.y);
    const z = Math.max(this.target.z - min.z, max.z - this.target.z);
    const halfFov = THREE.MathUtils.degToRad(this.camera.fov / 2);
    const vertical = y / Math.tan(halfFov);
    const horizontal = x / (Math.tan(halfFov) * this.camera.aspect);
    return Math.max(vertical, horizontal) * (narrow ? 1.1 : 1.15) + z;
  }

  resize() {
    const width = this.mount.clientWidth;
    const height = this.mount.clientHeight;
    if (!width || !height) return;
    const previousFit = this.fitDistance();
    this.width = width;
    this.height = height;
    for (const badge of this.oxidationBadges ?? []) badge.measure = null;
    if (this.trackBadge) this.trackBadge.measure = null;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
    if (!this.sized) {
      this.sized = true;
      this.frameOverview();
      return;
    }
    if (this.movieTime === null) {
      this.setDistance(this.controls.getDistance() * this.fitDistance() / previousFit);
    } else {
      this.moveMovieCamera(performance.now());
    }
    this.requestDraw();
  }

  reset() {
    this.takeCameraControl();
    this.frameOverview();
  }

  frameOverview() {
    const distance = this.fitDistance();
    this.controls.minDistance = distance * 0.32;
    this.controls.maxDistance = distance * 2.75;
    this.camera.position.copy(this.target).addScaledVector(CAMERA_DIRECTION, distance);
    this.controls.target.copy(this.target);
    this.updateCamera();
    this.requestDraw();
  }

  setDistance(distance) {
    const fit = this.fitDistance();
    this.controls.minDistance = fit * 0.32;
    this.controls.maxDistance = fit * 2.75;
    const zoom = THREE.MathUtils.clamp(distance, this.controls.minDistance, this.controls.maxDistance);
    const offset = new THREE.Vector3().subVectors(this.camera.position, this.controls.target);
    this.camera.position.copy(this.controls.target).add(offset.setLength(zoom));
    this.updateCamera();
    this.requestDraw();
  }

  zoom(direction) {
    this.takeCameraControl();
    this.setDistance(this.controls.getDistance() * (direction > 0 ? 0.82 : 1.22));
  }

  updateCamera() {
    this.movingCamera = true;
    this.controls.update();
    this.movingCamera = false;
  }

  requestDraw() {
    if (this.queued) return;
    this.queued = true;
    requestAnimationFrame(now => {
      this.queued = false;
      if (!this.width || !this.height) return;
      if (this.movieEntry) {
        this.moveMovieCamera(now);
        if (this.movieEntry) this.requestDraw();
      }
      for (const flow of this.highlightedFlows) {
        for (const { mesh } of flow.markers) mesh.quaternion.copy(this.camera.quaternion);
      }
      for (const ring of this.cueRings) if (ring.visible) ring.quaternion.copy(this.camera.quaternion);
      if (this.trackTrace?.group.visible) this.trackTrace.origin.quaternion.copy(this.camera.quaternion);
      this.renderer.render(this.scene, this.camera);
      if (!this.activeLayer) return;
      for (const item of this.labelLayer.labels) {
        if (this.showLabels) this.projectLabel(item.element, item.at);
      }
      for (const flow of this.activeLayer.flows) {
        if (flow.group.visible) this.projectLabel(flow.label, flow.at);
      }
      this.layoutAtomBadges();
    });
  }

  layoutAtomBadges() {
    const badges = [...this.oxidationBadges, this.trackBadge].filter(badge => badge.active);
    if (!badges.length) return;
    const labels = [
      ...this.labelLayer.labels.map(item => item.element),
      ...this.activeLayer.flows.map(flow => flow.label),
    ];
    const overlayBounds = this.overlay.getBoundingClientRect();
    const occupied = labels.filter(element => !element.hidden).map(element => {
      const { left, top, right, bottom } = element.getBoundingClientRect();
      return {
        left: left - overlayBounds.left - 4, top: top - overlayBounds.top - 4,
        right: right - overlayBounds.left + 4, bottom: bottom - overlayBounds.top + 4,
      };
    });
    for (const atom of this.atoms.values()) {
      if (!atom.visible) continue;
      const center = this.screenPoint(atom.position);
      if (!center) continue;
      const radius = this.atomPixels(atom);
      occupied.push({
        left: center.x - radius, top: center.y - radius, right: center.x + radius, bottom: center.y + radius,
      });
    }
    for (const badge of badges) this.placeAtomBadge(badge, occupied);
  }

  screenPoint(point) {
    const projected = this.projected.copy(point).project(this.camera);
    if (Math.abs(projected.x) >= 0.98 || Math.abs(projected.y) >= 0.96 || Math.abs(projected.z) >= 1) return null;
    return { x: (0.5 + projected.x / 2) * this.width, y: (0.5 - projected.y / 2) * this.height };
  }

  atomPixels(atom) {
    const distance = this.camera.position.distanceTo(atom.position);
    return atom.scale.x * this.height / (2 * distance * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)));
  }

  placeAtomBadge(badge, occupied) {
    const atom = this.atoms.get(badge.id);
    const center = this.screenPoint(atom.position);
    badge.element.hidden = !center;
    badge.leader.hidden = !center;
    if (!center) return;
    badge.measure ??= { halfWidth: badge.element.offsetWidth / 2 + 3, halfHeight: badge.element.offsetHeight / 2 + 3 };
    const { halfWidth, halfHeight } = badge.measure;
    const x = center.x;
    const y = center.y;
    const radius = this.atomPixels(atom);
    const side = x < this.width / 2 ? -1 : 1;
    const horizontal = halfWidth + radius + 15;
    const vertical = halfHeight + radius + 13;
    const options = [
      [side * horizontal, -vertical], [side * horizontal, vertical], [side * horizontal, 0],
      [0, -vertical * 1.65], [0, vertical * 1.65],
      [-side * horizontal, -vertical], [-side * horizontal, vertical],
      [side * horizontal * 1.6, -vertical], [side * horizontal * 1.6, vertical],
    ];
    let best;
    for (const [dx, dy] of options) {
      const left = THREE.MathUtils.clamp(x + dx - halfWidth, 3, this.width - 2 * halfWidth - 3);
      const top = THREE.MathUtils.clamp(y + dy - halfHeight, 3, this.height - 2 * halfHeight - 3);
      const box = { left, top, right: left + 2 * halfWidth, bottom: top + 2 * halfHeight };
      const overlap = occupied.reduce((total, other) => total + overlapArea(box, other), 0);
      if (!best || overlap < best.overlap) best = { box, overlap };
      if (overlap === 0) break;
    }
    const left = best.box.left + halfWidth;
    const top = best.box.top + halfHeight;
    occupied.push(best.box);
    badge.element.style.left = `${left}px`;
    badge.element.style.top = `${top}px`;
    const dx = left - x;
    const dy = top - y;
    const distance = Math.hypot(dx, dy);
    const edge = Math.min(radius, distance * 0.6);
    badge.leader.style.left = `${x + dx * edge / (distance || 1)}px`;
    badge.leader.style.top = `${y + dy * edge / (distance || 1)}px`;
    badge.leader.style.width = `${distance - edge}px`;
    badge.leader.style.transform = `rotate(${Math.atan2(dy, dx)}rad)`;
  }

  projectLabel(element, point) {
    const location = this.screenPoint(point);
    element.hidden = !location;
    if (!location) return;
    element.style.left = `${location.x}px`;
    element.style.top = `${location.y}px`;
  }
}
