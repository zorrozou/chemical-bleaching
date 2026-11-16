import * as THREE from 'three';
import { OrbitControls } from '../assets/OrbitControls.js';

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

const UP = new THREE.Vector3(0, 1, 0);
const FACE = new THREE.Vector3(0, 0, 1);
const CAMERA_DIRECTION = new THREE.Vector3(0.10, 0.13, 1).normalize();
const ARC_SEGMENTS = 30;
const smooth = value => value * value * (3 - 2 * value);
const bondId = ([a, b, order = 1]) => [a, b].sort().join('|') + '|' + order;

function createLabel(parent, text, className) {
  const element = document.createElement('span');
  element.className = className;
  element.textContent = text;
  element.hidden = true;
  parent.append(element);
  return element;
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
  constructor(mount, { onAtomSelect } = {}) {
    this.mount = mount;
    this.onAtomSelect = onAtomSelect;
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
    this.controls.addEventListener('change', () => this.requestDraw());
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
    this.root = new THREE.Group();
    this.scene.add(this.root);
    this.sphere = new THREE.SphereGeometry(1, 36, 24);
    this.cylinder = new THREE.CylinderGeometry(1, 1, 1, 18);
    this.tip = new THREE.ConeGeometry(0.135, 0.29, 16);
    this.fitBox = new THREE.Box3(new THREE.Vector3(-5, -2, -1), new THREE.Vector3(5, 2, 1));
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
    this.reaction = reaction;
    this.fitBox.makeEmpty();
    for (const [index, step] of reaction.steps.entries()) {
      const { positions, labels } = step.scene;
      for (const position of [...Object.values(positions), ...labels.map(label => label.at)]) {
        this.fitBox.expandByPoint(new THREE.Vector3(...position));
      }
      const previous = reaction.steps[Math.max(0, index - 1)].scene.positions;
      for (const { from, to } of step.flows ?? []) {
        for (const frame of [previous, positions]) {
          const point = value => {
            const coordinates = Array.isArray(value) ? value : frame[value] ?? positions[value] ?? previous[value];
            return new THREE.Vector3(...coordinates);
          };
          const arc = makeArc(point(from), point(to));
          const crest = arc.getPoint(0.5);
          crest.y += 0.55;
          this.fitBox.expandByPoint(crest);
        }
      }
    }
    this.fitBox.expandByScalar(0.7);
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

    for (const step of reaction.steps) {
      for (const bond of step.scene.bonds) {
        if (!this.bonds.has(bondId(bond))) this.bonds.set(bondId(bond), this.makeBond(bond));
      }
    }
    this.stepLayers = reaction.steps.map(step => this.makeStepLayer(step));
    this.activeLayer = null;
    this.reset();
    this.render(0, 1, { electron: true, labels: true });
  }

  makeBond([a, b, order = 1]) {
    const runs = Array.from({ length: order }, () => [a, b].map(id => {
      const color = ELEMENTS[this.reaction.atoms[id]].color;
      const material = new THREE.MeshStandardMaterial({
        color: new THREE.Color(color).lerp(new THREE.Color('#b5a4cc'), 0.58),
        roughness: 0.44, metalness: 0.14, transparent: true,
      });
      const mesh = new THREE.Mesh(this.cylinder, material);
      this.root.add(mesh);
      return mesh;
    }));
    return { a, b, runs };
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
        color: style.color, dashSize: 0.14, gapSize: 0.095, transparent: true, opacity: 0.74,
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
      return { ...flow, line, tip, beads, group, label, at: new THREE.Vector3() };
    });
    return { labels, flows, bondIds: new Set(step.scene.bonds.map(bondId)) };
  }

  updateBond(bond, opacity) {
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
    for (const [i, halves] of runs.entries()) {
      const shift = (i - (runs.length - 1) / 2) * 0.135;
      for (const [j, mesh] of halves.entries()) {
        mesh.position.copy(start).lerp(end, j === 0 ? 0.25 : 0.75).addScaledVector(offset, shift);
        mesh.quaternion.setFromUnitVectors(UP, axis);
        mesh.scale.set(radius, distance * 0.5 + 0.013, radius);
        setOpacity(mesh, opacity);
      }
    }
  }

  updateFlow(flow, fraction) {
    const point = value => Array.isArray(value)
      ? new THREE.Vector3(...value)
      : this.atoms.get(value).position.clone();
    const arc = makeArc(point(flow.from), point(flow.to));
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

  render(stepIndex, fraction, { electron = true, labels = true, selectedAtom = null } = {}) {
    if (!this.reaction) return;
    const index = Math.max(0, Math.min(this.reaction.steps.length - 1, stepIndex));
    const current = this.reaction.steps[index].scene;
    const previous = this.reaction.steps[Math.max(0, index - 1)].scene;
    const blend = smooth(THREE.MathUtils.clamp(fraction, 0, 1));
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
      const from = Number(previousLayer.bondIds.has(id));
      const to = Number(layer.bondIds.has(id));
      this.updateBond(bond, THREE.MathUtils.lerp(from, to, blend));
    }

    if (this.activeLayer && this.activeLayer !== layer) this.hideLayer(this.activeLayer);
    this.activeLayer = layer;
    this.showLabels = labels;
    for (const item of layer.labels) item.element.hidden = !labels;
    for (const flow of layer.flows) {
      flow.group.visible = electron;
      flow.label.hidden = !electron;
      if (electron) this.updateFlow(flow, blend);
    }

    const atom = this.atoms.get(selectedAtom);
    this.halo.visible = !!atom?.visible;
    if (this.halo.visible) {
      this.halo.position.copy(atom.position);
      this.halo.scale.copy(atom.scale).multiplyScalar(1.12);
    }
    this.requestDraw();
  }

  hideLayer(layer) {
    for (const item of layer.labels) item.element.hidden = true;
    for (const flow of layer.flows) {
      flow.group.visible = false;
      flow.label.hidden = true;
    }
  }

  fitDistance() {
    const { x, y, z } = this.fitBox.getSize(new THREE.Vector3());
    const halfFov = THREE.MathUtils.degToRad(this.camera.fov / 2);
    const vertical = y / 2 / Math.tan(halfFov);
    const horizontal = x / 2 / (Math.tan(halfFov) * this.camera.aspect);
    return Math.max(vertical, horizontal) * 1.15 + z / 2;
  }

  resize() {
    const width = this.mount.clientWidth;
    const height = this.mount.clientHeight;
    if (!width || !height) return;
    const previousFit = this.fitDistance();
    this.width = width;
    this.height = height;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
    if (!this.sized) {
      this.sized = true;
      this.reset();
      return;
    }
    this.setDistance(this.controls.getDistance() * this.fitDistance() / previousFit);
    this.requestDraw();
  }

  reset() {
    const distance = this.fitDistance();
    this.controls.minDistance = distance * 0.45;
    this.controls.maxDistance = distance * 2.75;
    this.camera.position.copy(this.target).addScaledVector(CAMERA_DIRECTION, distance);
    this.controls.target.copy(this.target);
    this.controls.update();
    this.requestDraw();
  }

  setDistance(distance) {
    const fit = this.fitDistance();
    this.controls.minDistance = fit * 0.45;
    this.controls.maxDistance = fit * 2.75;
    const zoom = THREE.MathUtils.clamp(distance, this.controls.minDistance, this.controls.maxDistance);
    const offset = new THREE.Vector3().subVectors(this.camera.position, this.controls.target);
    this.camera.position.copy(this.controls.target).add(offset.setLength(zoom));
    this.controls.update();
    this.requestDraw();
  }

  zoom(direction) {
    this.setDistance(this.controls.getDistance() * (direction > 0 ? 0.82 : 1.22));
  }

  requestDraw() {
    if (this.queued) return;
    this.queued = true;
    requestAnimationFrame(() => {
      this.queued = false;
      if (!this.width || !this.height) return;
      this.renderer.render(this.scene, this.camera);
      if (!this.activeLayer) return;
      for (const item of this.activeLayer.labels) {
        if (this.showLabels) this.projectLabel(item.element, item.at);
      }
      for (const flow of this.activeLayer.flows) {
        if (flow.group.visible) this.projectLabel(flow.label, flow.at);
      }
    });
  }

  projectLabel(element, point) {
    const projected = this.projected.copy(point).project(this.camera);
    const visible = Math.abs(projected.x) < 0.98 && Math.abs(projected.y) < 0.96 && Math.abs(projected.z) < 1;
    element.hidden = !visible;
    if (!visible) return;
    element.style.left = `${(0.5 + projected.x / 2) * this.width}px`;
    element.style.top = `${(0.5 - projected.y / 2) * this.height}px`;
  }
}
