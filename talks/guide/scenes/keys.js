// The presenter's keys as caps. A ring points at the keys the presenter is talking about.
import { C, LEFT, MONO, SANS, heading, io, lin, round, roundRect, sheet, stage } from '../lib/look.js';

const KEYS = [['N', 'メモの帯'], ['P', '別窓のメモ'], ['O', '一覧'], ['.', '暗転'], ['A', '自動送り'], ['F', '全画面']];
const CAP = 116, COL = 540, ROW = 190, TOP = 300;
const at = i => ({ x: LEFT + (i % 3) * COL, y: TOP + Math.floor(i / 3) * ROW });
// Which keys each beat points at.
const FOCUS = [[], [0, 1], [2, 3]];

export default {
  id: 'keys', title: '話し手の道具', enterWith: 'dissolve',
  hud: { color: C.sub, alpha: .8 },
  beats: [
    { dur: 1, hold: 4, page: '6',
      notes: '話し手の道具は、どれもキー一つで出せます。' },
    { dur: .8, hold: 4,
      notes: 'メモは拍ごとに書いておきます。N で画面の下に、P で別の窓に出ます。' },
    { dur: .8, hold: 4,
      notes: 'O で一覧を出すと、どの場面へも跳べます。. で画面を暗くすると、聞き手の目が話し手に戻ります。' },
  ],
  create(ctx) {
    const base = stage(ctx);
    const title = heading(ctx, '話し手の道具');
    const lines = [
      'メモは拍ごとに書いておき、話し手だけが見る',
      '一覧からどの場面へも跳べ、暗転で聞き手の目を話し手に戻せる',
    ].map(t => ctx.text(t, { x: LEFT, y: 760, size: 38, font: SANS, color: C.ink }));
    const foot = ctx.text('? を押すと、キーの一覧がいつでも出る', { x: LEFT, y: 940, size: 30, font: SANS, color: C.sub });
    base.overlay.add(title, ...lines, foot);
    const caps = sheet(ctx, base.overlay, { x: 0, y: 0, w: 1920, h: 1080 }, (g, ...v) => {
      const [ground, focus, ring] = [v.slice(0, 6), v[6], v[7]];
      for (const [i, [key, label]] of KEYS.entries()) {
        const { x, y } = at(i), shown = ground[i];
        const lit = focus >= 0 && FOCUS[focus].includes(i);
        const dim = focus > 0 && !lit ? .35 : 1;
        g.globalAlpha = shown * dim;
        const lift = (1 - shown) * 24;
        g.fillStyle = '#fbfaf6';
        roundRect(g, x, y + lift, CAP, CAP, 18); g.fill();
        g.strokeStyle = C.ink; g.lineWidth = 3; g.stroke();
        g.fillStyle = C.ink;
        g.font = `500 60px ${MONO}`;
        g.textAlign = 'center';
        g.fillText(key, x + CAP / 2, y + lift + 80);
        g.textAlign = 'left';
        g.font = `400 40px ${SANS}`;
        g.fillText(label, x + CAP + 32, y + lift + 72);
        if (lit && ring > 0) {
          g.globalAlpha = ring;
          g.strokeStyle = C.red; g.lineWidth = 5;
          roundRect(g, x - 14, y - 14, CAP + 28, CAP + 28, 26); g.stroke();
        }
      }
    });
    return {
      update(s) {
        base.drift(s);
        title.show(s.k(0, 0, .6, lin), { style: 'rise', stagger: .3 });
        const ground = KEYS.map((_, i) => round(io(s.k(0, .1 + i * .08, .5 + i * .08))));
        foot.show(s.k(0, .5, 1, lin), { style: 'fade' });
        lines[0].show(s.k(1, .1, .8, lin), { style: 'rise', by: 'word', q: s.k(2, 0, .3, lin) });
        lines[1].show(s.k(2, .2, .8, lin), { style: 'rise', by: 'word' });
        const ring = s.beat === 0 ? 0 : io(s.k(s.beat, 0, .4));
        caps(...ground, s.beat, round(ring));
      },
      render(target) { base.paint(target); },
    };
  },
};
