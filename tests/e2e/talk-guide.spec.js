import { expect, test } from '@playwright/test';
import { createHash } from 'node:crypto';
import { step } from '../../tools/inspect/runtime.mjs';

test.use({ viewport: { width: 480, height: 270 }, deviceScaleFactor: 1 });
const evaluate = (page, fn, arg) => step(page.evaluate(fn, arg), 60000);

test('the guide talk settles every beat and enters every scene without errors', async ({ page }) => {
  test.setTimeout(120000);
  const errors = [];
  page.on('pageerror', e => errors.push(String(e).slice(0, 160)));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text().slice(0, 160)); });
  await page.goto('/talks/guide/?headless&px=1');
  await page.waitForFunction(() => window.ready === true);
  const frames = await evaluate(page, async () => {
    const { default: talk } = await import('/talks/guide/talk.js');
    const api = window.__talk, canvas = document.querySelector('canvas');
    const probe = document.createElement('canvas');
    probe.width = 96; probe.height = 54;
    const g = probe.getContext('2d', { willReadFrequently: true });
    // Pixels that differ from the corner: something besides the paper was drawn.
    const ink = () => {
      g.drawImage(canvas, 0, 0, probe.width, probe.height);
      const d = g.getImageData(0, 0, probe.width, probe.height).data;
      let n = 0;
      for (let i = 0; i < d.length; i += 4)
        if (Math.abs(d[i] - d[0]) + Math.abs(d[i + 1] - d[1]) + Math.abs(d[i + 2] - d[2]) > 40) n++;
      return n;
    };
    const out = [];
    for (const [i, scene] of talk.scenes.entries()) {
      for (const [b, beat] of scene.beats.entries()) {
        api.test.seek(scene.id, b, (beat.delay ?? 0) + beat.dur);
        out.push({ at: `${scene.id}-${b + 1}`, ink: ink() });
      }
      if (i) { api.test.trans(scene.id, .5); out.push({ at: `${scene.id}-enter`, ink: ink() }); }
    }
    return out;
  });
  expect(errors).toEqual([]);
  expect(frames.length).toBe(30);
  for (const frame of frames) expect(frame.ink, frame.at).toBeGreaterThan(20);
});

// A resized page must match a page opened at that size: 2D layers and text atlases are
// rebuilt, not partly overwritten.
for (const [from, to] of [[960, 480], [480, 960]]) {
  test(`a resize from ${from} to ${to} px repaints like a fresh page`, async ({ page }) => {
    const open = async () => {
      await page.goto('/talks/guide/?headless&px=1');
      await page.waitForFunction(() => window.ready === true);
    };
    const shot = async () => {
      await evaluate(page, () => window.__talk.test.seek('beats', 3, 3));
      return createHash('sha256').update(await step(page.screenshot())).digest('hex');
    };
    await step(page.setViewportSize({ width: from, height: from * 9 / 16 }));
    await open();
    await shot();
    await step(page.setViewportSize({ width: to, height: to * 9 / 16 }));
    await evaluate(page, () => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
    const resized = await shot();
    await open();
    expect(resized).toBe(await shot());
  });
}

test('text keeps authored indentation and closing brackets after spaces', async ({ page }) => {
  await page.goto('/talks/guide/?headless&px=1');
  await page.waitForFunction(() => window.ready === true);
  const lines = await evaluate(page, async () => {
    const { text } = await import('/src/slides/text.js');
    const block = text('{\n  id: 1,\n  },\n};', { size: 20, font: 'monospace' });
    return block.lines.map(line => line.glyphs.map(g => g.t).join(''));
  });
  expect(lines).toEqual(['{', '  id: 1,', '  },', '};']);
});
