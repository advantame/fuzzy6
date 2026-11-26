import { arrow, circle, line } from '../../../src/kit/draw.js';

const stock = '#faf6ed', ink = '#263d3a', jade = '#24796c', rust = '#b94a29';
const clear = { color: stock };
const rise = { style: 'rise', by: 'word', stagger: .3 };
const track = { style: 'track', by: 'glyph', stagger: .4 };
const drop = { style: 'drop', by: 'glyph', stagger: .35 };
const blur = { style: 'blur', by: 'line' };

export function figure(kind, title, caption) {
  return ctx => {
    const { THREE, gfx } = ctx, overlay = ctx.overlay();
    const font = '"IBM Plex Sans JP", sans-serif';
    const heading = ctx.text(title, { x: 150, y: 230, font, size: 128, color: ink });
    const body = ctx.text(caption, { x: 156, y: 460, font, size: 56, color: jade, maxWidth: 750 });
    const layer = ctx.layer2d({ x: 920, y: 210, w: 880, h: 690 });
    overlay.add(layer, heading, body);
    const space = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(35, 1, .1, 100);
    camera.position.z = 8;
    camera.setViewOffset(1920, 1080, -300, 0, 1920, 1080);
    let cube;
    if (kind === 'solid') {
      cube = new THREE.Mesh(new THREE.BoxGeometry(1.9, 1.45, 1.55),
        new THREE.MeshNormalMaterial({ flatShading: true }));
      space.add(cube);
    }
    let point, lastDraw = -1;
    const result = {
      async init() {
        if (kind === 'point') {
          point = new Image(); point.src = ctx.asset('point.svg');
          await point.decode();
        }
      },
      update(s) {
        heading.show(s.p[0], kind === 'solid' ? drop : rise);
        body.show(s.p[1] ?? s.p[0], kind === 'plane' ? blur : track);
        overlay.position.x = 110 * (1 - s.enter - s.exit);
        if (cube) {
          cube.scale.z = .015 + .985 * s.p[1];
          cube.rotation.set(.4 + .3 * s.p[0], .6 + .9 * s.p[1], .12);
          return;
        }
        const progress = kind === 'point' ? 1 : s.p[1];
        if (progress !== lastDraw) { layer.draw(diagram); lastDraw = progress; }
      },
      render(target) {
        gfx.draw(space, camera, target, clear);
        overlay.render(target);
      },
      resize() {
        const { x0, y0, x1, y1 } = ctx.view;
        camera.setViewOffset(1920, 1080, x0-420, y0, x1-x0, y1-y0);
      },
    };
    function diagram(g, s) {
      g.lineWidth = 10; g.strokeStyle = ink; g.fillStyle = rust;
      const end = 170 + 500 * (s.p[1] ?? 1);
      if (kind === 'point') {
        if (point) g.drawImage(point, 340, 275, 80, 80);
      } else if (kind === 'line') {
        line(g, 170, 350, end, 350);
        circle(g, 170, 350, 20); g.fill();
        circle(g, end, 350, 20); g.fill();
      } else {
        const height = 290 * s.p[1];
        g.fillStyle = jade; g.fillRect(130, 460-height, 530, height);
        g.strokeStyle = ink; line(g, 130, 460, 660, 460);
        g.fillStyle = rust; g.strokeStyle = rust;
        arrow(g, 730, 460, 730, 170, s.p[1], 24);
      }
    }
    if (kind === 'point') result.pointer = (_type, x, y) => Math.hypot(x-1300, y-525) < 100;
    return result;
  };
}
