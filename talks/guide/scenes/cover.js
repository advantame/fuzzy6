import { C, LEFT, SANS, io, lin, sheet, stage } from '../lib/look.js';

export default {
  id: 'cover', title: '拍で進むスライド', enterWith: 'fade',
  hud: { color: C.sub, alpha: .8 },
  beats: [
    { dur: 1.2, hold: 3, page: '1',
      notes: 'これから、このスライドそのものを使って、スライドの仕組みを紹介します。' },
    { dur: 1, hold: 4,
      notes: '押すたびに一歩ずつ進み、戻ると、来た道を逆にたどります。\nこの先の場面で、その一歩ずつを見ていきます。' },
  ],
  create(ctx) {
    const base = stage(ctx);
    const kicker = ctx.text('トークの再生系', { x: LEFT + 4, y: 318, size: 30, weight: 700, font: SANS, color: C.teal, tracking: 3 });
    const title = ctx.text('拍で進むスライド', { x: LEFT, y: 372, size: 150, weight: 700, font: SANS, color: C.ink });
    const lede = ctx.text('押すたびに一歩ずつ。戻れば、来た道を逆にたどる。',
      { x: LEFT + 4, y: 668, size: 44, font: SANS, color: C.sub });
    const rule = sheet(ctx, base.overlay, { x: 0, y: 600, w: 1920, h: 20 }, (g, p) => {
      g.fillStyle = C.red;
      g.fillRect(LEFT + 6, 6, (title.width - 6) * p, 7);
    });
    base.overlay.add(kicker, title, lede);
    return {
      update(s) {
        base.drift(s);
        kicker.show(s.k(0, 0, .5, lin), { style: 'fade' });
        title.show(s.k(0, .05, 1, lin), { style: 'rise', stagger: .45 });
        rule(Math.round(io(s.k(0, .45, 1.2)) * 400) / 400);
        lede.show(s.k(1, 0, 1, lin), { style: 'blur', stagger: .5 });
      },
      render(target) { base.paint(target); },
    };
  },
};
