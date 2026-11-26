// A point rides the scene's beats. The table lights the rate that is moving it right now.
import { C, SANS, heading, io, lin, round, sheet, stage } from '../lib/look.js';

const X = [300, 960, 1620], Y = 430;
const rows = [
  ['いまの拍', '1 倍'],
  ['続けて押したとき、前の拍', '3 倍で追いつく'],
  ['戻ったとき、後ろの拍', '2.4 倍で逆にたどる'],
];

export default {
  id: 'back', title: '戻ると、逆にたどる', enterWith: 'push',
  hud: { color: C.sub, alpha: .8 },
  beats: [
    { dur: .9, hold: 4, page: '3',
      notes: 'ここに、拍に合わせて進む点があります。下の表は、拍が進む速さです。' },
    { dur: 1.8, hold: 4,
      notes: '押すと、いまの拍が、決めた長さで進みます。' },
    { dur: 1.8, hold: 5,
      notes: '着く前にもう一度押すと、前の拍は 3 倍の速さで追いつきます。\n← を押すと、2.4 倍の速さで逆にたどります。\n（← を押してから、→ を素早く二回押してみせる）' },
  ],
  create(ctx) {
    const base = stage(ctx);
    const title = heading(ctx, '戻ると、逆にたどる');
    base.overlay.add(title);
    const draw = sheet(ctx, base.overlay, { x: 0, y: 0, w: 1920, h: 1080 }, (g, ground, travel, now, catching, rewinding) => {
      g.globalAlpha = ground;
      // The track, the part already travelled, and the stations.
      g.lineCap = 'round';
      g.lineWidth = 6;
      g.strokeStyle = C.rule;
      g.beginPath(); g.moveTo(X[0], Y); g.lineTo(X[2], Y); g.stroke();
      const x = X[0] + (X[2] - X[0]) * travel;
      g.strokeStyle = C.ink;
      g.beginPath(); g.moveTo(X[0], Y); g.lineTo(x, Y); g.stroke();
      g.font = `400 28px ${SANS}`;
      g.textAlign = 'center';
      for (const [i, sx] of X.entries()) {
        g.fillStyle = C.paper; g.strokeStyle = C.ink; g.lineWidth = 4;
        g.beginPath(); g.arc(sx, Y, 13, 0, Math.PI * 2); g.fill(); g.stroke();
        g.fillStyle = C.sub;
        g.fillText(`拍 ${i + 1}`, sx, Y + 66);
      }
      g.fillStyle = C.red;
      g.beginPath(); g.arc(x, Y, 26, 0, Math.PI * 2); g.fill();
      // The rate table. A lit row is the rate in effect this frame.
      const lit = [now, catching, rewinding], any = lit.some(Boolean);
      g.textAlign = 'left';
      for (const [i, [label, rate]] of rows.entries()) {
        const y = 680 + i * 86;
        g.fillStyle = C.rule;
        g.fillRect(X[0], y - 52, X[2] - X[0], 2);
        g.fillStyle = lit[i] ? C.red : any ? C.faint : C.ink;
        g.font = `400 34px ${SANS}`;
        g.fillText(label, X[0], y);
        g.font = `700 34px ${SANS}`;
        g.fillText(rate, 1180, y);
      }
    });
    return {
      update(s) {
        base.drift(s);
        title.show(s.k(0, 0, .6, lin), { style: 'rise', stagger: .3 });
        const p = s.p, b = s.beat;
        const travel = (io(p[1]) + io(p[2])) / 2;
        const now = p[b] > 0 && p[b] < 1 && b > 0;
        let catching = false, rewinding = false;
        for (let i = 0; i < s.n; i++) {
          if (i < b && p[i] < 1) catching = true;
          if (i > b && p[i] > 0) rewinding = true;
        }
        draw(round(io(s.k(0, 0, .5))), round(travel, 4), now, catching, rewinding);
      },
      render(target) { base.paint(target); },
    };
  },
};
