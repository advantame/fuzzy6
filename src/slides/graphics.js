import * as THREE from 'three';
import { hash } from '../kit/random.js';

const vertex = `
in vec3 position;
in vec2 uv;
out vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }
`;
const triangle = new THREE.BufferGeometry();
triangle.setAttribute('position', new THREE.Float32BufferAttribute([-1,-1,0, 3,-1,0, -1,3,0], 3));
triangle.setAttribute('uv', new THREE.Float32BufferAttribute([0,0, 2,0, 0,2], 2));

export function graphics(renderer) {
  renderer.autoClear = false;
  const size = new THREE.Vector2();
  const targetType = renderer.extensions.has('EXT_color_buffer_float') ? THREE.HalfFloatType : THREE.UnsignedByteType;
  const camera = new THREE.Camera();
  const view = { camera: new THREE.OrthographicCamera(0, 1920, 0, 1080, -10000, 10000) };
  function viewport(w, h, ratio) {
    const fit = Math.min(w / 1920, h / 1080);
    view.x0 = (1920 - w / fit) / 2;
    view.y0 = (1080 - h / fit) / 2;
    view.x1 = 1920 - view.x0;
    view.y1 = 1080 - view.y0;
    renderer.setSize(Math.max(1, Math.floor(w * ratio)), Math.max(1, Math.floor(h * ratio)), false);
    renderer.getDrawingBufferSize(size);
    view.scale = size.x / (view.x1 - view.x0);
    Object.assign(view.camera, { left: view.x0, right: view.x1, top: view.y0, bottom: view.y1 });
    view.camera.updateProjectionMatrix();
  }
  function draw(scene, cam, target, { clear = true, color = 0, alpha = 1 } = {}) {
    renderer.setRenderTarget(target ?? null);
    if (clear) { renderer.setClearColor(color, alpha); renderer.clear(); }
    renderer.render(scene, cam);
  }
  function scope() {
    const targets = [];
    let sleeping = false;
    function resizeTarget({ rt, opts }) {
      const scale = opts.scale ?? 1;
      rt.setSize(sleeping ? 2 : Math.max(1, Math.round(opts.w ?? size.x * scale)),
        sleeping ? 2 : Math.max(1, Math.round(opts.h ?? size.y * scale)));
    }
    function resize(sleep = sleeping) {
      sleeping = sleep;
      targets.forEach(resizeTarget);
    }
    function target(opts = {}) {
      const rt = new THREE.WebGLRenderTarget(2, 2, {
        depthBuffer: opts.depth ?? true, type: opts.type ?? targetType,
        minFilter: opts.filter ?? THREE.LinearFilter, magFilter: opts.filter ?? THREE.LinearFilter,
        wrapS: opts.wrap ?? THREE.ClampToEdgeWrapping, wrapT: opts.wrap ?? THREE.ClampToEdgeWrapping,
        generateMipmaps: opts.mips ?? false,
      });
      const entry = { rt, opts };
      targets.push(entry);
      resizeTarget(entry);
      return rt;
    }
    function pass(source, values = {}) {
      const uniforms = { uRes: { value: new THREE.Vector2() }, uTime: { value: 0 } };
      for (const [name, val] of Object.entries(values))
        uniforms[name] = val && Object.hasOwn(val, 'value') ? val : { value: val };
      const fragment = source.replace(/^\s*#version 300 es\s*/, '');
      const defaults = [['in', 'vec2', 'vUv'], ['uniform', 'vec2', 'uRes'], ['uniform', 'float', 'uTime']]
        .filter(([kind, type, name]) => !new RegExp(`\\b${kind}\\s+${type}\\s+${name}\\b`).test(fragment))
        .map(parts => parts.join(' ') + ';').join('\n');
      const material = new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, uniforms,
        vertexShader: 'precision highp float;\n' + vertex,
        fragmentShader: 'precision highp float;\n' + defaults + '\n' + fragment,
        depthWrite: false, depthTest: false, blending: THREE.NoBlending });
      const mesh = new THREE.Mesh(triangle, material);
      mesh.frustumCulled = false;
      return { uniforms, render(dst) {
        uniforms.uRes.value.set(dst?.width ?? size.x, dst?.height ?? size.y);
        uniforms.uTime.value = gfx.time;
        renderer.setRenderTarget(dst ?? null);
        renderer.render(mesh, camera);
      } };
    }
    const gfx = { renderer, time: 0, pass, draw, target, resize, copy, post };
    return gfx;
  }
  let copyPass, postPass;
  function copy(src, dst) {
    copyPass ??= shared.pass('uniform sampler2D tex; out vec4 frag; void main(){frag=texture(tex,vUv);}', { tex: null });
    copyPass.uniforms.tex.value = src.texture;
    copyPass.render(dst);
  }
  function post(src, dst, opts = {}) {
    postPass ??= shared.pass(postShader, { tex: null, dims: new THREE.Vector2(), grade: new THREE.Vector4(),
      lens: new THREE.Vector4(), glow: new THREE.Vector3(), tone: 0, fadeColor: new THREE.Color(),
      seed: hash(21), toneMappingExposure: 1 });
    const u = postPass.uniforms;
    u.tex.value = src.texture;
    u.dims.value.set(src.width, src.height);
    u.grade.value.set(opts.exposure ?? 1, opts.contrast ?? 1, opts.saturation ?? 1, opts.fade ?? 0);
    u.lens.value.set(opts.vignette ?? 0, opts.grain ?? 0, opts.ca ?? 0, this.time);
    u.glow.value.set(opts.bloom ?? 0, opts.threshold ?? 1, opts.radius ?? 2);
    u.tone.value = opts.tone === 'agx' ? 2 : opts.tone === 'aces' ? 1 : 0;
    u.fadeColor.value.set(opts.fadeColor ?? 0);
    postPass.render(dst);
  }
  const shared = scope();
  const screen = shared.pass(`
    uniform sampler2D tex; uniform float black; out vec4 frag;
    void main() {
      vec3 c=max(texture(tex,vUv).rgb,vec3(0));
      c=mix(1.055*pow(c,vec3(1./2.4))-.055,12.92*c,lessThanEqual(c,vec3(.0031308)));
      float d=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))-.5;
      frag=vec4((c+d/255.)*(1.-black),1.);
    }`, { tex: null, black: 0 });
  function present(src, black = 0) {
    screen.uniforms.tex.value = src.texture;
    screen.uniforms.black.value = black;
    screen.render(null);
  }
  function overlay() {
    const scene = new THREE.Scene(), options = { clear: false };
    scene.render = target => draw(scene, view.camera, target, options);
    return scene;
  }
  return { view, viewport, scope, shared, overlay, present };
}

