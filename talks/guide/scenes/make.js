// The shape of a scene, typed out, and the two commands that check and ship a talk.
import { C, LEFT, MONO, SANS, heading, lin, stage } from '../lib/look.js';

const CODE = [
  ['export default {'],
  ['  id: ', "'intro'", ', title: ', "'はじめに'", ', enterWith: ', "'wipe'", ','],
  ['  beats: [{ dur: ', '.8', ', notes: ', "'最初に言うこと'", ' }, …],'],
  ['  create(ctx) {'],
  ['    return { update(s) { … }, render(target, s) { … } };'],
  ['  },'],
  ['};'],
];
const COMMANDS = [
  ['npm run talk:capture -- <id>', '拍ごとの絵を撮って確かめる'],
  ['npm run talk:bundle -- <id>', '一つの HTML に書き出して配る'],
];

export default {
  id: 'make', title: '作ってみる', enterWith: 'fade',
  hud: { color: C.sub, alpha: .8 },
  beats: [
    { dur: 2.2, hold: 5, page: '7',
      notes: '場面は、このような形の JavaScript で書きます。\n拍の長さとメモを並べ、create の中で、進みから絵を作ります。' },
    { dur: 1, hold: 6,
      notes: '書いたら、拍ごとの絵を撮って確かめ、一つの HTML に書き出して配ります。\n契約は docs/slides.md にあります。' },
  ],
  create(ctx) {
    const base = stage(ctx);
    const title = heading(ctx, '作ってみる');
    // Strings in vermilion, numbers in teal, everything else in ink.
    const runs = CODE.flatMap((parts, row) => [
      ...parts.map(t => ({ t, color: /^'/.test(t) ? C.red : /^\.?\d/.test(t) ? C.teal : C.ink })),
      ...(row < CODE.length - 1 ? [{ t: '\n' }] : []),
    ]);
    const code = ctx.text(runs, { x: LEFT, y: 270, size: 34, font: MONO, leading: 1.6 });
    const cmds = COMMANDS.map(([cmd, what], i) => [
      ctx.text(cmd, { x: LEFT, y: 760 + i * 74, size: 32, font: MONO, color: C.ink }),
      ctx.text(what, { x: 1010, y: 762 + i * 74, size: 32, font: SANS, color: C.sub }),
    ]).flat();
    const spec = ctx.text('契約は docs/slides.md', { x: LEFT, y: 940, size: 30, font: SANS, color: C.sub });
    base.overlay.add(title, code, ...cmds, spec);
    return {
      update(s) {
        base.drift(s);
        title.show(s.k(0, 0, .6, lin), { style: 'rise', stagger: .3 });
        code.show(s.k(0, .3, 2.2, lin), { style: 'type' });
        for (const [i, t] of cmds.entries()) t.show(s.k(1, .1 + (i >> 1) * .2, .7 + (i >> 1) * .2, lin), { style: 'rise', by: 'word' });
        spec.show(s.k(1, .5, 1, lin), { style: 'fade' });
      },
      render(target) { base.paint(target); },
    };
  },
};
