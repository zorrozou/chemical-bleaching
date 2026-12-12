import * as THREE from 'three';

// Studio coordinates are in beaker radii. Keep the liquid shell just inside
// the double wall so the meniscus is visible even from a shallow angle.
const LEVEL = 1.35;
const SEGMENTS = 144;
const STREAMS = [[-.42, .14], [.22, -.26], [.42, .32]];
const smooth = THREE.MathUtils.smoothstep;

function vessel() {
  // Outer heel, drawn wall, outward roll, inner wall and heavy glass foot.
  const profile = [
    [0,.012], [.72,.012], [.816,.013], [.858,.024], [.892,.046],
    [.914,.077], [.922,.116], [.922,.175], [.928,1.55],
    [.929,1.70], [.930,1.78], [.931,1.85], [.932,1.91], [.933,1.97],
    [.934,2.02], [.937,2.064], [.943,2.091], [.957,2.111], [.984,2.119],
    [1.002,2.130], [1.008,2.143], [1.004,2.158], [.989,2.166],
    [.962,2.164], [.938,2.150], [.918,2.128], [.907,2.095],
    [.902,2.040], [.901,1.970], [.900,1.90], [.899,1.84], [.898,1.77],
    [.897,1.69], [.896,1.55], [.890,.19], [.883,.15], [.864,.124],
    [.830,.108], [.764,.103], [0,.103],
  ].map(([r, y]) => new THREE.Vector2(r, y));
  const shell = new THREE.LatheGeometry(profile, SEGMENTS);
  const p = shell.attributes.position;
  // Draw the glass out at the pour spout. The two walls and the roll deform together.
  for (let i = 0; i < p.count; ++i) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    if (y < 1.69) continue;
    const side = Math.max(0, (x * .965 - z * .262) / Math.hypot(x, z));
    const pull = side ** 27 * smooth(y, 1.69, 2.135);
    p.setXYZ(i, x + .195 * pull, y + .055 * pull, z - .052 * pull);
  }
  shell.computeVertexNormals();
  // Weld shading normals across the duplicated UV seam.
  const n = shell.attributes.normal;
  for (let i = 0; i < profile.length; ++i) {
    const j = n.count - profile.length + i;
    const avg = new THREE.Vector3().fromBufferAttribute(n, i)
      .add(new THREE.Vector3().fromBufferAttribute(n, j)).normalize();
    n.setXYZ(i, avg.x, avg.y, avg.z);
    n.setXYZ(j, avg.x, avg.y, avg.z);
  }
  return shell;
}

function solution() {
  const profile = [[0,.107], [.776,.107], [.831,.113], [.858,.128], [.878,.152],
    [.887,.194], [.893, LEVEL - .035], [.893, LEVEL + .042]];
  for (let i = 0; i <= 64; ++i) {
    const r = .892 * (1 - i / 64);
    profile.push([r, LEVEL + .036 * Math.exp((r - .892) * 38)]);
  }
  return new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), SEGMENTS);
}

// Shared, deterministic turbulence. Low-pass mip levels keep thin veins calm
// when the whole experiment is reduced to a corner of the molecular view.
function randomField() {
  const pixels = new Uint8Array(128 * 128 * 4);
  let seed = 911;
  for (let i = 0; i < pixels.length; ++i) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    pixels[i] = seed >>> 24;
  }
  const field = new THREE.DataTexture(pixels, 128, 128);
  field.wrapS = field.wrapT = THREE.RepeatWrapping;
  field.magFilter = THREE.LinearFilter;
  field.minFilter = THREE.LinearMipmapLinearFilter;
  field.generateMipmaps = true;
  field.needsUpdate = true;
  return field;
}

const lighting = `
  uniform float clock, oxygen, concentration, stain;
  uniform vec3 dye, residual;
  float bell(float x) { return exp(-x*x); }
`;

const shared = lighting + `
  const float level = ${LEVEL};
  varying vec3 p, norm;
  varying float mirror;
  float strip(float x, float center, float width) {
    return bell((x - center) / max(width, .56 * fwidth(x)));
  }
  vec3 eye() {
    return normalize(vec3(cameraPosition.x, mirror * cameraPosition.y, cameraPosition.z) - p);
  }
  // Colors below are calibrated in display space, including the studio lights.
  vec4 finish(vec3 color, float opacity) {
    if (mirror < 0.) opacity *= .52 * exp(-max(p.y, 0.) * 7.);
    return vec4(color, clamp(opacity, 0., 1.));
  }
`;

