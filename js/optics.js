import * as T from 'three';

// All custom materials below output display RGB, like the independent glass renderer.
export const ELEMENTS = {
  C: { name: '碳', color: '#536b8c', radius: 0.222 },
  N: { name: '氮', color: '#3866ff', radius: 0.232 },
  O: { name: '氧', color: '#ff3447', radius: 0.243 },
  S: { name: '硫', color: '#ffb522', radius: 0.298 },
  Cl: { name: '氯', color: '#36eb94', radius: 0.303 },
  H: { name: '氢', color: '#e1f1ff', radius: 0.141 },
};

export function rgb(color) {
  return new T.Color(color).convertLinearToSRGB();
}

// The floor of the solution falls off into darkness. The shafts are generated
// from a single angular coordinate, so they stay coherent across depths.
export function solution(scene) {
  const uniforms = { phase: { value: 0 }, aspect: { value: 1 }, wash: { value: new T.Vector3() } };
  const backdrop = new T.Mesh(
    new T.PlaneGeometry(2, 2),
    new T.ShaderMaterial({
      depthTest: false,
      depthWrite: false,
      uniforms,
      vertexShader: `varying vec2 st;
      void main(){st=uv;gl_Position=vec4(position.xy,1.,1.);}`,
      fragmentShader: `
      varying vec2 st;
      uniform float phase,aspect;
      uniform vec3 wash;
      float hash(float t){ return fract(sin(t)*43758.5453); }
      float noise(float x) {
        float f=fract(x); return mix(hash(floor(x)),hash(floor(x)+1.),f*f*(3.-2.*f));
      }
      void main(){
        vec2 p=(st-.5)*vec2(aspect,1.);
        float t=phase*.085;
        float dir=(p.x-.23)/(.99-p.y)+.24;
        float u=dir*6.+.4*sin(9.*dir+t)+.21*sin(26.*dir-t);
        float beams=.28*noise(u*1.8+t)+.28*noise(u*4.1-t)+.2*noise(u*8.5+t)+.15*noise(u*11.-t);
        float pool=exp(-dot(p*vec2(1.31,1.7),p*vec2(1.31,1.7)));
        float surface=exp(-length((p-vec2(.05,.57))*vec2(2.5,3.2)));
        float haze=pool*(.48+.45*st.y)+surface*(.55+beams*.81);
        vec3 ink=vec3(.009,.023,.049);
        vec3 col=ink+mix(wash,vec3(.08,.25,.31),st.y*st.y)*haze*(.74+.39*beams);
        col+=vec3(.14,.31,.38)*pow(beams,2.)*exp(-abs(dir)*1.6)*st.y;
        col+=wash*.18*pool*sin(5.*p.x-3.*p.y+t);
        col+=.01*(fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.005837))))-.5);
        gl_FragColor=vec4(col,1.);
      }`,
    }),
  );
  backdrop.frustumCulled = false;
  backdrop.renderOrder = -20;
  scene.add(backdrop);

  // Defocused solute and suspended points. Their sizes are in screen space.
  const seed = [],
    pos = [];
  for (let i = 0; i < 820; i++) {
    pos.push(Math.random(), Math.random(), Math.random());
    seed.push(i < 48 ? 2 : i < 180 ? 1 : 0, Math.random());
  }
  const motes = new T.BufferGeometry();
  motes.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  motes.setAttribute('seed', new T.Float32BufferAttribute(seed, 2));
  const dust = new T.Points(
    motes,
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: T.AdditiveBlending,
      uniforms: { phase: uniforms.phase, wash: uniforms.wash, pixels: { value: 1 } },
      vertexShader: `
      attribute vec2 seed;
      uniform float phase,pixels;
      varying float kind, light;
      void main(){
        kind=seed.x;
        float t=phase*(.18+seed.y*.2);
        vec2 p=position.xy+vec2(.018*sin(t+position.z*32.),phase*(.001+.006*seed.y));
        light=(.35+.65*position.z)*(.72+.28*sin(2.*t+seed.y*52.));
        gl_Position=vec4(fract(p)*2.12-1.06,.99998,1.);
        gl_PointSize=pixels*(1.1+seed.y*2.1+kind*kind*(1.5+6.*position.z));
      }`,
      fragmentShader: `
      varying float kind,light;
      uniform vec3 wash;
      void main(){
        vec2 p=gl_PointCoord-.5;
        float r=dot(p,p)*4.;
        float a=kind<.5 ? .62*exp(-3.*r) : kind<1.5 ? .24*exp(-3.*r) :
           .064*(1.-smoothstep(.45,1.,r))+.067*exp(-20.*abs(r-.54));
        gl_FragColor=vec4(vec3(.51,.83,.97)+wash,light*a);
      }`,
    }),
  );
  dust.renderOrder = -10;
  dust.frustumCulled = false;
  scene.add(dust);
  const ink = new T.Vector3(0.02, 0.079, 0.115);
  const tones = [
    new T.Vector3(0.046, 0.184, 0.365),
    new T.Vector3(0.34, 0.047, 0.19),
    new T.Vector3(0.015, 0.213, 0.232),
  ];
  return (time, aspect, ratio, channel, saturation) => {
    uniforms.phase.value = time;
    uniforms.aspect.value = aspect;
    dust.material.uniforms.pixels.value = ratio;
    uniforms.wash.value.copy(ink).lerp(tones[channel], saturation);
  };
}

