// The guide talk's look: one paper, one ink, vermilion for what is being pointed at.
import { clamp, inOutCubic } from '../../../src/kit/ease.js';

export const C = {
  paper: '#f4f1ea', ink: '#1c2226', sub: '#6b747a', faint: '#a9a79f', rule: '#d6d0c3',
  red: '#d1432b', teal: '#2c7a6e', night: '#172024', nightInk: '#eef2ef',
};
export const SANS = '"IBM Plex Sans JP", sans-serif';
export const MONO = '"IBM Plex Mono", "IBM Plex Sans JP", monospace';
export const LEFT = 160;

// A scene's base: the paper, an overlay in logical coordinates, and a small drift that
// follows a linked transition, so the content leans the way the picture is moving.
export function stage(ctx, color = C.paper) {
  const { THREE, gfx } = ctx;
  const empty = new THREE.Scene(), camera = new THREE.Camera(), overlay = ctx.overlay();
  const clear = { color };
  return {
    overlay,
    drift(s, reach = 70) { overlay.position.x = reach * ((1 - s.enter) - s.exit); },
    paint(target) { gfx.draw(empty, camera, target, clear); overlay.render(target); },
  };
}

export function heading(ctx, str) {
  return ctx.text(str, { x: LEFT, y: 118, size: 64, weight: 700, font: SANS, color: C.ink });
}

// A 2D layer that repaints only when its inputs change.
export function sheet(ctx, overlay, opts, draw) {
  const layer = ctx.layer2d(opts);
  overlay.add(layer);
  let key = '';
  return (...values) => {
    const next = values.join(',');
    if (next === key) return;
    key = next;
    layer.draw(g => draw(g, ...values));
  };
}

export const io = p => inOutCubic(clamp(p));
// Text styles ease themselves; hand them linear progress.
export const lin = p => p;
export const round = (v, digits = 2) => Math.round(v * 10 ** digits) / 10 ** digits;

export function roundRect(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

export function arrowLine(g, x0, y0, x1, y1, p = 1, head = 16) {
  if (p <= 0) return;
  const x = x0 + (x1 - x0) * p, y = y0 + (y1 - y0) * p, a = Math.atan2(y1 - y0, x1 - x0);
  g.beginPath(); g.moveTo(x0, y0); g.lineTo(x, y); g.stroke();
  g.beginPath();
  g.moveTo(x, y);
  g.lineTo(x - head * Math.cos(a - .45), y - head * Math.sin(a - .45));
  g.lineTo(x - head * Math.cos(a + .45), y - head * Math.sin(a + .45));
  g.closePath(); g.fill();
}