const vertex = `
  varying vec3 p, norm;
  varying float mirror;
  void main() {
    p = position;
    norm = normal;
    mirror = modelMatrix[1][1] < 0. ? -1. : 1.;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.);
  }
`;

const glass = shared + `
  void main() {
    vec3 n = normalize(norm);
    vec3 v = eye();
    vec3 ray = reflect(-v, n);
    float face = clamp(abs(dot(n,v)), 0., 1.);
    float grazing = pow(1. - face, 3.);
    float radius = length(p.xz);
    float side = p.x / max(radius, .001);
    float wall = smoothstep(.84, .92, radius);
    float inside = step(dot(p.xz, n.xz), 0.);
    float heel = 1. - smoothstep(.055, .18, p.y);
    float lip = smoothstep(2.06, 2.125, p.y);
    float rolled = max(heel, lip);
    // The two vertical diffusers, one warm flag and a thin ceiling strip.
    float left = strip(ray.z, .35, .095) * smoothstep(.5, .9, -ray.x);
    float right = strip(ray.z, -.26, .075) * smoothstep(.5, .9, ray.x);
    float line = strip(ray.z, .58, .027) * smoothstep(.45, .7, -ray.x);
    float pane = strip(ray.z, -.74, .11) * smoothstep(.3, .55, ray.x);
    float ceiling = strip(ray.y, .88, .09) + .65 * strip(ray.y, -.76, .10);
    float key = (.58 * left + .69 * line + .59 * right + .47 * pane)
      * (.28 + .72 * smoothstep(.38, 2., p.y));
    float streak = .15 * strip(side, -.37, .092) + .08 * strip(side, .51, .068);
    float film = .026 + .58 * grazing + key + streak * .65;
    vec3 reflection = mix(vec3(.34,.59,.80), vec3(.86,.96,1.), clamp(.38 + key + grazing,0.,1.));
    reflection += vec3(.13,.065,.005) * right;
    float alpha = film;
    // The inner and outer lip create alternating dark and white bands.
    float ridge = ceiling + .74 * strip(ray.y, .08, .115) + .62 * grazing;
    ridge *= .69 + .31 * cos(5. * side + p.z * 4.);
    float foot = heel * (strip(p.y,.048,.010) + .55 * strip(p.y,.092,.005));
    vec3 band = vec3(.015,.046,.097) + vec3(.89,1.04,1.2) * (ridge + .83 * key + .105);
    band += dye * concentration * heel * .41 + vec3(.43,.66,.94) * foot;
    reflection = mix(reflection, band, rolled);
    alpha = mix(alpha, .71 + .27 * ridge, rolled);
    alpha *= mix(.23, 1., wall);
    alpha *= mix(1., .33, inside * (1. - lip));
    if (p.z < 0.) alpha *= mix(.42, .98, rolled);
    float row = (p.y - .37) / .13;
    float index = clamp(floor(row + .5), 0., 12.);
    float major = 1. - step(.1, mod(index, 4.));
    float rightEdge = .49;
    float leftEdge = rightEdge - .093 - .146 * major;
    float aa = clamp(fwidth(side), .001,.04);
    float tick = smoothstep(leftEdge-aa, leftEdge+aa, side) * (1. - smoothstep(rightEdge-aa, rightEdge+aa, side));
    tick *= 1. - smoothstep(.032, .061 + min(.19,fwidth(row)*.56), abs(row-index));
    tick *= step(0.,p.z) * (1. - inside);
    reflection = mix(reflection, vec3(.97,.985,1.), tick);
    alpha = mix(alpha, .85, tick);
    gl_FragColor = finish(reflection, alpha);
  }
`;

