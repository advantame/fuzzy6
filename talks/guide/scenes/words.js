// One sentence, seven ways in. Each beat brings in one style; the next beat sends it out.
import { C, LEFT, MONO, SANS, heading, lin, sheet, stage } from '../lib/look.js';

const SENTENCE = '押すたびに、一歩ずつ。';
const STYLES = [
  ['rise', '行の下から伸びて出る', 1.2],
  ['blur', 'ぼかしから、像を結ぶ', 1.3],
  ['type', '一字ずつ打ち込む', 1.1],
  ['fade', '溶けるように現れる', 1.1],
  ['scatter', '散った字が集まる', 1.5],
  ['track', '広がった字間が詰まる', 1.3],
  ['drop', '上から落ちて弾む', 1.4],
];
const OUT = .35;

export default {
  id: 'words', title: '文字の出し方', enterWith: 'fade',
  hud: { color: C.sub, alpha: .8 },
  beats: STYLES.map(([name, , dur], i) => ({ dur, hold: 2.5, ...(i ? {} : { page: '5' }),
    notes: i ? `${name}。` : '文字の出し方は七つあります。同じ一文で比べます。最初は rise です。' })),
  create(ctx) {
    const base = stage(ctx);
    const title = heading(ctx, '文字の出し方');
    const lines = STYLES.map(() => ctx.text(SENTENCE,
      { x: 960, y: 540, size: 112, weight: 700, font: SANS, color: C.ink, align: 'center', valign: 'middle' }));
    const names = STYLES.map(([name]) => ctx.text(name,
      { x: 960, y: 372, size: 44, font: MONO, color: C.red, align: 'center', valign: 'middle' }));
    const says = STYLES.map(([, text]) => ctx.text(text,
      { x: 960, y: 700, size: 36, font: SANS, color: C.sub, align: 'center', valign: 'middle' }));
    base.overlay.add(title, ...lines, ...names, ...says);
    const chips = sheet(ctx, base.overlay, { x: 0, y: 860, w: 1920, h: 90 }, (g, ground, beat) => {
      g.globalAlpha = ground;
      g.font = `500 30px ${MONO}`;
      const widths = STYLES.map(([name]) => g.measureText(name).width), gap = 56;
      let x = 960 - (widths.reduce((a, b) => a + b, 0) + gap * (STYLES.length - 1)) / 2;
      for (const [i, [name]] of STYLES.entries()) {
        g.fillStyle = i === beat ? C.red : i < beat ? C.ink : C.faint;
        g.fillText(name, x, 50);
        if (i === beat) g.fillRect(x, 66, widths[i], 4);
        x += widths[i] + gap;
      }
    });
    return {
      update(s) {
        base.drift(s);
        title.show(s.k(0, 0, .6, lin), { style: 'rise', stagger: .3 });
        for (const [i, [style, , dur]] of STYLES.entries()) {
          const leave = i + 1 < s.n ? s.k(i + 1, 0, OUT, lin) : 0;
          lines[i].show(s.k(i, OUT * .6, dur, lin), { style, q: leave, seed: 7 });
          names[i].show(s.k(i, OUT * .4, OUT * .4 + .5, lin), { style: 'fade', q: leave });
          says[i].show(s.k(i, OUT, OUT + .6, lin), { style: 'fade', q: leave, stagger: .5 });
        }
        chips(s.k(0, 0, .5), s.beat);
      },
      render(target) { base.paint(target); },
    };
  },
};
