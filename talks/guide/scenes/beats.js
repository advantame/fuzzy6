// The scene shows its own beats: one bar per beat, filled by that beat's progress p.
import { C, LEFT, MONO, SANS, heading, io, lin, round, sheet, stage } from '../lib/look.js';

const beats = [
  { dur: .9, hold: 4, page: '2',
    notes: 'スライドの一枚を、場面と呼びます。場面は、いくつかの拍に分かれています。\n押すと、拍が一つ進みます。' },
  { dur: 1, hold: 4,
    notes: '拍は、それぞれ 0 から 1 までの進みを持っています。\nいま押した拍の棒が、満ちていきます。' },
  { dur: 1, hold: 4,
    notes: '場面は、この進みの値から絵を作ります。\n（← を一度押して棒が速く戻るのを見せ、→ で戻ってくる）' },
  { dur: 2.4, hold: 4,
    notes: '動きの長さは、拍ごとに決めます。最後の拍は 2.4 秒かけています。' },
];
const captions = [
  '押すと、\n拍が一つ進む',
  '拍ごとに、進み p を\n0 から 1 まで持つ',
  '場面は、\np から絵を作る',
  '動きの長さは、\n拍ごとに決める',
];
const W = 370, GAP = 40, TOP = 350;
const cellX = i => LEFT + i * (W + GAP);

export default {
  id: 'beats', title: '一枚を拍に分ける', enterWith: 'wipe',
  hud: { color: C.sub, alpha: .8 },
  beats,
  create(ctx) {
    const base = stage(ctx);
    const title = heading(ctx, '一枚を、拍に分ける');
    const notes = captions.map((t, i) => ctx.text(t,
      { x: cellX(i), y: TOP + 262, size: 34, font: SANS, color: C.ink, maxWidth: W - 10, leading: 1.5 }));
    base.overlay.add(title, ...notes);
    const cells = sheet(ctx, base.overlay, { x: 0, y: TOP, w: 1920, h: 250 }, (g, ground, beat, durs, ...p) => {
      g.globalAlpha = ground;
      for (let i = 0; i < 4; i++) {
        const x = cellX(i), now = i === beat, done = p[i] >= 1;
        g.fillStyle = now ? C.red : i < beat || done ? C.ink : C.faint;
        g.font = `700 40px ${SANS}`;
        g.fillText(`拍 ${i + 1}`, x, 48);
        g.fillStyle = C.rule;
        g.fillRect(x, 92, W, 12);
        g.fillStyle = now ? C.red : C.ink;
        g.fillRect(x, 92, W * p[i], 12);
        g.font = `500 30px ${MONO}`;
        g.fillStyle = now ? C.red : C.sub;
        g.fillText(`p = ${p[i].toFixed(2)}`, x, 160);
        if (durs > 0) {
          g.globalAlpha = ground * durs;
          g.fillStyle = C.sub;
          g.font = `500 26px ${MONO}`;
          g.fillText(`dur ${beats[i].dur.toFixed(1)} 秒`, x, 212);
          g.globalAlpha = ground;
        }
      }
    });
    return {
      update(s) {
        base.drift(s);
        title.show(s.k(0, 0, .6, lin), { style: 'rise', stagger: .3 });
        for (const [i, note] of notes.entries())
          note.show(s.k(i, .15, beats[i].dur, lin), { style: 'rise', by: 'line', stagger: .3 });
        cells(round(io(s.k(0, 0, .4))), s.beat, round(io(s.k(3, 0, .5))), ...Array.from(s.p, v => round(v, 3)));
      },
      render(target) { base.paint(target); },
    };
  },
};
