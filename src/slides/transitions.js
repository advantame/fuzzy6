import { hash } from '../kit/random.js';

function transition(dur, linked, body) {
  return { dur, linked, create({ gfx }) {
    const pass = gfx.pass(`
      uniform sampler2D a, b;
      uniform float p, seed;
      out vec4 frag;
      void main() {
        if (p<=0.) {frag=texture(a,vUv);return;}
        if (p>=1.) {frag=texture(b,vUv);return;}
        ${body}
      }`, { a: null, b: null, p: 0, seed: hash(187) });
    return { render({ A, B, p, out }) {
      pass.uniforms.a.value = A.texture;
      pass.uniforms.b.value = B.texture;
      pass.uniforms.p.value = p;
      pass.render(out);
    } };
  } };
}
export const builtins = {
  cut: { dur: 0, linked: false, create: ({ gfx }) => ({ render: ({ A, B, p, out }) => gfx.copy(p ? B : A, out) }) },
  fade: transition(.7, false, 'frag=mix(texture(a,vUv),texture(b,vUv),p);'),
  wipe: transition(.9, true, `
    float edge=mix(-.04,1.04,p);
    frag=mix(texture(b,vUv),texture(a,vUv),smoothstep(edge-.04,edge+.04,vUv.x));`),
  push: transition(.85, true, `
    vec2 uv=vUv+vec2(smoothstep(0.,1.,p),0);
    frag=uv.x<1.?texture(a,uv):texture(b,uv-vec2(1,0));`),
  zoom: transition(1., true, `
    vec2 q=vUv-.5;
    frag=mix(texture(a,.5+q/(1.+.6*p)),texture(b,.5+q*(1.5-.5*p)),smoothstep(0.,1.,p));`),
  dissolve: transition(.85, false, `
    float n=fract(sin(dot(floor(vUv*uRes),vec2(45.7,17.3))+seed)*4538.2);
    frag=mix(texture(a,vUv),texture(b,vUv),step(n,p));`),
};