// Ripple normals propagate from the same three plume centers as the bubbles.
const water = shared + `
  uniform sampler2D field;
  vec2 wave(vec2 q, float delay) {
    float d = max(length(q), .0001);
    float age = fract(clock * .82 + delay);
    float r = d - .86 * age;
    return q / d * (.095 * sin(55. * r) * bell(r * 9.) * (1. - age));
  }
  float filament(vec3 q) {
    vec2 uv = vec2(q.x + .28 * q.z, q.y - .22 * q.z);
    uv.y += .034 * clock;
    uv += vec2(.16, .09) * sin(3.7 * uv.yx + .22 * clock + 2. * q.z);
    vec2 curl = texture2D(field, uv * .014 + vec2(.013 * q.z, -.001 * clock)).rg - .5;
    vec2 fold = texture2D(field, .034 * (uv + .36 * curl)).ba - .5;
    float thread = texture2D(field, .083 * (uv + .28 * curl + .12 * fold)).r;
    float body = .80 * curl.x + .32 * fold.y + .108 * (thread - .5);
    float strand = .23 * bell(12. * body) + .27 * bell(53. * body);
    return body + strand;
  }
  void main() {
    vec3 n = normalize(norm);
    vec3 v = eye();
    float radius = length(p.xz);
    float top = smoothstep(.06, .72, n.y);
    if (top > .01) {
      vec2 slope = .008 * sin(9. * p.xz + vec2(.52,-.75) * clock + 3. * p.zx);
      if (oxygen > .0) {
        slope += oxygen * (
          ${STREAMS.map(([x,z],i)=>`wave(p.xz - vec2(${x},${z}), ${(i*.31).toFixed(2)})`).join(' + ')}
        );
      }
      n = normalize(n + top * vec3(slope.x, 0., slope.y));
    }
    // Intersect the transmitted ray with the cylindrical far wall and floor.
    vec3 ray = refract(-v, n, .7502);
    float a = max(.0001, dot(ray.xz,ray.xz));
    float b = dot(p.xz,ray.xz);
    float wall = (sqrt(max(0., b*b + a*(.799 - radius*radius))) - b) / a;
    float floorHit = max(0., p.y - .103) / max(.001, -ray.y);
    float travel = min(wall, floorHit);
    vec3 end = p + ray * travel;
    float side = p.x / max(radius, .001);
    float rim = pow(1. - clamp(dot(v,n),0.,1.), 3.);
    float y = smoothstep(.1, level, p.y);
    float base = 1. - smoothstep(.09, .29, p.y);
    float inFloor = smoothstep(-.02,.02,wall - floorHit);
    float focus = strip(length(end.xz), .83, .042);
    float shaft = strip(end.x, -.48, .24) + .65 * strip(end.x,.63,.14);
    float arch = strip(end.y, .155, .021) + .37 * strip(end.y,.26,.079);
    vec3 clear = mix(vec3(.023,.057,.105),vec3(.19,.32,.44), .14 + .62 * y);
    clear += vec3(.24,.41,.54) * (.60 * shaft + .24 * arch + .22 * rim);
    clear += vec3(.22,.34,.45) * inFloor * (.17 + .87 * focus + .6 * base);
    clear += vec3(.18,.28,.32) * strip(side,.91,.061);
    clear += vec3(.27,.35,.42) * strip(side,-.885,.037);
    clear = mix(clear, residual * vec3(1.12,1.,.74) * (.43 + .59 * clear), stain);
    float strands = .0;
    if (concentration > .001 && top < .95) {
      strands = .55 * filament(p + ray * travel * .17)
              + .31 * filament(p + ray * travel * .43)
              + .14 * filament(p + ray * travel * .73);
    }
    float transition = 4. * concentration * (1. - concentration);
    float density = clamp(concentration + transition * (strands * 1.05 + .36 * (.48 - y)), 0., 1.);
    // Beer-Lambert attenuation gives long and short paths different hues.
    vec3 absorption = vec3(2.9) * (1. - dye) + .4;
    vec3 transmission = exp(-absorption * density * travel);
    vec3 light = clear * transmission;
    float scatter = .385 + .39 * y + .31 * shaft + .38 * focus + .10 * arch + .28 * base;
    float pool = bell((p.y - .25) * 3.1) * (.45 + .55 * cos(3.9*p.x - .8));
    float curl = smoothstep(.06,.46,strands);
    light += dye * density * scatter * (.97 + .76 * strands);
    light += mix(vec3(.10,.45,.96), dye + vec3(.38,.20,.35), .78)
      * density * (curl * .32 + .22 * pool + .32 * strip(side,-.84,.13));
    light *= 1. - .50 * strip(p.y,level-.025,.067) * density;
    light *= 1. - .34 * strip(side,.72,.12);
    light += vec3(.29,.55,.83) * rim * .32;
    vec3 reflected = reflect(-v, n);
    float softbox = strip(reflected.x, -.67,.22) + .64 * strip(reflected.x,.59,.15);
    vec3 surface = mix(vec3(.08,.18,.26), dye * .81 + .052, concentration);
    surface = mix(surface, vec3(.80,.71,.51) * residual, stain);
    surface += vec3(.48,.64,.81) * (.3 + .74 * softbox) * rim;
    surface += vec3(.20,.28,.33) * strip(reflected.y,.27,.023);
    surface *= 1. - .34 * p.z;
    vec3 color = mix(light, surface, top * .91);
    float meniscus = strip(radius, .878,.009) * top + strip(p.y, level + .021,.010) * (1. - top);
    color += vec3(.60,.76,.94) * (meniscus * .82 + .42 * base * rim);
    gl_FragColor = finish(color, .91 + .07 * density);
  }
`;

