import chars from 'virtual:chars/talks/sample';
import { figure } from './scenes/figure.js';

const pageInk = { color: '#263d3a' }, pageJade = { color: '#24796c', alpha: 1 };
const lift = {
  dur: .95, linked: true,
  create({ gfx }) {
    const pass = gfx.pass(`
      uniform sampler2D before,after; uniform float amount; out vec4 frag;
      void main() {
        vec2 uv=vUv-vec2(0,smoothstep(0.,1.,amount));
        frag=uv.y<0.?texture(after,uv+vec2(0,1)):texture(before,uv);
      }`, { before: null, after: null, amount: 0 });
    return { render({ A, B, p, out }) {
      pass.uniforms.before.value = A.texture; pass.uniforms.after.value = B.texture;
      pass.uniforms.amount.value = p; pass.render(out);
    } };
  },
};
export default {
  fonts: [{ family: 'IBM Plex Sans JP', weight: 400, chars }],
  transitions: { lift },
  scenes: [
    { id: 'point', title: '点', beats: [
      { dur: .48, delay: .12, hold: .45, page: '1', notes: '点を指して、ひと呼吸置く。' },
      { dur: .5, hold: .6, page: '2', notes: '点は位置を表します。\n赤い点を押したまま説明する。' },
    ], create: figure('point', '点', '位置を表す') },
    { id: 'line', title: '線分', enterWith: 'push', beats: [
      { dur: .5, page: '3', notes: '最初の点を指す。' },
      { dur: .8, page: '4', notes: '点をまっすぐ動かすと、跡が線分になります。' },
    ], create: figure('line', '線分', '点をまっすぐ動かす') },
    { id: 'plane', title: '長方形', enterWith: 'lift', beats: [
      { dur: .5, page: '5', notes: '線分の長さに注目してもらう。' },
      { dur: .8, page: '6', notes: '線分を垂直に動かすと、長方形を描けます。' },
    ], create: figure('plane', '長方形', '線分を垂直に動かす') },
    { id: 'solid', title: '直方体', enterWith: 'wipe',
      hud: s => s.beat ? pageJade : pageInk,
      beats: [
        { dur: .6, hold: .4, page: '7', notes: '面を手前に動かす様子を示す。' },
        { dur: .8, page: '8', notes: '奥行きが加わり、直方体になります。' },
      ], create: figure('solid', '直方体', '面を垂直に動かす') },
  ],
};