// Analytic studio lights in view space. Instance RGB is the enamel pigment.
// Contact darkening uses only bonded neighbours, evaluated per vertex.
export function finish(rods = false) {
  return new T.ShaderMaterial({
    defines: rods ? { ROD: 1 } : {},
    vertexShader: `
      varying vec3 N, V, pigment;
      varying float occlusion, edge;
      #ifndef ROD
        attribute vec3 nb0,nb1,nb2,nb3;
        float contact(vec3 nb) {
          vec3 d=nb-instanceMatrix[0].x*normal;
          float dd=dot(d,d);
          return max(0.,dot(normal,d)*inversesqrt(dd+.001))*(.056/(.04+dd));
        }
      #endif
      void main(){
        pigment=instanceColor;
        vec4 pos=modelViewMatrix*instanceMatrix*vec4(position,1.);
        V=-pos.xyz;
        N=normalMatrix*mat3(instanceMatrix)*normal;
        occlusion=1.;
        edge=0.;
        #ifdef ROD
          edge=abs(position.y)*2.;
        #else
          occlusion-=contact(nb0)+contact(nb1)+contact(nb2)+contact(nb3);
        #endif
        gl_Position=projectionMatrix*pos;
      }`,
    fragmentShader: `
      varying vec3 N,V,pigment;
      varying float occlusion,edge;
      uniform float time;
      float lobe(vec3 r, vec3 at, float gloss){
        return pow(max(0.,dot(r,normalize(at))),gloss);
      }
      void main(){
        vec3 n=normalize(N);
        vec3 v=normalize(V);
        vec3 r=reflect(-v,n);
        float rim=1.-max(dot(n,v),0.);
        float key=dot(n,vec3(-.45,.73,.52));
        float bounce=dot(n,vec3(.7,-.65,.1));
        float glint=.12*sin(time*.27);
        #ifdef ROD
          float light=.68+.32*key+.22*bounce;
          light+=.48*pow(abs(dot(n,normalize(vec3(-.3,.61,.74)))),9.);
          vec3 c=pigment*(light+.22*rim);
          c+=vec3(.32,.48,.66)*pow(max(0.,r.y),6.);
          c+=vec3(.34,.69,1.)*pow(rim,2.);
          c*=1.-.72*smoothstep(.2,.82,edge);
        #else
          float light=.09+.97*smoothstep(-.59,1.,key)+.33*max(0.,bounce);
          vec3 c=pigment*light;
          c+=pigment*pigment*(.32*pow(max(0.,bounce),4.)+.15);
          // Narrow reflection of a light tent and the softbox above it.
          c+=vec3(.20,.29,.39)*smoothstep(.29,.54,r.y)*.59;
          c+=vec3(.21,.54,.86)*(.17+.45*rim)*exp(-23.*abs(r.y+.52-.18*r.x));
          c+=vec3(.8,.95,1.)*(.41*lobe(r,vec3(-.46+glint,.76,.42),10.)
             +.86*lobe(r,vec3(-.44+glint,.76,.42),103.));
          c+=vec3(.35,.76,1.)*(.94*lobe(r,vec3(.72,.4,-.44),19.)
             +.29*lobe(r,vec3(.6,-.66,.16),38.));
          c+=vec3(.97,.72,.4)*1.14*lobe(r,vec3(-.61,-.52,-.68),26.);
          float w=r.x+.55*r.y+.03*sin(r.y*8.+time*.27);
          c+=vec3(.75,.88,1.)*smoothstep(.84,.97,r.y)*(.23+.36*pow(abs(cos(w*16.)),7.));
          c+=vec3(.15,.43,.63)*.45*exp(-99.*abs(w-.34))*smoothstep(.17,.61,r.y);
          c+=mix(vec3(.52,.74,.96),pigment,.28)*pow(rim,2.9)*1.55;
          c*=clamp(occlusion,.38,1.);
        #endif
        gl_FragColor=vec4(c,1.);
      }`,
    uniforms: { time: { value: 0 } },
  });
}

// A single draw call for the luminescent fog, points of focus and travelling sparks.
export class Sparks extends T.Points {
  constructor(capacity = 6000) {
    const geom = new T.BufferGeometry();
    for (const [name, sz] of [
      ['position', 3],
      ['glow', 3],
      ['width', 1],
    ]) {
      geom.setAttribute(
        name,
        new T.BufferAttribute(new Float32Array(capacity * sz), sz).setUsage(T.DynamicDrawUsage),
      );
    }
    super(
      geom,
      new T.ShaderMaterial({
        uniforms: { scale: { value: 1 } },
        transparent: true,
        depthWrite: false,
        blending: T.AdditiveBlending,
        vertexShader: `
        attribute vec3 glow;
        attribute float width;
        varying vec3 radiance;
        uniform float scale;
        void main(){
          vec4 p=modelViewMatrix*vec4(position,1.);
          gl_PointSize=clamp(width*scale/max(-p.z,.1),1.,460.);
          radiance=glow;
          gl_Position=projectionMatrix*p;
        }`,
        fragmentShader: `
        varying vec3 radiance;
        void main(){
          vec2 p=gl_PointCoord-.5;
          float d=dot(p,p)*4.;
          gl_FragColor=vec4(radiance*(exp(-5.2*d)+.65*exp(-35.*d)),1.);
        }`,
      }),
    );
    this.renderOrder = 5;
    this.frustumCulled = false;
    this.n = 0;
  }
  dot(p, w, color, amp) {
    const attr = this.geometry.attributes;
    attr.position.setXYZ(this.n, p.x, p.y, p.z);
    attr.glow.setXYZ(this.n, color[0] * amp, color[1] * amp, color[2] * amp);
    attr.width.setX(this.n++, w);
  }
  flush(pixelScale) {
    this.material.uniforms.scale.value = pixelScale;
    this.geometry.setDrawRange(0, this.n);
    for (const attr of Object.values(this.geometry.attributes)) attr.needsUpdate = true;
    this.n = 0;
  }
}
