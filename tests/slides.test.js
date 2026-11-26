import { describe, expect, it } from 'vitest';
import { playback, sceneState, readHash, hashFor, simulate } from '../src/slides/playback.js';
import { resolutionControl } from '../src/slides/quality.js';

const beats = [{ dur: 2, delay: .3, hold: .6 }, { dur: 1 }, { dur: 1 }];
const scenes = ['a', 'b', 'c'].map(id => ({ id, beats, enterWith: 'push' }));
const effects = { fade: { dur: .7, linked: false }, push: { dur: 1 } };
const clock = () => playback(scenes, effects);

describe('the talk clock', () => {
  it('integrates the portion of a frame after the delay, catches up and rewinds', () => {
    const s = sceneState(beats);
    s.step(.2); expect(s.p[0]).toBe(0);
    s.step(.3); expect(s.at(0)).toBeCloseTo(.2);
    s.select(1); s.step(.2);
    expect(s.p[0]).toBeCloseTo(.4);
    expect(s.p[1]).toBeCloseTo(.2);
    expect(s.since(0)).toBeCloseTo(.7);
    expect(s.since(2)).toBe(0);
    expect(s.k(1, 0, .4)).toBeCloseTo(.5);
    s.select(0); s.step(.05);
    expect(s.p[1]).toBeCloseTo(.08);
    expect(s.dir).toBe(-1);
    simulate(s, 4); expect([...s.p]).toEqual([1, 0, 0]);
  });
  it('advances both scenes and performs one queued advance after a fast crossing', () => {
    const m = clock();
    m.jump(0, 2); m.advance(); m.step(.3);
    expect(m.transition.p).toBe(.3);
    expect(m.states[0].exit).toBe(.3); expect(m.states[1].enter).toBe(.3);
    expect(m.states[0].t).toBe(m.states[1].t);
    m.advance(); m.advance(); m.step(.19);
    expect(m.transition.p).toBeCloseTo(.965);
    m.step(.02);
    expect(m.transition).toBe(null); expect(m.states[1].beat).toBe(1);
    expect(m.states[0].exit).toBe(0); expect(m.states[1].enter).toBe(1);
  });
  it('reverses the original pair, duration and linkage, landing on the completed last beat', () => {
    const m = clock();
    m.jump('b'); m.step(1); m.back();
    expect(m.transition).toMatchObject({ a: 0, b: 1, name: 'push', dur: .55, p: 1, reverse: true });
    expect([...m.states[0].p]).toEqual([1, 1, 1]);
    m.step(.11); expect(m.states[0].exit).toBeCloseTo(.8);
    m.back(); m.step(.13);
    expect(m.transition).toBe(null); expect(m.states[0].beat).toBe(2);
  });
  it('jumps by id or index and resets the destination during an interrupted fade', () => {
    const m = clock();
    m.jump('c', 2); m.step(.1);
    expect(m.transition.name).toBe('fade');
    expect(m.states[2].enter).toBe(1);
    m.jump(2, 1);
    expect(m.transition).toBe(null); expect([...m.states[2].p]).toEqual([1, 0, 0]);
    expect(m.states[2].t).toBe(0);
  });
  it('cuts without leaving a zero-length transition in the clock', () => {
    const m = playback([scenes[0], { ...scenes[1], enterWith: 'cut' }], { ...effects, cut: { dur: 0, linked: false } });
    m.jump(0, 2); m.advance(); expect(m.index).toBe(1); expect(m.transition).toBe(null);
  });
  it('includes delay and hold in auto, uses the default hold and stops at the last beat', () => {
    const m = clock(); m.setAuto(true);
    m.step(2.89); expect(m.states[0].beat).toBe(0);
    m.step(.02); expect(m.states[0].beat).toBe(1);
    m.step(3.99); expect(m.states[0].beat).toBe(1);
    m.step(.02); expect(m.states[0].beat).toBe(2);
    m.jump('c', 1); m.step(1); m.step(3); expect(m.auto).toBe(false);
    expect(m.states[2].beat).toBe(2);
  });
  it('round-trips one-based URL positions and rejects unknown locations', () => {
    for (const [i, scene] of scenes.entries()) for (let beat = 0; beat < beats.length; beat++)
      expect(readHash(hashFor(scene.id, beat), scenes)).toEqual({ index: i, beat });
    expect(hashFor('a', 0)).toBe('#a'); expect(hashFor('a', 1)).toBe('#a-2');
    expect(readHash('#a-99', scenes)?.beat).toBe(2);
    for (const hash of ['', '#d', '#a-0', '#a-1x']) expect(readHash(hash, scenes)).toBe(null);
  });
});

it('changes resolution after sustained pressure and limits returns to a level', () => {
  const control = resolutionControl();
  function frames(n, dt, crossing = false) { for (let i=0; i<n; i++) control.sample(dt, false, crossing); }
  for (let i=0; i<3; i++) {
    frames(39, .03); expect(control.scale).toBe(1);
    control.sample(.25, false, false); frames(41, .03); expect(control.scale).toBe(.84);
    frames(600, .01, true); expect(control.scale).toBe(.84);
    frames(505, .01); expect(control.scale).toBe(1);
    control.sample(1, true, false);
  }
  frames(41, .03); frames(600, .01); expect(control.scale).toBe(.84);
});

it('unlocks short sounds on demand, caches decodes, maps events and applies mute', async () => {
  const { createAudio } = await import('../src/slides/audio.js');
  const { vi } = await import('vitest');
  const gains = [], started = [];
  const decode = vi.fn(async () => ({}));
  const fetch = vi.fn(async () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(8) }));
  class Context {
    state = 'running';
    resume() { return Promise.resolve(); }
    decodeAudioData = decode;
    createGain() {
      const node = { gain: { value: 1 }, connect() {}, disconnect() {} }; gains.push(node); return node;
    }
    createBufferSource() {
      return { playbackRate: {}, connect: gain => gain, start() { started.push(this); } };
    }
  }
  vi.stubGlobal('window', { __talkAssets: { 'assets/tick.wav': 'data:audio/wav,fixture' } });
  vi.stubGlobal('AudioContext', Context); vi.stubGlobal('fetch', fetch);
  try {
    const audio = createAudio({ sounds: { tick: 'assets/tick.wav' }, on: { beat: 'tick' } });
    await audio.hit('tick'); expect(fetch).not.toHaveBeenCalled();
    await audio.unlock(); audio.emit('beat');
    await audio.hit('tick', { volume: .5 });
    expect(fetch.mock.calls[0][0]).toBe('data:audio/wav,fixture');
    expect(decode).toHaveBeenCalledTimes(1); expect(started).toHaveLength(2);
    expect(gains.at(-1).gain.value).toBe(.5);
    audio.mute(true); expect(gains[0].gain.value).toBe(0);
    await audio.hit('tick'); expect(started).toHaveLength(2);
  } finally { vi.unstubAllGlobals(); }
});
