#!/usr/bin/env node
/**
 * npm run talk:capture -- <id> [sceneId ...] [--trans]
 * Requires npm run dev on port 5175. Writes 640×360 PNGs of each settled beat
 * and optionally the three interior transition samples to test-output/talks/<id>/.
 */
import { mkdir, stat } from 'node:fs/promises';
import { resolve } from 'node:path';
import { withBrowser } from './inspect/browser.mjs';
import { safeId, step, supervised } from './inspect/runtime.mjs';

await supervised(import.meta.url, async ([id, ...args]) => {
  const trans = args.includes('--trans'), ids = args.filter(arg => arg !== '--trans');
  if (!safeId(id) || !ids.every(safeId)) throw new Error('Usage: talk:capture <id> [sceneId ...] [--trans]');
  const dir = resolve(import.meta.dirname, '../test-output/talks', id);
  await mkdir(dir, { recursive: true });
  await withBrowser(async browser => {
    const page = await step(browser.newPage({ viewport: { width: 640, height: 360 } }));
    page.setDefaultTimeout(15000); page.setDefaultNavigationTimeout(15000);
    await page.goto(`http://127.0.0.1:5175/talks/${id}/?headless&px=1`);
    await page.waitForFunction(() => window.ready === true);
    const scenes = await step(page.evaluate(async id => {
      const { default: talk } = await import(`/talks/${id}/talk.js`);
      return talk.scenes.map(s => ({ id: s.id, times: s.beats.map(b => (b.delay ?? 0) + b.dur) }));
    }, id));
    if (ids.some(id => !scenes.some(s => s.id === id))) throw new Error('Unknown scene ID');
    let count = 0, bytes = 0;
    async function shot(name) {
      const path = resolve(dir, name + '.png');
      await page.screenshot({ path });
      count++; bytes += (await stat(path)).size;
    }
    for (const [i, scene] of scenes.entries()) {
      if (ids.length && !ids.includes(scene.id)) continue;
      if (!safeId(scene.id)) throw new Error('Invalid scene ID');
      for (const [beat, t] of scene.times.entries()) {
        await step(page.evaluate(([id, beat, t]) => window.__talk.test.seek(id, beat, t), [scene.id, beat, t]));
        await shot(`${scene.id}-${beat + 1}`);
      }
      if (trans && i > 0) for (const p of [.25, .5, .75]) {
        await step(page.evaluate(([id, p]) => window.__talk.test.trans(id, p), [scene.id, p]));
        await shot(`${scene.id}-trans-${100*p}`);
      }
    }
    console.log(`${dir} — ${count} PNG, ${bytes} bytes`);
  });
}, 240);
