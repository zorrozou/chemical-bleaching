import * as THREE from 'three';

const STEPS = 64;
const LIQUID_TOP = 1.31;
const LIGHT_BLUE = new THREE.Color('#d8f1ff');

function around(angle, radius, height) {
  return new THREE.Vector3(radius * Math.sin(angle), height, radius * Math.cos(angle));
}

function glassPoint(angle, radius, height) {
  const lip = Math.max(0, Math.sin(angle)) ** 28;
  const taper = THREE.MathUtils.smoothstep(height, 1.60, 2.05);
  return around(angle, radius + .20 * lip * taper, height + .05 * lip * taper);
}

function loop(radius, height, shaped = false) {
  const points = Array.from({ length: STEPS }, (_, index) => {
    const angle = index / STEPS * 2 * Math.PI;
    return shaped ? glassPoint(angle, radius, height) : around(angle, radius, height);
  });
  return new THREE.CatmullRomCurve3(points, true);
}

function stroke(points, thickness, color, opacity) {
  const path = Array.isArray(points) ? new THREE.CatmullRomCurve3(points) : points;
  const material = new THREE.MeshBasicMaterial({ color, opacity, transparent: true, depthWrite: false });
  const mesh = new THREE.Mesh(new THREE.TubeGeometry(path, 56, thickness, 6, path.closed), material);
  mesh.renderOrder = 5;
  return mesh;
}

function beaker() {
  const profile = new THREE.LatheGeometry([
    [0, .12], [.65, .12], [.73, .14], [.77, .20], [.78, .29], [.84, 2.05],
  ].map(([radius, height]) => new THREE.Vector2(radius, height)), STEPS);
  const vertices = profile.getAttribute('position');
  for (let i = 0; i < vertices.count; i += 1) {
    const x = vertices.getX(i);
    const z = vertices.getZ(i);
    const point = glassPoint(Math.atan2(x, z), Math.hypot(x, z), vertices.getY(i));
    vertices.setXYZ(i, point.x, point.y, point.z);
  }
  profile.computeVertexNormals();

  const shell = new THREE.Mesh(profile, new THREE.MeshPhongMaterial({
    color: '#97bcf4', specular: '#e7edff', shininess: 110,
    transparent: true, opacity: .17, depthWrite: false, side: THREE.DoubleSide,
  }));
  shell.renderOrder = 4;

  const rim = stroke(loop(.84, 2.05, true), .023, '#d2e1ff', .76);
  const innerRim = stroke(loop(.802, 2.042, true), .011, '#b6aaee', .45);
  const foot = stroke(loop(.754, .168), .020, '#b4bcff', .56);
  const edge = stroke([around(-.73, .783, .30), around(-.73, .810, 1.24), around(-.73, .834, 1.99)], .012, '#d5ebff', .41);
  const reflection = stroke([around(-.33, .787, .41), around(-.33, .81, 1.25), around(-.33, .833, 1.91)], .018, '#eef3ff', .18);

  const group = new THREE.Group();
  group.add(shell, rim, innerRim, foot, edge, reflection);
  for (const [index, height] of [.54, .79, 1.04, 1.29, 1.54].entries()) {
    const radius = .784 + (height - .29) / 1.76 * .06;
    const end = index % 2 === 0 ? .70 : .61;
    group.add(stroke([around(.51, radius, height), around((.51 + end) / 2, radius, height), around(end, radius, height)], .010, '#e1e7ff', .50));
  }
  return group;
}

