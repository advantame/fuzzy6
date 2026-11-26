import { expect, test } from '@playwright/test';
import { createHash } from 'node:crypto';
import { decodePNG } from '../../tools/inspect/png.mjs';
import { step } from '../../tools/inspect/runtime.mjs';

test.use({ viewport: { width: 480, height: 270 }, deviceScaleFactor: 1 });
async function open(page, query) {
  await page.goto('/talks/sample/?px=1&' + query);
  await page.waitForFunction(() => window.ready === true);
}
const press = (page, key) => step(page.keyboard.press(key));
const evaluate = (page, fn, arg) => step(page.evaluate(fn, arg));

test('presenter keys, pointer, notes and accelerated transition', async ({ page }) => {
  await open(page, 'quick');
  await step(page.mouse.click(325, 131));
  await expect(page).toHaveURL(/#point$/);
  await press(page, 'n');
  await expect(page.locator('.talk-notes')).toContainText('場面 1 / 4 · 拍 1 / 2');
  await press(page, 'ArrowRight');
  await expect(page.locator('.talk-notes')).toContainText('赤い点');
  await press(page, 'ArrowLeft');
  await expect(page).toHaveURL(/#point$/);
  await press(page, 'Space');
  // Dispatch both presses in the same task, before the transition can finish.
  await evaluate(page, () => {
    for (let i = 0; i < 2; i++) window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }));
  });
  await expect(page).toHaveURL(/#line-2$/);
  await press(page, 'ArrowLeft'); await press(page, 'Backspace');
  await expect(page).toHaveURL(/#point-2$/);
  await press(page, 'h'); await expect(page.locator('.talk-help')).toBeVisible();
  await press(page, 'Escape'); await expect(page.locator('.talk-help')).toBeHidden();
});

test('warm thumbnails, overview, URL edits and separate notes', async ({ page }) => {
  await open(page, '#line-2');
  await press(page, 'o');
  const grid = page.locator('.talk-index');
  await expect(grid.locator('button[aria-current=true]')).toContainText('線分');
  expect(await step(grid.locator('img').evaluateAll(imgs => imgs.every(i => i.complete && i.naturalWidth > 0)))).toBe(true);
  await press(page, 'ArrowRight'); await press(page, 'Enter');
  await expect(page).toHaveURL(/#plane$/); await expect(grid).toBeHidden();
  await evaluate(page, () => { location.hash = 'solid-2'; });
  await expect.poll(() => evaluate(page, () => window.__talk.info().scene)).toBe('solid');
  await expect(page.locator('.talk-page')).toHaveText('8');
  const opened = page.waitForEvent('popup', { timeout: 5000 });
  await press(page, 'p');
  const notes = await opened;
  await expect(notes.getByRole('heading')).toHaveText('直方体');
  await press(notes, 'Home');
  await expect(page).toHaveURL(/#point$/);
  await expect(notes.locator('p')).toContainText('ひと呼吸');
});

test('blackout fades the canvas and auto advances from a delayed beat', async ({ page }) => {
  await open(page, 'quick');
  const canvas = page.locator('canvas');
  async function red() { return decodePNG(await canvas.screenshot()).pixels[0]; }
  await expect.poll(red).toBeGreaterThan(200);
  await press(page, 'b'); await expect.poll(red).toBe(0);
  await press(page, '.'); await expect.poll(red).toBeGreaterThan(200);
  await press(page, 'Home'); await press(page, 'a');
  await expect(page.locator('.talk-toast')).toContainText('開始');
  await expect(page).toHaveURL(/#point-2$/);
  await press(page, 'a'); await expect(page.locator('.talk-toast')).toContainText('止め');
});

test('headless seek, custom linked transition and redraw reproduce pixels', async ({ page }) => {
  const errors = [];
  page.on('pageerror', e => errors.push(e.message.slice(0, 200)));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)); });
  await open(page, 'headless');
  await expect(page.locator('.talk-page,.talk-notes,.talk-index,.talk-loading')).toHaveCount(0);
  async function shot(action) {
    await evaluate(page, ([method, ...args]) => window.__talk.test[method](...args), action);
    const png = await page.locator('canvas').screenshot();
    return createHash('sha256').update(decodePNG(png).pixels).digest('hex');
  }
  const seek = ['seek', 'line', 1, .4], trans = ['trans', 'plane', .5];
  const a = await shot(seek), b = await shot(trans);
  expect(a).not.toBe(b); expect(await shot(['draw'])).toBe(b);
  expect(await shot(['trans', 'plane', .75])).not.toBe(b);
  await shot(['seek', 'solid', 1, .8]);
  expect(await shot(seek)).toBe(a); expect(await shot(trans)).toBe(b);
  expect(errors).toEqual([]);
});

