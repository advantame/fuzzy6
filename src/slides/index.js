import * as THREE from 'three';
import { clamp } from '../kit/ease.js';
import { playback, readHash, hashFor, sceneState, settledTime, simulate } from './playback.js';
import { graphics } from './graphics.js';
import { assetURL } from './assets.js';
import { layer2d } from './layer.js';
import { text, textDensity } from './text.js';
import { builtins } from './transitions.js';
import { resolutionControl } from './quality.js';
import { presenter } from './presenter.js';
import './slides.css';

export { createAudio } from './audio.js';

async function loadFonts(fonts, asset) {
  await Promise.all(fonts.map(async ({ family, src, weight = 400, chars }) => {
    try {
      if (src) {
        const face = new FontFace(family, `url(${JSON.stringify(asset(src))})`, { weight: String(weight) });
        document.fonts.add(await face.load());
      } else {
        const loaded = await document.fonts.load(`${weight} 32px ${JSON.stringify(family)}`, chars);
        if (!loaded.length) throw new Error('書体の定義がありません');
      }
    } catch (error) { console.warn('書体を読み込めませんでした', family, error); }
  }));
}

function validate(scenes, transitions) {
  const ids = new Set();
  if (!Array.isArray(scenes) || !scenes.length) throw new Error('場面がありません');
  for (const scene of scenes) {
    if (typeof scene.id !== 'string' || !/^[a-z][a-z0-9]*$/.test(scene.id) || ids.has(scene.id)) throw new Error('場面の id が不正です: ' + scene.id);
    ids.add(scene.id);
    if (!scene.beats?.length || scene.beats.some(b => !(Number.isFinite(b.dur) && b.dur > 0)
        || !Number.isFinite(b.delay ?? 0) || (b.delay ?? 0) < 0
        || !Number.isFinite(b.hold ?? 3) || (b.hold ?? 3) < 0)) throw new Error('拍が不正です: ' + scene.id);
    const tr = transitions[scene.enterWith ?? 'fade'];
    if (!tr?.create || !Number.isFinite(tr.dur) || tr.dur < 0) throw new Error('渡りが不正です: ' + scene.id);
  }
}

