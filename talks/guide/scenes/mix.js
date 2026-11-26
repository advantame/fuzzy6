// Two pictures, one shader, one screen. The screen card shows the mix at the slider's p.
import { C, LEFT, MONO, SANS, arrowLine, heading, io, lin, round, roundRect, sheet, stage } from '../lib/look.js';

const CARD = { w: 400, h: 225 };
const A = { x: LEFT, y: 300 }, B = { x: LEFT, y: 600 };
const BOX = { x: 760, y: 410, w: 400, h: 300 };
const OUT = { x: 1360, y: 448 };
const NAMES = ['cut', 'fade', 'wipe', 'push', 'zoom', 'dissolve'];

function picture(g, x, y, which) {
  const dark = which === 'B';
  g.fillStyle = dark ? C.night : '#fbfaf6';
  g.fillRect(x, y, CARD.w, CARD.h);
  g.fillStyle = dark ? C.nightInk : C.ink;
  g.font = `700 120px ${SANS}`;
  g.textAlign = 'center';
  g.fillText(which, x + CARD.w / 2, y + 158);
  g.textAlign = 'left';
  g.fillStyle = dark ? '#5fb3a5' : C.red;
  g.fillRect(x + 28, y + CARD.h - 40, dark ? 120 : 70, 10);
}

export default {
  id: 'mix', title: '二枚を描いて、混ぜる', enterWith: 'zoom',
  hud: { color: C.sub, alpha: .8 },
  beats: [
    { dur: 1, hold: 4, page: '4',
      notes: '場面から場面へ移るとき、前の場面と次の場面を、別々の絵に描いておきます。' },
    { dur: 2.6, hold: 4,
      notes: '渡りのシェーダが、二枚を進み p に合わせて混ぜ、画面に出します。\n渡りの間も、二つの場面は動き続けます。' },
    { dur: .9, hold: 5,
      notes: '組み込みの渡りは六つです。トークの側で、自前の渡りも足せます。\nこの場面には、zoom で入りました。' },
  ],
  create(ctx) {
    const base = stage(ctx);
    const title = heading(ctx, '二枚を描いて、混ぜる');
    const tail = ctx.text('組み込みの渡りは六つ。トークの側で、自前の渡りも足せる。',
      { x: LEFT, y: 955, size: 32, font: SANS, color: C.sub });
    base.overlay.add(title, tail);
    const draw = sheet(ctx, base.overlay, { x: 0, y: 0, w: 1920, h: 1080 }, (g, ground, p, chips) => {
      g.globalAlpha = ground;
      picture(g, A.x, A.y, 'A');
      picture(g, B.x, B.y, 'B');
      g.fillStyle = C.sub;
      g.font = `400 28px ${SANS}`;
      g.fillText('前の場面の絵', A.x, A.y - 18);
      g.fillText('次の場面の絵', B.x, B.y - 18);
      // The shader box with its slider.
      g.strokeStyle = C.ink; g.lineWidth = 3;
      roundRect(g, BOX.x, BOX.y, BOX.w, BOX.h, 18); g.stroke();
      g.fillStyle = C.ink;
      g.font = `700 36px ${SANS}`;
      g.fillText('渡りのシェーダ', BOX.x + 40, BOX.y + 80);
      const sx = BOX.x + 40, sw = BOX.w - 80, sy = BOX.y + 170;
      g.fillStyle = C.rule; g.fillRect(sx, sy, sw, 10);
      g.fillStyle = C.red; g.fillRect(sx, sy, sw * p, 10);
      g.beginPath(); g.arc(sx + sw * p, sy + 5, 15, 0, Math.PI * 2); g.fill();
      g.font = `500 30px ${MONO}`;
      g.fillText(`p = ${p.toFixed(2)}`, sx, sy + 76);
      // Arrows into and out of the shader.
      g.strokeStyle = C.ink; g.fillStyle = C.ink; g.lineWidth = 3;
      arrowLine(g, A.x + CARD.w + 20, A.y + CARD.h / 2, BOX.x - 16, BOX.y + 90);
      arrowLine(g, B.x + CARD.w + 20, B.y + CARD.h / 2, BOX.x - 16, BOX.y + BOX.h - 90);
      arrowLine(g, BOX.x + BOX.w + 16, BOX.y + BOX.h / 2, OUT.x - 20, OUT.y + CARD.h / 2);
      // The screen: B wipes over A at p.
      picture(g, OUT.x, OUT.y, 'A');
      g.save();
      g.beginPath(); g.rect(OUT.x, OUT.y, CARD.w * p, CARD.h); g.clip();
      picture(g, OUT.x, OUT.y, 'B');
      g.restore();
      g.globalAlpha = ground;
      g.strokeStyle = C.ink; g.lineWidth = 3;
      g.strokeRect(OUT.x, OUT.y, CARD.w, CARD.h);
      g.fillStyle = C.sub;
      g.font = `400 28px ${SANS}`;
      g.fillText('画面', OUT.x, OUT.y - 18);
      // The built-in transitions, the one that brought us here in vermilion.
      if (chips > 0) {
        g.globalAlpha = ground * chips;
        g.font = `500 32px ${MONO}`;
        let x = LEFT;
        for (const name of NAMES) {
          g.fillStyle = name === 'zoom' ? C.red : C.ink;
          g.fillText(name, x, 900);
          x += g.measureText(name).width + 48;
        }
      }
    });
    return {
      update(s) {
        base.drift(s);
        title.show(s.k(0, 0, .6, lin), { style: 'rise', stagger: .3 });
        tail.show(s.k(2, .15, .9, lin), { style: 'fade', stagger: .4 });
        draw(round(io(s.k(0, 0, .6))), round(io(s.k(1, .2, 2.6)), 3), round(io(s.k(2, 0, .5))));
      },
      render(target) { base.paint(target); },
    };
  },
};