export class MacroView {
  constructor(mount) {
    this.mount = mount;
    this.frame = 0;
    this.renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, powerPreference: 'low-power' });
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.canvas = this.renderer.domElement;
    this.canvas.style.cssText = 'display:block;width:100%;height:100%';
    this.canvas.setAttribute('aria-hidden', 'true');
    mount.append(this.canvas);

    this.scene = new THREE.Scene();
    this.camera = new THREE.OrthographicCamera(-1.45, 1.45, 1.45, -1.45, .1, 20);
    this.camera.position.set(2.45, 3.22, 5.5);
    this.camera.lookAt(0, 1.14, 0);
    this.scene.add(new THREE.HemisphereLight('#e6e5ff', '#5b366c', 2.0));
    const light = new THREE.DirectionalLight('#fff3e7', 2.15);
    light.position.set(-2, 5, 4);
    this.scene.add(light, beaker());

    const base = new THREE.Mesh(new THREE.CircleGeometry(.99, STEPS), new THREE.MeshBasicMaterial({
      color: '#4e3d72', opacity: .32, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    }));
    base.rotation.x = -Math.PI / 2;
    this.scene.add(base, stroke(loop(.98, .015), .009, '#a58bcc', .27));

    this.body = new THREE.Mesh(new THREE.CylinderGeometry(.785, .736, LIQUID_TOP - .185, STEPS, 1, true), new THREE.MeshPhongMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, shininess: 36, emissiveIntensity: .12,
    }));
    this.body.position.y = (LIQUID_TOP + .185) / 2;
    this.body.renderOrder = 1;
    this.surface = new THREE.Mesh(new THREE.CircleGeometry(.786, STEPS), new THREE.MeshPhongMaterial({
      transparent: true, depthWrite: false, shininess: 78, specular: '#e3e9ff', emissiveIntensity: .14,
    }));
    this.surface.position.y = LIQUID_TOP;
    this.surface.rotation.x = -Math.PI / 2;
    this.surface.renderOrder = 2;
    this.meniscus = stroke(loop(.783, LIQUID_TOP + .006), .013, '#e9f2ff', .59);
    this.meniscus.renderOrder = 2;
    this.scene.add(this.body, this.surface, this.meniscus);

    const bubbleGeometry = new THREE.SphereGeometry(1, 18, 12);
    this.bubbles = Array.from({ length: 11 }, (_, index) => {
      const material = new THREE.MeshPhongMaterial({
        color: '#bbebff', specular: '#fff8ff', shininess: 97, emissive: '#7dc8e3', emissiveIntensity: .17,
        transparent: true, opacity: 0, depthWrite: false,
      });
      const mesh = new THREE.Mesh(bubbleGeometry, material);
      mesh.renderOrder = 3;
      mesh.visible = false;
      this.scene.add(mesh);
      return { mesh, index, angle: index * 2.39, size: .052 + .017 * (index % 5) };
    });

    this.before = new THREE.Color();
    this.after = new THREE.Color();
    this.color = new THREE.Color();
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(mount);
    this.resize();
  }

  load(reaction) {
    this.reaction = reaction;
    this.before.set(reaction.color.before);
    this.after.set(reaction.color.after);
    this.render(0, 0);
  }

  render(stepIndex, fraction) {
    if (!this.reaction) return;
    const phase = THREE.MathUtils.smoothstep(fraction, .15, .78);
    const sulfur = this.reaction.id === 'so2';
    const sodium = this.reaction.id === 'na2o2';
    const last = stepIndex === this.reaction.steps.length - 1;
    const blend = sulfur ? (stepIndex === 2 ? phase : last ? 1 - phase : 0) : last ? phase : 0;
    this.color.lerpColors(this.before, this.after, blend);

    const clear = sodium ? 1 : sulfur ? blend : 0;
    this.body.material.color.copy(this.color);
    this.body.material.emissive.copy(this.color);
    this.body.material.opacity = .83 - .59 * clear;
    this.surface.material.color.copy(this.color).lerp(LIGHT_BLUE, .16);
    this.surface.material.emissive.copy(this.color);
    this.surface.material.opacity = .80 - .51 * clear;
    this.meniscus.material.color.copy(this.color).lerp(LIGHT_BLUE, .50 + .35 * clear);

    const bubbling = sodium && last && fraction > .20;
    for (const { mesh, size, angle, index } of this.bubbles) {
      const age = bubbling ? THREE.MathUtils.clamp((fraction - .21 - index * .036) / .76, 0, 1) : 0;
      mesh.visible = age > 0;
      if (!mesh.visible) continue;
      const radius = .24 + .11 * (index % 4);
      const rise = age * (1.62 + .37 * (index % 3));
      mesh.position.set(Math.cos(angle + age * .68) * radius, .22 + rise, Math.sin(angle) * radius);
      mesh.scale.setScalar(size * (.46 + .54 * age));
      mesh.material.opacity = Math.min(age * 5, 1) * (.78 - .28 * age);
    }
    this.requestDraw();
  }

  resize() {
    const width = this.mount.clientWidth;
    const height = this.mount.clientHeight;
    if (!width || !height) return;
    const aspect = width / height;
    const halfHeight = Math.max(1.31, 1.06 / aspect);
    this.camera.left = -halfHeight * aspect;
    this.camera.right = halfHeight * aspect;
    this.camera.top = halfHeight;
    this.camera.bottom = -halfHeight;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
    this.requestDraw();
  }

  requestDraw() {
    if (this.frame) return;
    this.frame = requestAnimationFrame(() => {
      this.frame = 0;
      this.renderer.render(this.scene, this.camera);
    });
  }

  dispose() {
    cancelAnimationFrame(this.frame);
    this.resizeObserver.disconnect();
    const resources = new Set();
    this.scene.traverse(object => {
      if (object.geometry) resources.add(object.geometry);
      if (object.material) resources.add(object.material);
    });
    for (const resource of resources) resource.dispose();
    this.renderer.dispose();
    this.canvas.remove();
  }
}