const studio = lighting + `
  varying vec2 screen;
  uniform vec2 lens;
  void main() {
    vec2 uv = screen * lens;
    vec3 ray = normalize(vec3(uv.x, .965 * uv.y - .262, -.965 - .262 * uv.y));
    vec3 floorPos = cameraPosition - ray * (cameraPosition.y / min(-.001, ray.y));
    vec2 point = floorPos.xz;
    float r = length(point);
    float beam = bell(length(vec2(uv.x+.037, (uv.y+.008)*1.12)) * 6.1);
    float desk = bell(point.y * .48) * bell(point.x * .62);
    vec3 color = vec3(.01961,.03922,.07059);
    color += vec3(.043,.117,.18) * beam;
    color += vec3(.042,.095,.139) * desk;
    float angle = atan(point.y, point.x);
    float scallop = sin(angle * 6. + 1.2) * .055 + .031 * sin(angle * 11.);
    float halo = bell((r - 1.02 - scallop) * 5.) * (.68 + .32 * cos(5. * angle));
    float caustic = bell((r - .98 - scallop) * 37.) * (.52 + .48 * cos(3. * angle));
    float shine = bell((r - .89) * 28.) * (.55 + .45 * cos(7. * angle));
    vec3 spill = mix(vec3(.28,.53,.74), dye, concentration);
    spill = mix(spill, residual, stain);
    color += spill * (.40 * halo + .52 * shine + .11 * desk);
    color += mix(spill, vec3(.62,.85,1.), .34) * caustic * .72;
    color *= .29 + .71 * smoothstep(.69,.97,r);
    float fade = 1. - smoothstep(.76,1.03,max(abs(screen.x),abs(screen.y)));
    gl_FragColor = vec4(color, fade * (.4 + .6 * desk));
  }
`;

const bubble = `
  varying vec3 viewRay, sphere;
  void main() {
    vec4 center = instanceMatrix * vec4(position,1.);
    viewRay = cameraPosition - center.xyz;
    sphere = normal;
    gl_Position = projectionMatrix * modelViewMatrix * center;
  }
`;
const fizz = `
  varying vec3 viewRay, sphere;
  void main() {
    vec3 n = normalize(sphere);
    float edge = 1. - max(dot(n,normalize(viewRay)),0.);
    float gleam = pow(max(0.,dot(n,vec3(-.43,.76,.48))),22.)
      + .82 * pow(max(0.,dot(n,vec3(.47,-.53,.70))),9.);
    vec3 c = mix(vec3(.014,.054,.098), vec3(.69,.90,1.), smoothstep(.21,.91,edge));
    c += vec3(1.3,1.45,1.51) * gleam;
    gl_FragColor = vec4(c, min(.96,.28 + edge + gleam * 2.));
  }
`;