const postShader = `
uniform sampler2D tex;
uniform vec2 dims;
uniform vec4 grade, lens;
uniform vec3 glow, fadeColor;
uniform int tone;
uniform float seed;
out vec4 frag;
#include <tonemapping_pars_fragment>
void main() {
  vec2 r=vUv-.5;
  vec3 c=texture(tex,vUv).rgb;
  if(lens.z!=0.) {
    vec2 d=r*lens.z/dims;
    c.r=texture(tex,vUv+d).r; c.b=texture(tex,vUv-d).b;
  }
  if(glow.x!=0.) {
    vec3 sum=vec3(0);
    for(int j=-1;j<=1;j++) for(int i=-1;i<=1;i++)
      sum+=max(texture(tex,vUv+vec2(i,j)*glow.z/dims).rgb-glow.y,vec3(0));
    c+=glow.x*sum/9.;
  }
  c=max(c*grade.x,vec3(0));
  if(tone==1) c=ACESFilmicToneMapping(c);
  if(tone==2) c=AgXToneMapping(c);
  c=mix(vec3(dot(c,vec3(.2126,.7152,.0722))),c,grade.z);
  c=(c-.18)*grade.y+.18;
  c*=1.-lens.x*smoothstep(.05,.5,dot(r,r));
  c+=lens.y*(fract(sin(dot(gl_FragCoord.xy,vec2(71.7,13.1))+seed+lens.w)*4375.3)-.5);
  frag=vec4(mix(c,fadeColor,grade.w),1);
}`;
