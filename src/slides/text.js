import * as THREE from 'three';
import { TAU, clamp, inCubic, outBack, outCubic, outQuart, smooth } from '../kit/ease.js';
import { hash2 } from '../kit/random.js';

const noStart = /^[\]｝}］”’、。，．,.)）」』】〕〉》！？!?：:；;ー…ぁぃぅぇぉっゃゅょゎァィゥェォッャュョヮヵヶ々]/u;
const noEnd = /[[{［｛“‘(（「『【〔〈《]$/u;
const western = /^[!-~\p{Script=Latin}\p{Number}\p{Mark}’]+$/u;
const graphemes = new Intl.Segmenter('ja', { granularity: 'grapheme' });
const words = new Intl.Segmenter('ja', { granularity: 'word' });
const ATLAS = 2048, MAX_TEXTURE = 8192;
const measure = document.createElement('canvas').getContext('2d');
// A blurred glyph spreads past its ink; the quad keeps room for it.
const padFor = size => Math.ceil(size * .3) + 4;

// Atlases are rasterized at the screen's pixels per logical unit, so text stays sharp on
// large displays. Every live page re-rasterizes when that density changes.
let density = 1;
const pages = new Set();
export function textDensity(scale) {
  const next = clamp(Math.ceil(scale * 4) / 4, .5, 3);
  if (next === density) return;
  density = next;
  for (const page of pages) page.raster();
}

function layout(str, opts) {
  const runs = typeof str === 'string' ? [{ t: str }] : str;
  const glyphs = [], lines = [];
  const tracking = opts.tracking ?? 0, max = opts.maxWidth ?? Infinity;
  let offset = 0, word = -1;
  const wordStarts = new Set(Array.from(words.segment(runs.map(run => run.t).join('')), w => w.index));
  let units = [];
  function flush() {
    // Spaces that open a line the author wrote are kept (indentation); spaces that
    // open a line made by wrapping are dropped.
    let row = [], width = 0, wrapped = false;
    const commit = () => {
      const visibleWidth = row.length ? width - tracking : 0;
      lines.push({ glyphs: row, width: visibleWidth, size: row.reduce((n, g) => Math.max(n, g.size), row.length ? 0 : opts.size ?? 64) });
      row = []; width = 0;
    };
    for (const unit of units) {
      const advance = unit.reduce((sum, g) => sum + g.advance, 0);
      if (!unit[0].space && row.length && width + advance - tracking > max) {
        while (row.at(-1)?.space) width -= row.pop().advance;
        if (row.length) { commit(); wrapped = true; }
      }
      if (row.length || !wrapped || !unit[0].space) {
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
      const css = /\d+px\b/.test(font) ? font : `${run.weight ?? opts.weight ?? 400} ${size}px ${font}`;
      measure.font = css;
      const metrics = measure.measureText(t);
      const g = { t, size, font: css, color: new THREE.Color(run.color ?? opts.color ?? '#ffffff'),
        advance: metrics.width + tracking, space: /^\s+$/u.test(t), word, pad: padFor(size),
        left: Math.ceil(metrics.actualBoundingBoxLeft), right: Math.ceil(metrics.actualBoundingBoxRight),
        ascent: Math.ceil(metrics.actualBoundingBoxAscent), descent: Math.ceil(metrics.actualBoundingBoxDescent) };
      const unit = units.at(-1), prev = unit?.at(-1);
      const space = g.space || prev?.space;
      if (prev && !space && (noEnd.test(prev.t) || noStart.test(t) || (western.test(prev.t) && western.test(t)))) unit.push(g);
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
    const h = lineHeight(line);
    for (const g of line.glyphs) {
      g.x = x; g.y = y + (h - g.size) / 2 + g.size * .84;
      g.top = y; g.bottom = y + h; g.mid = x + (g.advance - tracking) / 2;
      g.line = lineIndex;
      if (!g.space) { g.index = glyphs.length; glyphs.push(g); }
      x += g.advance;
    }
    y += h;
  }
  return { glyphs, lines, width, height, center: (.5 - ax) * width,
    box: { x: (opts.x ?? 0) - ax * width, y: (opts.y ?? 0) - ay * height, w: width, h: height } };
}

// Pack the ink and its margin. Large blocks spill into another atlas.
function atlasPages(glyphs) {
  const list = [];
  let page, x = 0, y = 0, row = 0;
  for (const g of glyphs) {
    g.w = Math.max(1, g.left + g.right) + 2 * g.pad;
    g.h = Math.max(1, g.ascent + g.descent) + 2 * g.pad;
    if (Math.max(g.w, g.h) > ATLAS) throw new Error('Glyph exceeds atlas size');
    if (x + g.w > ATLAS) { x = 0; y += row; row = 0; }
    if (!page || y + g.h > ATLAS) {
      list.push(page = { glyphs: [], w: 0, h: 0 });
      x = y = row = 0;
    }
    g.u = x; g.v = y;
    page.glyphs.push(g);
    x += g.w; row = Math.max(row, g.h);
    page.w = Math.max(page.w, x); page.h = Math.max(page.h, y + row);
  }
  return list;
}

const vertexShader = `
  attribute vec4 rgba; attribute vec4 cell; attribute vec3 band; attribute float soft;
  varying vec4 tint; varying vec4 vCell; varying vec3 vBand; varying vec2 local; varying vec2 coord; varying float radius;
  void main(){
    coord=uv; tint=rgba; vCell=cell; vBand=band; radius=soft; local=position.xy;
    gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
  }`;
const fragmentShader = `
  uniform sampler2D atlas; uniform vec2 texel;
  varying vec4 tint; varying vec4 vCell; varying vec3 vBand; varying vec2 local; varying vec2 coord; varying float radius;
  float ink(vec2 p){
    return any(lessThan(p,vCell.xy))||any(greaterThan(p,vCell.zw))?0.:texture2D(atlas,p).a;
  }
  void main(){
    if(vBand.z>.5&&(local.y<vBand.x||local.y>vBand.y)) discard;
    float a;
    if(radius<.35) a=ink(coord);
    else {
      // A golden-angle disk, weighted toward the centre.
      a=0.; float w=0.;
      for(int i=0;i<24;i++){
        float f=(float(i)+.5)/24.;
        float r=sqrt(f)*radius, t=float(i)*2.39996;
        float g=exp(-2.*f);
        a+=g*ink(coord+vec2(cos(t),sin(t))*r*texel); w+=g;
      }
      a/=w;
    }
    a*=tint.a;
    if(a<.002) discard;
    gl_FragColor=vec4(tint.rgb,a);
  }`;

function glyphMesh(page) {
  const canvas = document.createElement('canvas');
  const g = canvas.getContext('2d');
  const geo = new THREE.BufferGeometry();
  const count = page.glyphs.length * 4;
  function attribute(name, components, dynamic = false) {
    const attr = new THREE.Float32BufferAttribute(count * components, components);
    if (dynamic) attr.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute(name, attr);
    return attr;
  }
  const position = attribute('position', 3, true), uv = attribute('uv', 2), cell = attribute('cell', 4);
  const rgba = attribute('rgba', 4, true), blur = attribute('soft', 1, true), band = attribute('band', 3, true);
  const indices = [];
  // Half a texel inside the cell, so a neighbour's ink never bleeds in.
  const inset = [.5 / page.w, .5 / page.h];
  for (const [i, ch] of page.glyphs.entries()) {
    const u0 = ch.u / page.w, u1 = (ch.u + ch.w) / page.w;
    const v0 = 1 - (ch.v + ch.h) / page.h, v1 = 1 - ch.v / page.h;
    for (let j = 0; j < 4; j++) {
      const k = i * 4 + j;
      uv.setXY(k, j % 2 ? u1 : u0, j >> 1 ? v0 : v1);
      cell.setXYZW(k, u0 + inset[0], v0 + inset[1], u1 - inset[0], v1 - inset[1]);
    }
    const k = i * 4;
    indices.push(k, k+1, k+2, k+1, k+3, k+2);
    Object.assign(ch, { position, rgba, blur, band, vertex: k });
  }
  geo.setIndex(indices);
  const texture = new THREE.CanvasTexture(canvas);
  page.raster = () => {
    const w = Math.min(MAX_TEXTURE, Math.ceil(page.w * density));
    const h = Math.min(MAX_TEXTURE, Math.ceil(page.h * density));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w; canvas.height = h;
      texture.dispose();
    }
    g.setTransform(w / page.w, 0, 0, h / page.h, 0, 0);
    g.clearRect(0, 0, page.w, page.h);
    g.fillStyle = 'white';
    for (const ch of page.glyphs) {
      g.font = ch.font;
      g.fillText(ch.t, ch.u + ch.pad + ch.left, ch.v + ch.pad + ch.ascent);
    }
    texture.needsUpdate = true;
  };
  page.raster();
  pages.add(page);
  const material = new THREE.ShaderMaterial({ side: THREE.DoubleSide, forceSinglePass: true,
    transparent: true, depthTest: false, depthWrite: false,
    uniforms: { atlas: { value: texture }, texel: { value: new THREE.Vector2(1 / page.w, 1 / page.h) } },
    vertexShader, fragmentShader });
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
      out.dx = out.dy = out.rot = out.blur = out.clip = 0;
      out.scale = out.alpha = 1;
      out.r = ch.color.r; out.g = ch.color.g; out.b = ch.color.b;
      fn(ch, out);
      const c = Math.cos(out.rot) * out.scale, s = Math.sin(out.rot) * out.scale;
      const cx = ch.x - ch.left - ch.pad + ch.w / 2 + out.dx;
      const cy = ch.y - ch.ascent - ch.pad + ch.h / 2 + out.dy;
      const clip = out.clip ? 1 : 0;
      for (let i = 0; i < 4; i++) {
        const x = (i % 2 - .5) * ch.w, y = ((i >> 1) - .5) * ch.h, k = ch.vertex + i;
        ch.position.setXYZ(k, cx + c*x - s*y, cy + s*x + c*y, 0);
        ch.rgba.setXYZW(k, out.r, out.g, out.b, out.alpha);
        ch.blur.setX(k, out.blur);
        ch.band.setXYZ(k, ch.top, ch.bottom, clip);
      }
    }
    for (const mesh of block.children) {
      const a = mesh.geometry.attributes;
      a.position.needsUpdate = a.rgba.needsUpdate = a.soft.needsUpdate = a.band.needsUpdate = true;
    }
    return block;
  }
  let v, q, style, seed, by, stagger, styled = false;
  block.animate = fn => { styled = false; return paint(fn); };
  const last = block.glyphs.at(-1);
  // Each style eases in quickly and settles, and leaves by gathering speed.
  function reveal(ch, o) {
    const offset = (ch[by] / Math.max(1, last[by])) * stagger;
    const span = Math.max(.00001, 1 - stagger);
    const a = v >= 1 ? 1 : clamp((v - offset) / span);
    const b = q <= 0 ? 0 : clamp((q - offset) / span);
    const come = 1 - outQuart(a), go = inCubic(b);
    const shown = smooth(a) * (1 - smooth(b));
    switch (style) {
      case 'rise': {
        const h = ch.bottom - ch.top;
        o.clip = 1; o.dy = come * h - go * h; o.alpha = Number(a > 0 && b < 1);
        break;
      }
      case 'blur':
        o.alpha = outCubic(a) * (1 - smooth(b));
        o.blur = (come + go) * ch.size * .22;
        o.dx = come * ch.size * .08; o.scale = 1 + come * .05;
        break;
      case 'type': o.alpha = Number(a > 0 && b < 1); break;
      case 'fade': o.alpha = shown; break;
      case 'scatter': {
        const angle = hash2(ch.index, seed) * TAU;
        const reach = ch.size * (come * (2 + 5 * hash2(ch.index, seed + 1)) + go * 5);
        o.dx = Math.cos(angle) * reach; o.dy = Math.sin(angle) * reach;
        o.rot = (come + go) * (hash2(ch.index, seed + 2) - .5) * 4;
        o.alpha = clamp(a * 2) * (1 - smooth(b));
        break;
      }
      case 'track':
        o.dx = (ch.mid - block.center) * (come * .45 + go * .5);
        o.blur = (come + go) * ch.size * .05; o.alpha = shown;
        break;
      case 'drop': {
        const land = outBack(a, 1.7);
        o.dy = -(1 - land) * ch.size * .9 + go * ch.size * .8;
        o.rot = (1 - land) * (hash2(ch.index, seed + 3) - .5) * .7;
        o.alpha = clamp(a * 2.5) * (1 - smooth(b));
        break;
      }
      default: o.alpha = shown;
    }
  }
  block.show = (value, options = {}) => {
    const incoming = clamp(value), outgoing = clamp(options.q ?? 0), effect = options.style ?? 'rise';
    const group = options.by === 'word' || options.by === 'line' ? options.by : 'index';
    const shift = clamp(options.stagger ?? (effect === 'type' ? .95 : .3)), salt = options.seed ?? 0;
    if (styled && incoming === v && outgoing === q && effect === style && group === by && shift === stagger && salt === seed) return block;
    v = incoming; q = outgoing; style = effect; by = group; stagger = shift; seed = salt;
    styled = true;
    return paint(reveal);
  };
  return block.show(1);
}
