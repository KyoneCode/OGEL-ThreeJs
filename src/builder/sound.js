// Brick snap sounds (CC0, rioforce on freesound.org, pack 14369), served from public/audio/.
// Web Audio, loaded lazily: nothing is fetched or played until the first user gesture, so
// browser autoplay rules are respected. Each play picks a random clip (never the same one twice
// in a row) with a slight pitch wobble, so repeated selects don't sound mechanical.

const BASE = `${import.meta.env.BASE_URL}audio/`;
const SETS = {
  select: ['click-5.wav', 'click-8.wav', 'click-9.wav'],
  deselect: ['double-click-1.wav', 'double-click-2.wav', 'double-click-3.wav', 'double-click-4.wav'],
  place: ['double-click-1.wav', 'double-click-2.wav', 'double-click-3.wav', 'double-click-4.wav', 'click-5.wav'],
};
const VOLUME = 0.6;

// (Clips shared by two sets are fetched twice; they are a few KB each and the browser caches them.)
let ctx = null;
let gain = null;
const buffers = {};   // set name -> AudioBuffer[] (filled as clips decode)
const last = {};      // set name -> index played last

function unlock() {
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  if (!ctx) {
    ctx = new AC();
    gain = ctx.createGain();
    gain.gain.value = VOLUME;
    gain.connect(ctx.destination);
    for (const [name, files] of Object.entries(SETS)) {
      buffers[name] = [];
      for (const f of files) {
        fetch(BASE + f)
          .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(r.status))))
          .then((data) => ctx.decodeAudioData(data))
          .then((buf) => buffers[name].push(buf))
          .catch(() => {}); // a missing clip just means silence
      }
    }
  }
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});
}

// The first tap / click / key press unlocks audio (it must happen inside a user gesture).
for (const type of ['pointerdown', 'keydown', 'touchend']) {
  window.addEventListener(type, unlock, { capture: true, passive: true });
}

export const sound = {
  muted: false,

  /** Play a random clip from a set ('select', 'deselect' or 'place'). Silent until audio is unlocked. */
  play(name) {
    if (this.muted || !ctx || ctx.state !== 'running') return;
    const list = buffers[name];
    if (!list?.length) return;
    let i = Math.floor(Math.random() * list.length);
    if (list.length > 1 && i === last[name]) i = (i + 1) % list.length;
    last[name] = i;
    const src = ctx.createBufferSource();
    src.buffer = list[i];
    src.playbackRate.value = 0.94 + Math.random() * 0.12;
    src.connect(gain);
    src.start();
  },
};