export async function createTalk(host, talk) {
  const scenes = talk.scenes, transitions = { ...builtins, ...talk.transitions };
  validate(scenes, transitions);
  const query = new URLSearchParams(location.search);
  const headless = query.has('headless'), quick = headless || query.has('quick');
  const fixed = Number(query.get('px'));
  host.classList.add('talk');
  const canvas = document.createElement('canvas');
  host.append(canvas);
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, preserveDrawingBuffer: headless });
  if (!gl) {
    const message = document.createElement('p');
    message.className = 'talk-error';
    message.textContent = 'このトークの再生には WebGL 2 が要ります。パソコンの新しい Chrome、Edge、Safari、Firefox で開いてください。';
    host.append(message);
    return;
  }
  let loader, progress;
  if (!quick) {
    loader = document.createElement('div');
    loader.className = 'talk-loading';
    loader.textContent = '読み込んでいます';
    progress = document.createElement('progress');
    progress.max = scenes.length;
    progress.value = 0;
    loader.append(progress); host.append(loader);
  }
  const assets = { ...talk.assets, ...window.__talkAssets };
  const asset = name => assetURL(name, assets);
  await loadFonts(talk.fonts ?? [], asset);
  const renderer = new THREE.WebGLRenderer({ canvas, context: gl });
  const display = graphics(renderer), quality = resolutionControl();
  const mouse = { x: 0, y: 0, px: 960, py: 540, down: false };
  const listeners = new Set(), instances = [], thumbs = [];
  let ui, warming = true, black = 0, dark = false, muted = false, unlocked = false;
  let warmNext = 0, warmEnd = -1, targetX = 0, targetY = 0;
  const audio = headless ? {} : talk.audio?.() ?? {};
  const sound = {};
  for (const name of ['unlock', 'emit', 'mute', 'hit', 'param', 'update'])
    sound[name] = (...args) => { if (!warming) return audio[name]?.(...args); };
  const audioPlace = { scene: scenes[0].id, beat: 0 };
  function residency() {
    for (const [i, owner] of instances.entries())
      sleep(owner, Math.abs(i - model.index) >= 2 && model.transition?.from !== i);
  }
  const model = playback(scenes, transitions, {
    enter(i) {
      const owner = instances[i];
      sleep(owner, false);
      owner.state = model.states[i]; owner.gfx.time = owner.state.t;
      owner.scene.enter?.(owner.state);
    },
    exit(i) {
      const owner = instances[i];
      owner.scene.exit?.(model.states[i]);
      if (Math.abs(i - model.index) >= 2) sleep(owner, true);
    },
    move(i, beat) {
      audioPlace.scene = scenes[i].id; audioPlace.beat = beat;
      sound.emit('beat', { ...audioPlace });
      if (!headless && !warming) {
        const hash = hashFor(scenes[i].id, beat);
        if (location.hash !== hash) history.replaceState(history.state, '', hash);
        if (!quick && i !== previousIndex) queueWarm(i);
        residency();
      }
      previousIndex = i;
      ui?.moved();
      for (const listener of listeners) listener(api.info());
    },
    transition(tr) {
      const entry = crossing(tr.name);
      entry.gfx.time = 0; entry.effect.start?.();
      sound.emit('transition', { name: tr.name, from: scenes[tr.from].id, to: scenes[tr.to].id, dur: tr.dur, reverse: tr.reverse });
    },
    back() { sound.emit('back', {}); },
    auto(on) { ui?.notice(on ? '自動送りを開始しました' : '自動送りを止めました'); },
  });
  let previousIndex = -1;
  function queueWarm(i) {
    warmNext = i + 1; warmEnd = Math.min(scenes.length - 1, i + 2);
  }
  const api = {
    advance: model.advance, back: model.back, jump: model.jump,
    setAuto: model.setAuto,
    toggleBlack() { dark = !dark; },
    mute(on) { muted = Boolean(on); sound.mute(muted); ui?.notice(muted ? '消音しました' : '消音を解除しました'); },
    info() {
      const index = model.index, scene = scenes[index], beat = model.states[index].beat;
      return { scene: scene.id, index, beat, title: scene.title, notes: scene.beats[beat].notes ?? '' };
    },
    on(event, fn) { if (event === 'move') listeners.add(fn); return () => listeners.delete(fn); },
  };
  function geometry() {
    const w = Math.max(1, host.clientWidth), h = Math.max(1, host.clientHeight);
    const ratio = Math.min(fixed > 0 ? fixed : Math.min(devicePixelRatio, 2), Math.sqrt(4096000 / (w * h)));
    display.viewport(w, h, ratio * quality.scale);
    textDensity(display.view.scale);
    display.shared.resize();
    for (const owner of instances) resize(owner);
    for (const entry of crossings.values()) resize(entry);
  }
  const crossings = new Map();
  geometry();
  const out = display.shared.target({ depth: false });
  function context(owner) {
    return { THREE, gfx: owner.gfx, view: display.view, overlay: display.overlay, text,
      layer2d: opts => layer2d(owner, opts), asset, audio: sound, sfx: sound.hit, mouse, headless, talk: api };
  }
  function crossing(name) {
    let entry = crossings.get(name);
    if (!entry) {
      entry = { gfx: display.scope(), view: display.view, layers: [], state: model.states[model.index] };
      entry.effect = transitions[name].create(context(entry));
      crossings.set(name, entry);
    }
    return entry;
  }
  function resize(owner) {
    owner.gfx.resize(owner.asleep);
    if (!owner.asleep) {
      for (const refresh of owner.layers) refresh();
      owner.scene?.resize?.();
    }
  }
  function sleep(owner, asleep) {
    if (owner.asleep === asleep) return;
    owner.asleep = asleep;
    resize(owner);
  }
  function attach(s) {
    s.view = display.view; s.mouse = mouse; s.q = quality.scale;
    return s;
  }
  for (const [i, def] of scenes.entries()) {
    const gfx = display.scope(), state = attach(model.states[i]);
    const owner = { state, gfx, view: display.view, layers: [], asleep: true };
    gfx.resize(true);
    owner.target = gfx.target();
    owner.scene = def.create(context(owner));
    owner.scratch = attach(sceneState(def.beats));
    instances.push(owner);
    await owner.scene.init?.();
  }
  function paint(i, state) {
    const owner = instances[i];
    owner.state = state; owner.gfx.time = state.t; state.q = quality.scale;
    sleep(owner, false);
    owner.scene.update?.(state);
    // An overlay-only scene must also start with a clean image on every seek.
    renderer.setRenderTarget(owner.target);
    renderer.setClearColor(0, 1);
    renderer.clear();
    owner.scene.render(owner.target, state);
    return owner.target;
  }
  const blendArgs = { out };
  function blend(name, a, b, sa, sb, p, time) {
    const entry = crossing(name);
    entry.gfx.time = time;
    entry.state = sb;
    blendArgs.A = paint(a, sa); blendArgs.B = paint(b, sb);
    blendArgs.a = instances[a].scene; blendArgs.b = instances[b].scene;
    blendArgs.sa = sa; blendArgs.sb = sb; blendArgs.p = p; blendArgs.time = time;
    entry.effect.render(blendArgs);
    return out;
  }
  function draw() {
    const tr = model.transition, s = model.states;
    const picture = tr ? blend(tr.name, tr.a, tr.b, s[tr.a], s[tr.b], tr.p, tr.time)
      : paint(model.index, s[model.index]);
    display.present(picture, black);
  }
  function reconstruct(i, s, beat, t) {
    s.reset();
    for (let j = 0; j < beat; j++) {
      simulate(s, settledTime(scenes[i].beats[j]));
      s.select(j + 1);
    }
    simulate(s, t);
  }
  function warmScene(i, makeThumb) {
    const owner = instances[i], s = owner.scratch;
    sleep(owner, false);
    s.reset(); owner.state = s; owner.scene.enter?.(s);
    for (const [j, beat] of scenes[i].beats.entries()) {
      s.select(j);
      simulate(s, (beat.delay ?? 0) + beat.dur / 2); paint(i, s);
      simulate(s, beat.dur / 2); paint(i, s);
    }
    if (makeThumb && !thumbs[i]) {
      display.present(owner.target);
      const thumb = document.createElement('canvas');
      thumb.width = 480; thumb.height = Math.round(480 * canvas.height / canvas.width);
      thumb.getContext('2d').drawImage(canvas, 0, 0, thumb.width, thumb.height);
      thumbs[i] = thumb.toDataURL('image/jpeg', .8);
    }
    owner.scene.exit?.(s); owner.state = model.states[i];
  }
  function warmTransition(i) {
    const name = scenes[i].enterWith ?? 'fade', def = transitions[name];
    // The opening scene has no predecessor. Its own image primes its entry effect.
    const from = Math.max(0, i - 1), a = instances[from], b = instances[i];
    const sa = a.scratch, sb = i ? b.scratch : model.states[i];
    sa.reset(sa.n - 1, true); sb.reset();
    a.state = sa; b.state = sb;
    sleep(a, false); sleep(b, false);
    if (i) a.scene.enter?.(sa);
    b.scene.enter?.(sb);
    crossing(name).effect.start?.();
    for (const p of [0, .5, 1]) {
      if (p) { simulate(sa, def.dur / 2); simulate(sb, def.dur / 2); }
      if (def.linked !== false) sa.exit = sb.enter = p;
      blend(name, from, i, sa, sb, p, p * def.dur);
    }
    if (i) a.scene.exit?.(sa);
    b.scene.exit?.(sb);
    a.state = model.states[from]; b.state = model.states[i];
  }
  for (const [i, def] of scenes.entries()) {
    const file = 'thumb-' + def.id + '.jpg';
    thumbs[i] = assets[file] ?? assets['assets/' + file];
    if (!quick) {
      await new Promise(resolve => requestAnimationFrame(resolve));
      warmScene(i, true); warmTransition(i);
      if (i) sleep(instances[i-1], true);
      sleep(instances[i], true);
      progress.value = i + 1;
    }
  }
  const initial = readHash(location.hash, scenes);
  warming = false;
  model.place(initial?.index ?? 0, initial?.beat ?? 0);
  residency();
  draw(); loader?.remove();
  window.__talk = api;
  function locate(id, beat) {
    const i = scenes.findIndex(scene => scene.id === id);
    if (i < 0 || !Number.isInteger(beat) || !scenes[i].beats[beat]) throw new RangeError('場面または拍が範囲外です');
    return i;
  }
  if (headless) {
    api.test = {
      seek(id, beat = 0, t = 0) {
        const i = locate(id, beat);
        if (!Number.isFinite(t) || t < 0) throw new RangeError('秒が不正です');
        model.place(i, beat); residency();
        reconstruct(i, model.states[i], beat, t);
        draw();
      },
      trans(id, p) {
        const b = locate(id, 0), a = b - 1;
        if (a < 0 || !Number.isFinite(p) || p < 0 || p > 1) throw new RangeError('渡りが範囲外です');
        model.place(a); residency();
        const sa = model.states[a], last = sa.n - 1;
        reconstruct(a, sa, last, settledTime(scenes[a].beats[last]));
        model.sampleTransition(b, p);
        draw();
      },
      draw,
      perf(id, frames) {
        if (!Number.isSafeInteger(frames) || frames < 1 || frames > 36000) throw new RangeError('コマ数が範囲外です');
        api.test.seek(id);
        gl.finish();
        const start = performance.now();
        for (let j = 0; j < frames; j++) { model.step(1 / 60); draw(); }
        gl.finish();
        return (performance.now() - start) / frames;
      },
    };
  } else {
    function gesture() {
      ui?.activity();
      if (!unlocked) { unlocked = true; sound.unlock(); }
    }
    ui = presenter(host, scenes, api, { gesture, auto: () => api.setAuto(!model.auto), mute: () => api.mute(!muted),
      thumbnail(i) {
        if (!thumbs[i]) {
          warming = true;
          try {
            const active = i === model.index || i === model.transition?.from;
            const owner = instances[i];
            if (active) owner.scene.exit?.(owner.state);
            warmScene(i, true);
            if (active) owner.scene.enter?.(owner.state);
          } finally { warming = false; }
          residency(); draw();
        }
        return thumbs[i];
      },
    }, thumbs);
    let activePointer = null, downX = 0, downY = 0, consumed = false;
    function pointer(type, e) {
      const rect = canvas.getBoundingClientRect(), view = display.view;
      const u = (e.clientX - rect.left) / rect.width, v = (e.clientY - rect.top) / rect.height;
      targetX = 2*u-1; targetY = 1-2*v;
      mouse.px = view.x0 + u*(view.x1-view.x0); mouse.py = view.y0 + v*(view.y1-view.y0);
      ui.pointer();
      return instances[model.index].scene.pointer?.(type, mouse.px, mouse.py, model.states[model.index]);
    }
    canvas.onpointerdown = e => {
      if (activePointer !== null || (e.button !== 0 && e.button !== 2)) return;
      gesture(); canvas.setPointerCapture(e.pointerId);
      activePointer = e.pointerId; downX = e.clientX; downY = e.clientY;
      mouse.down = true; consumed = Boolean(pointer('down', e));
    };
    canvas.onpointermove = e => {
      if (activePointer !== null && e.pointerId !== activePointer) return;
      if (pointer('move', e) && mouse.down) consumed = true;
    };
    canvas.onpointerup = e => {
      if (activePointer !== e.pointerId) return;
      activePointer = null; mouse.down = false;
      if (pointer('up', e) || consumed) return;
      const dx = e.clientX - downX, dy = e.clientY - downY;
      if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) dx < 0 ? api.advance() : api.back();
      else if (Math.abs(dy) <= 50) e.button === 2 ? api.back() : api.advance();
    };
    canvas.onpointercancel = () => { activePointer = null; mouse.down = false; };
    canvas.oncontextmenu = e => e.preventDefault();
    window.addEventListener('hashchange', () => {
      const pos = readHash(location.hash, scenes);
      if (pos) api.jump(pos.index, pos.beat);
    });
    let last = null;
    document.addEventListener('visibilitychange', () => { last = null; quality.sample(0, true, false); });
    function frame(now) {
      const seconds = last === null ? 0 : (now - last) / 1000;
      last = now;
      if (!document.hidden) {
        const dt = Math.min(.05, seconds);
        if (!(fixed > 0) && quality.sample(seconds, false, Boolean(model.transition))) geometry();
        if (!model.transition && warmNext <= warmEnd) {
          warming = true;
          try { warmScene(warmNext++, false); } finally { warming = false; }
          residency();
        }
        mouse.x += (targetX - mouse.x) * (1 - Math.exp(-12*dt));
        mouse.y += (targetY - mouse.y) * (1 - Math.exp(-12*dt));
        black = clamp(black + (dark ? 5 : -5) * dt);
        const crossingBefore = model.transition;
        model.step(dt);
        if (crossingBefore !== model.transition) residency();
        draw(); audio.update?.(dt, audioPlace);
        const i = model.index, s = model.states[i], def = scenes[i];
        const hud = typeof def.hud === 'function' ? def.hud(s) : def.hud;
        ui.frame(dt, seconds, now, String(instances[i].scene.page?.(s) ?? def.beats[s.beat].page ?? ''), hud, black, s);
      }
      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  }
  new ResizeObserver(() => { geometry(); draw(); }).observe(host);
  window.ready = true;
  return api;
}
