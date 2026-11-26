import * as THREE from 'three';
import { clamp, outBack } from '../kit/ease.js';
import { hash2 } from '../kit/random.js';

const noStart = /^[\]｝}］”’、。，．,.)）」』】〕〉》！？!?：:；;ー…ぁぃぅぇぉっゃゅょゎァィゥェォッャュョヮヵヶ々]/u;
const noEnd = /[[{［｛“‘(（「『【〔〈《]$/u;
const western = /^[!-~\p{Script=Latin}\p{Number}\p{Mark}’]+$/u;
const graphemes = new Intl.Segmenter('ja', { granularity: 'grapheme' });
const words = new Intl.Segmenter('ja', { granularity: 'word' });
const PAD = 8;
const measure = document.createElement('canvas').getContext('2d');

function layout(str, opts) {
  const runs = typeof str === 'string' ? [{ t: str }] : str;
  const glyphs = [], lines = [];
  const tracking = opts.tracking ?? 0, max = opts.maxWidth ?? Infinity;
  let offset = 0, word = -1;
  const wordStarts = new Set(Array.from(words.segment(runs.map(run => run.t).join('')), w => w.index));
  let units = [];
  function flush() {
    let row = [], width = 0;
    const commit = () => {
      const visibleWidth = row.length ? width - tracking : 0;
      lines.push({ glyphs: row, width: visibleWidth, size: row.reduce((n, g) => Math.max(n, g.size), row.length ? 0 : opts.size ?? 64) });
      row = []; width = 0;
    };
    for (const unit of units) {
      const advance = unit.reduce((sum, g) => sum + g.advance, 0);
      if (!unit[0].space && row.length && width + advance - tracking > max) {
        while (row.at(-1)?.space) width -= row.pop().advance;
        if (row.length) commit();
      }
      if (row.length || !unit[0].space) {
        for (const g of unit) row.push(g);
        width += advance;
      }
    }
    commit();
    units = [];
  }
  for (const run of runs) {
    for (const { segment: t } of graphemes.segment(run.t)) {
      if (wordStarts.has(offset)) word++;
      offset += t.length;
      if (t === '\n') { flush(); continue; }
      const size = run.size ?? opts.size ?? 64;
      const font = run.font ?? opts.font ?? 'sans-serif';
      const css = /\d+px\b/.test(font) ? font : `${size}px ${font}`;
      measure.font = css;
      const metrics = measure.measureText(t);
      const g = { t, size, font: css, color: new THREE.Color(run.color ?? opts.color ?? '#ffffff'),
        advance: metrics.width + tracking, space: /^\s+$/u.test(t), word,
        left: Math.ceil(metrics.actualBoundingBoxLeft), right: Math.ceil(metrics.actualBoundingBoxRight),
        ascent: Math.ceil(metrics.actualBoundingBoxAscent), descent: Math.ceil(metrics.actualBoundingBoxDescent) };
      const unit = units.at(-1), prev = unit?.at(-1);
      if (prev && (noEnd.test(prev.t) || noStart.test(t) || (western.test(prev.t) && western.test(t)))) unit.push(g);
      else units.push([g]);
    }
  }
  flush();
  const leading = opts.leading ?? 1.2;
  const lineHeight = line => leading <= 4 ? line.size * leading : leading;
  const width = lines.reduce((w, line) => Math.max(w, line.width), 0);
  const height = lines.reduce((h, line) => h + lineHeight(line), 0);
  const ax = { center: .5, right: 1 }[opts.align] ?? 0;
  const ay = { center: .5, middle: .5, bottom: 1 }[opts.valign] ?? 0;
  let y = -ay * height;
  for (const [lineIndex, line] of lines.entries()) {
    let x = -ax * line.width;
    for (const g of line.glyphs) {
      g.x = x; g.y = y + (lineHeight(line) - g.size) / 2 + g.size * .84;
      g.line = lineIndex;
      if (!g.space) { g.index = glyphs.length; glyphs.push(g); }
      x += g.advance;
    }
    y += lineHeight(line);
  }
  return { glyphs, lines, width, height, box: { x: (opts.x ?? 0) - ax * width, y: (opts.y ?? 0) - ay * height, w: width, h: height } };
}

// Pack just the ink and a sampling margin. Large blocks spill into another atlas.
function atlasPages(glyphs) {
  const pages = [];
  let page, x = 0, y = 0, row = 0;
  for (const g of glyphs) {
    g.w = Math.max(1, g.left + g.right) + 2 * PAD;
    g.h = Math.max(1, g.ascent + g.descent) + 2 * PAD;
    if (Math.max(g.w, g.h) > 2048) throw new Error('Glyph exceeds atlas size');
    if (x + g.w > 2048) { x = 0; y += row; row = 0; }
    if (!page || y + g.h > 2048) {
      pages.push(page = { glyphs: [], w: 0, h: 0 });
      x = y = row = 0;
    }
    g.u = x; g.v = y;
    page.glyphs.push(g);
    x += g.w; row = Math.max(row, g.h);
    page.w = Math.max(page.w, x); page.h = Math.max(page.h, y + row);
  }
  return pages;
}

function glyphMesh(page) {
  const canvas = document.createElement('canvas');
  canvas.width = page.w; canvas.height = page.h;
  const g = canvas.getContext('2d');
  g.fillStyle = 'white';
  const geo = new THREE.BufferGeometry();
  const count = page.glyphs.length * 4;
  function attribute(name, components, dynamic = false) {
    const attr = new THREE.Float32BufferAttribute(count * components, components);
    if (dynamic) attr.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute(name, attr);
    return attr;
  }
  const position = attribute('position', 3, true), uv = attribute('uv', 2);
  const rgba = attribute('rgba', 4, true), blur = attribute('soft', 1, true);
  const indices = [];
  for (const [i, ch] of page.glyphs.entries()) {
    g.font = ch.font;
    g.fillText(ch.t, ch.u + PAD + ch.left, ch.v + PAD + ch.ascent);
    for (let j = 0; j < 4; j++)
      uv.setXY(i * 4 + j, (ch.u + (j % 2) * ch.w) / page.w, 1 - (ch.v + (j >> 1) * ch.h) / page.h);
    const k = i * 4;
    indices.push(k, k+1, k+2, k+1, k+3, k+2);
    Object.assign(ch, { position, rgba, blur, vertex: k });
  }
  geo.setIndex(indices);
  const texture = new THREE.CanvasTexture(canvas);
  const material = new THREE.ShaderMaterial({ side: THREE.DoubleSide, forceSinglePass: true,
    transparent: true, depthTest: false, depthWrite: false,
    uniforms: { atlas: { value: texture }, texel: { value: new THREE.Vector2(1 / page.w, 1 / page.h) } },
    vertexShader: `
      attribute vec4 rgba; attribute float soft;
      varying vec4 tint; varying float radius; varying vec2 coord;
      void main(){coord=uv;tint=rgba;radius=soft;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}
    `, fragmentShader: `
      uniform sampler2D atlas; uniform vec2 texel;
      varying vec4 tint; varying float radius; varying vec2 coord;
      void main(){
        float a=texture2D(atlas,coord).a;
        if(radius>.01){
          float sum=a*4.;
          for(int j=-1;j<=1;j++) for(int i=-1;i<=1;i++)
            sum+=texture2D(atlas,coord+vec2(i,j)*texel*min(radius,6.)).a;
          a=sum/13.;
        }
        gl_FragColor=vec4(tint.rgb,a*tint.a);
      }` });
  const mesh = new THREE.Mesh(geo, material);
  mesh.frustumCulled = false;
  return mesh;
}

export function text(str, opts = {}) {
  const block = Object.assign(new THREE.Group(), layout(str, opts));
  block.position.set(opts.x ?? 0, opts.y ?? 0, 0);
  for (const page of atlasPages(block.glyphs)) block.add(glyphMesh(page));
  const out = {};
  function paint(fn) {
    for (const ch of block.glyphs) {
      out.dx = out.dy = out.rot = out.blur = 0;
      out.scale = out.alpha = 1;
      out.r = ch.color.r; out.g = ch.color.g; out.b = ch.color.b;
      fn(ch, out);
      const c = Math.cos(out.rot) * out.scale, s = Math.sin(out.rot) * out.scale;
      const cx = ch.x - ch.left - PAD + ch.w / 2 + out.dx;
      const cy = ch.y - ch.ascent - PAD + ch.h / 2 + out.dy;
      for (let i = 0; i < 4; i++) {
        const x = (i % 2 - .5) * ch.w, y = ((i >> 1) - .5) * ch.h, k = ch.vertex + i;
        ch.position.setXYZ(k, cx + c*x - s*y, cy + s*x + c*y, 0);
        ch.rgba.setXYZW(k, out.r, out.g, out.b, out.alpha);
        ch.blur.setX(k, out.blur);
      }
    }
    for (const mesh of block.children) {
      const a = mesh.geometry.attributes;
      a.position.needsUpdate = a.rgba.needsUpdate = a.soft.needsUpdate = true;
    }
    return block;
  }
  let v, q, style, seed, by, stagger, styled = false;
  block.animate = fn => { styled = false; return paint(fn); };
  const last = block.glyphs.at(-1);
  function reveal(ch, o) {
    const offset = (ch[by] / Math.max(1, last[by])) * stagger;
    const span = Math.max(.00001, 1 - stagger);
    const p = (v === 1 ? 1 : clamp((v - offset) / span)) * (q === 1 ? 0 : 1 - clamp((q - offset) / span));
    const d = 1 - p;
    o.alpha = p;
    switch (style) {
      case 'rise': o.dy = d * ch.size * .6; o.scale = 1 - d * .22; break;
      case 'blur': o.blur = 6 * d; break;
      case 'type': o.alpha = Number(p > 0 && p >= .5); break;
      case 'scatter':
        o.dx = (hash2(ch.index, seed) - .5) * ch.size * 4 * d;
        o.dy = (hash2(ch.index, seed + 1) - .5) * ch.size * 4 * d;
        o.rot = (hash2(ch.index, seed + 2) - .5) * 2 * d; break;
      case 'track': o.dx = (ch.x + block.width * .15) * d * .4; break;
      case 'drop': o.dy = (outBack(p) - 1) * ch.size; break;
    }
  }
  block.show = (value, options = {}) => {
    const incoming = clamp(value), outgoing = clamp(options.q ?? 0), effect = options.style ?? 'rise';
    const group = options.by === 'word' || options.by === 'line' ? options.by : 'index';
    const shift = clamp(options.stagger ?? (effect === 'type' ? .95 : .25)), salt = options.seed ?? 0;
    if (styled && incoming === v && outgoing === q && effect === style && group === by && shift === stagger && salt === seed) return block;
    v = incoming; q = outgoing; style = effect; by = group; stagger = shift; seed = salt;
    styled = true;
    return paint(reveal);
  };
  return block.show(1);
}
