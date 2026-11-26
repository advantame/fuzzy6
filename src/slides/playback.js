// The clock has no scheduler. Both the presenter and the camera supply its steps.
import { clamp, inOutCubic, seg } from '../kit/ease.js';

export function sceneState(beats) {
  const starts = new Float64Array(beats.length);
  const s = {
    n: beats.length, p: new Float64Array(beats.length),
    at: i => s.p[i] * beats[i].dur,
    k: (i, a, b, ease = inOutCubic) => (ease === 'io3' ? inOutCubic : ease)(seg(s.at(i), a, b)),
    since: i => i > s.beat ? 0 : s.t - starts[i],
    reset(beat = 0, complete = false) {
      s.beat = beat;
      s.t = s.dt = s.exit = 0;
      s.enter = s.dir = 1;
      starts.fill(0);
      s.p.fill(0);
      s.p.fill(1, 0, beat + Number(complete));
    },
    select(i) {
      s.dir = i < s.beat ? -1 : 1;
      s.beat = i;
      starts[i] = s.t;
    },
    step(dt) {
      s.dt = dt;
      s.t += dt;
      for (let i = 0; i < s.n; i++) {
        const seconds = i < s.beat ? 3 * dt : i > s.beat ? -2.4 * dt
          : clamp(s.since(i) - (beats[i].delay ?? 0), 0, dt);
        s.p[i] = clamp(s.p[i] + seconds / beats[i].dur);
      }
    },
  };
  s.reset();
  return s;
}

export function hashFor(id, beat) {
  return '#' + id + (beat ? '-' + (beat + 1) : '');
}

export function readHash(hash, scenes) {
  const match = /^#([a-z][a-z0-9]*)(?:-([1-9]\d*))?$/.exec(hash);
  if (!match) return null;
  const index = scenes.findIndex(scene => scene.id === match[1]);
  if (index < 0) return null;
  return { index, beat: Math.min(Number(match[2] ?? 1), scenes[index].beats.length) - 1 };
}

export const settledTime = beat => (beat.delay ?? 0) + beat.dur + Math.min(1.5, beat.hold ?? 3);

export function playback(scenes, transitions, events = {}) {
  const states = scenes.map(scene => sceneState(scene.beats));
  let index = 0, tr = null, auto = false, entered = false;
  const last = i => states[i].n - 1;
  const atEnd = () => index === scenes.length - 1 && states[index].beat === last(index);
  function setAuto(on) {
    const next = Boolean(on) && !atEnd();
    if (next === auto) return;
    auto = next;
    events.auto?.(auto);
  }
  function moved() {
    if (atEnd()) setAuto(false);
    events.move?.(index, states[index].beat);
  }
  function finish() {
    const { from, to } = tr;
    tr = null;
    states[from].exit = states[to].exit = 0;
    states[from].enter = states[to].enter = 1;
    events.exit?.(from);
  }
  function link() {
    if (!tr.linked) return;
    states[tr.a].exit = states[tr.b].enter = tr.p;
  }
  function change(to, beat, name, reverse = false, frozen = false) {
    const from = index;
    if (tr) finish();
    index = to;
    states[to].reset(beat, reverse);
    states[from].dir = states[to].dir = reverse ? -1 : 1;
    const { dur, linked = true } = transitions[name];
    tr = { from, to, name, reverse, a: reverse ? to : from, b: reverse ? from : to,
      dur: dur * (reverse ? 0.55 : 1), linked, time: 0, p: reverse ? 1 : 0, speed: 1, next: false };
    link();
    entered = true;
    events.enter?.(to);
    events.transition?.(tr);
    moved();
    if (tr && !tr.dur && !frozen) finish();
  }
  function advance() {
    if (tr) { tr.speed = 3.5; tr.next = true; return; }
    const s = states[index];
    if (s.beat < last(index)) { s.select(s.beat + 1); moved(); }
    else if (index + 1 < scenes.length) change(index + 1, 0, scenes[index + 1].enterWith ?? 'fade');
  }
  function back() {
    events.back?.();
    if (tr) { tr.speed = 3.5; return; }
    const s = states[index];
    if (s.beat > 0) { s.select(s.beat - 1); moved(); }
    else if (index > 0) change(index - 1, last(index - 1), scenes[index].enterWith ?? 'fade', true);
  }
  function jump(id, beat = 0) {
    const to = typeof id === 'string' ? scenes.findIndex(scene => scene.id === id) : id;
    if (!Number.isInteger(to) || !scenes[to] || !Number.isInteger(beat)) return;
    beat = clamp(beat, 0, last(to));
    if (to !== index) change(to, beat, 'fade');
    else place(to, beat);
  }
  function place(to, beat = 0) {
    if (tr) finish();
    if (entered) events.exit?.(index);
    entered = true;
    index = to;
    states[to].reset(beat);
    events.enter?.(to);
    moved();
  }
  // The camera may hold either endpoint, including the endpoint of a cut.
  function sampleTransition(to, p) {
    change(to, 0, scenes[to].enterWith ?? 'fade', false, true);
    tr.p = p;
    tr.time = p * tr.dur;
    simulate(states[tr.from], tr.time);
    simulate(states[to], tr.time);
    link();
  }
  function step(dt) {
    const s = states[index];
    s.step(dt);
    if (tr) {
      states[tr.from].step(dt);
      tr.time = Math.min(tr.dur, tr.time + dt * tr.speed);
      const fraction = tr.time / tr.dur;
      tr.p = tr.reverse ? 1 - fraction : fraction;
      link();
      if (tr.time >= tr.dur) {
        const next = tr.next;
        finish();
        if (next) advance();
      }
    } else if (auto) {
      const beat = scenes[index].beats[s.beat];
      if (s.since(s.beat) >= (beat.delay ?? 0) + beat.dur + (beat.hold ?? 3)) advance();
    }
  }
  return { states, get index() { return index; }, get transition() { return tr; },
    get auto() { return auto; }, advance, back, jump, place, sampleTransition, setAuto, step };
}

// Reconstruct history in fixed increments, including a fractional final frame.
export function simulate(s, seconds) {
  if (!Number.isFinite(seconds) || seconds < 0) throw new RangeError('Invalid simulation duration');
  const frames = Math.floor(seconds * 60);
  // With no input between steps the rates are constant, including across delay.
  // Collapse long spans, preserving the clock and the duration of the last frame.
  if (frames > 36000) {
    const remainder = seconds % (1 / 60);
    const finalStep = remainder > 1e-10 ? remainder : 1 / 60;
    s.step(seconds - finalStep);
    s.step(finalStep);
    return;
  }
  for (let i = 0; i < frames; i++) s.step(1 / 60);
  const tail = seconds - frames / 60;
  if (tail > 1e-10) s.step(tail);
}