export class MacroView {
  constructor(mount) {
    this.mount = mount;
    this.renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, powerPreference: 'low-power' });
    this.canvas = this.renderer.domElement;
    this.canvas.style.cssText = 'display:block;width:100%;height:100%';
    this.canvas.setAttribute('aria-hidden', 'true');
    mount.append(this.canvas);
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(18, 1, .1, 30);
    this.camera.position.set(0, 3.50, 9.0);
    this.camera.lookAt(0, 1.06, 0);
    this.motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    this.uniforms = {
      lens: { value: new THREE.Vector2() }, clock: { value: 0 }, oxygen: { value: 0 },
      concentration: { value: 1 }, stain: { value: 0 }, field: { value: randomField() },
      dye: { value: new THREE.Vector3() }, residual: { value: new THREE.Vector3() },
    };
    const material = (fragmentShader, side = THREE.FrontSide, vertexShader = vertex) =>
      new THREE.ShaderMaterial({
        uniforms: this.uniforms, vertexShader, fragmentShader, side,
        transparent: true, depthTest: false, depthWrite: false,
      });
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material(studio, THREE.FrontSide, `
      varying vec2 screen;
      void main() { screen = position.xy; gl_Position = vec4(position.xy, 0., 1.); }
    `));
    floor.frustumCulled = false;
    this.scene.add(floor);
    const shell = vessel();
    const glassBack = new THREE.Mesh(shell, material(glass, THREE.BackSide));
    const glassFront = new THREE.Mesh(shell, material(glass));
    const fluid = new THREE.Mesh(solution(), material(water));
    for (const [i, mesh] of [glassBack, fluid, glassFront].entries()) {
      const reflected = mesh.clone();
      reflected.scale.y = -1;
      reflected.renderOrder = i + 1;
      mesh.renderOrder = 4 + i * 2;
      this.scene.add(reflected, mesh);
    }
    this.bubbles = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 16, 12),
      material(fizz, THREE.FrontSide, bubble), 48);
    this.bubbles.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.bubbles.frustumCulled = false;
    this.bubbles.renderOrder = 7;
    this.bubbles.visible = false;
    this.scene.add(this.bubbles);
    this.matrix = new THREE.Matrix4();
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(mount);
    this.resize();
  }

  load(reaction) {
    this.reaction = reaction;
    const { dye, residual } = this.uniforms;
    if (reaction.id === 'so2') dye.value.set(.94,.014,.34);
    else if (reaction.id === 'h2o2') dye.value.set(.15,.145,.84);
    else dye.value.set(.038,.263,.83);
    residual.value.set(...new THREE.Color(reaction.color.after).convertLinearToSRGB().toArray());
    this.render(0, 0);
  }

  render(stepIndex, fraction) {
    if (!this.reaction || this.disposed) return;
    const sodium = this.reaction.id === 'na2o2';
    const sulfur = this.reaction.id === 'so2';
    const last = stepIndex === this.reaction.steps.length - 1;
    const progress = smooth(fraction, .17, .81);
    const mix = sulfur ? (last ? 1 - progress : stepIndex === 2 ? progress : 0) : (last ? progress : 0);
    const u = this.uniforms;
    u.concentration.value = sodium ? 0 : 1 - mix;
    u.stain.value = sodium || sulfur ? 0 : .78 * mix;
    u.clock.value = this.motion.matches ? 2 : 8 * (stepIndex + fraction);
    u.oxygen.value = sodium && last ? smooth(fraction, .19, .32) : 0;
    this.bubbles.visible = u.oxygen.value > 0;
    if (this.bubbles.visible) this.fizz(u.clock.value, u.oxygen.value);
    this.requestDraw();
  }

  fizz(time, strength) {
    for (let i = 0; i < this.bubbles.count; ++i) {
      const [x, z] = STREAMS[i % STREAMS.length];
      const seed = i * 2.399963;
      const age = (i * .61803399 + time * (.27 + .063 * (i % 7))) % 1;
      const r = (.013 + .038 * (.5 + .5 * Math.sin(seed * 8)) ** 2)
        * strength * smooth(age, 0, .12) * (1 - smooth(age, .92, 1));
      const dx = (.06 + .115 * (1 - age)) * Math.sin(seed * 4 + age * 5);
      const dz = .13 * Math.sin(seed + age * 2.7) * (1 - age);
      this.matrix.makeScale(r, r * .95, r).setPosition(x + dx, .15 + (LEVEL - .15) * age, z + dz);
      this.bubbles.setMatrixAt(i, this.matrix);
    }
    this.bubbles.instanceMatrix.needsUpdate = true;
  }

  resize() {
    const width = this.mount.clientWidth, height = this.mount.clientHeight;
    if (!width || !height || this.disposed) return;
    const aspect = width / height;
    const halfHeight = Math.max(1.48, 1.34 / aspect);
    const tangent = halfHeight / this.camera.position.distanceTo(new THREE.Vector3(0, 1.06, 0));
    this.camera.fov = 2 * THREE.MathUtils.radToDeg(Math.atan(tangent));
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
    this.uniforms.lens.value.set(tangent * aspect, tangent);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(920000 / (width * height))));
    this.renderer.setSize(width, height, false);
    this.requestDraw();
  }

  requestDraw() {
    if (this.frame || this.disposed) return;
    this.frame = requestAnimationFrame(() => {
      this.frame = 0;
      this.renderer.render(this.scene, this.camera);
    });
  }

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.frame);
    this.resizeObserver.disconnect();
    const resources = new Set();
    this.scene.traverse(object => {
      if (object.geometry) resources.add(object.geometry);
      if (object.material) resources.add(object.material);
    });
    for (const resource of resources) resource.dispose();
    this.bubbles.dispose();
    this.uniforms.field.value.dispose();
    this.renderer.dispose();
    this.canvas.remove();
  }
}
