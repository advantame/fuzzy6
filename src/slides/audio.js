import { bundledAsset } from './assets.js';

// Constructed by talk.audio. No context is opened until the first gesture.
export function createAudio({ sounds = {}, on = {} } = {}) {
  let context, master, muted = false;
  const buffers = new Map();
  function buffer(name) {
    if (!buffers.has(name)) {
      const url = sounds[name], files = window.__talkAssets ?? {};
      const load = fetch(bundledAsset(url, files) ?? url, { signal: AbortSignal.timeout(15000) })
        .then(response => {
          if (!response.ok) throw new Error(response.statusText);
          return response.arrayBuffer();
        })
        .then(data => context.decodeAudioData(data))
        .catch(error => { console.warn('音を読み込めませんでした', name, error); return null; });
      buffers.set(name, load);
    }
    return buffers.get(name);
  }
  async function hit(name, { volume = 1, rate = 1 } = {}) {
    if (!context || muted || !sounds[name]) return;
    const data = await buffer(name);
    if (!data || muted || context.state !== 'running') return;
    const source = context.createBufferSource(), gain = context.createGain();
    source.buffer = data; source.playbackRate.value = rate; gain.gain.value = volume;
    source.connect(gain).connect(master);
    source.onended = () => { source.disconnect(); gain.disconnect(); };
    source.start();
  }
  return {
    unlock() {
      if (!context) {
        context = new AudioContext();
        master = context.createGain();
        master.gain.value = muted ? 0 : 1;
        master.connect(context.destination);
      }
      return context.resume().catch(error => console.warn('音を開始できませんでした', error));
    },
    mute(on) { muted = on; if (master) master.gain.value = on ? 0 : 1; },
    hit, emit(event) { if (on[event]) void hit(on[event]); }, update() {}, param() {},
  };
}