test('WebGL authoring APIs, all built-in transitions and target residency', async ({ page }) => {
  const errors = [];
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text().slice(0, 160)); });
  // Use an empty entry so each probe shares a single WebGL context.
  await step(page.route('**/probe.html*', route => route.fulfill({ contentType: 'text/html',
    body: '<!doctype html><meta charset="utf-8"><main></main>' })));
  await page.goto('/probe.html?headless&px=1');
  const result = await evaluate(page, async () => {
    const { createTalk } = await import('/src/slides/index.js');
    const names = ['start', 'cut', 'fade', 'wipe', 'push', 'zoom', 'dissolve'];
    const probes = [];
    const styles = ['rise', 'blur', 'type', 'fade', 'scatter', 'track', 'drop'];
    const scenes = names.map((name, i) => ({
      id: name, title: name, enterWith: i ? name : 'cut', beats: [{ dur: 1 }],
      create(ctx) {
        const scaled = ctx.gfx.target({ scale: .5 }), fixed = ctx.gfx.target({ w: 21, h: 13 });
        const shot = ctx.gfx.pass('uniform float base; out vec4 frag; void main(){frag=vec4(vUv.x,base,uTime*.1,1.);}', { base: i / 8 });
        const block = ctx.text([{ t: '読む（日本語）。', size: 30 }, { t: ' White space', size: 20 }],
          { maxWidth: 95, align: 'center', valign: 'middle' });
        const overlay = ctx.overlay(); overlay.add(block);
        probes.push({ fixed, scaled, block });
        return { update(s) { block.show(s.p[0], { style: styles[i], by: i % 2 ? 'word' : 'line' }); },
          render(target) {
            shot.render(fixed); ctx.gfx.copy(fixed, scaled);
            ctx.gfx.post(scaled, target, { tone: i % 2 ? 'agx' : 'aces', bloom: .1, ca: 1, fade: .1, grain: .01 });
            overlay.render(target);
          } };
      },
    }));
    const api = await createTalk(document.querySelector('main'), { scenes });
    for (const id of names.slice(1)) api.test.trans(id, .4);
    api.test.seek('zoom', 0, .5);
    const size = probe => [probe.scaled.width, probe.scaled.height, probe.fixed.width, probe.fixed.height];
    const block = probes[0].block;
    block.animate((glyph, out) => { out.dx = 2; out.rot = .3; out.alpha = .25; });
    const lineText = block.lines.map(line => line.glyphs.map(g => g.t).join(''));
    return { active: size(probes[5]), asleep: size(probes[0]), lineText, alpha: block.glyphs[0].rgba.getW(0),
      ms: api.test.perf('cut', 2) };
  });
  expect(errors).toEqual([]);
  expect(result.active).toEqual([240, 135, 21, 13]);
  expect(result.asleep).toEqual([2, 2, 2, 2]);
  expect(result.lineText.length).toBeGreaterThan(1);
  expect(result.lineText.every(line => !/^[）。、]|（$/u.test(line))).toBe(true);
  expect(result.lineText.some(line => line.includes('White'))).toBe(true);
  expect(result.alpha).toBe(.25); expect(result.ms).toBeGreaterThanOrEqual(0);
});

test('shows the Japanese fallback when WebGL 2 is unavailable', async ({ page }) => {
  await step(page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function(type, ...args) {
      return type === 'webgl2' ? null : original.call(this, type, ...args);
    };
  }));
  await page.goto('/talks/sample/?quick');
  await expect(page.locator('.talk-error')).toContainText('このトークの再生には WebGL 2 が要ります。');
});
