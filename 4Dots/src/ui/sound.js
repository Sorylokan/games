// 4dots sounds, synthesized with the Web Audio API (no audio files): short effects, and a cozy background loop whose instruments follow the theme.

// Kept low on purpose: players talk to each other during a game, so the sound stays in the background.
const MUSIC_LEVEL = 0.3;
const SFX_LEVEL = 0.4;
const midi = (n) => 440 * 2 ** ((n - 69) / 12);
const pick = (list) => list[Math.floor(Math.random() * list.length)];

let ctx = null;
let master, sfxBus, musicBus, reverbIn, noise;
let muted = false;
let musicOn = true;
let style = "acid";

// Created lazily: browsers only let audio start after a tap or a key press.
function audio() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    master = gainNode(muted ? 0 : 1, ctx.destination);
    sfxBus = gainNode(SFX_LEVEL, master);
    musicBus = gainNode(musicOn ? MUSIC_LEVEL : 0, master);
    const conv = ctx.createConvolver();
    conv.buffer = impulse(2.4);
    reverbIn = gainNode(1, conv);
    conv.connect(master);
    noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }
  if (ctx.state === "suspended" && !document.hidden) ctx.resume();
  return ctx;
}

function gainNode(value, to) {
  const g = ctx.createGain();
  g.gain.value = value;
  if (to) g.connect(to);
  return g;
}

function impulse(seconds) {
  const length = Math.floor(ctx.sampleRate * seconds);
  const buffer = ctx.createBuffer(2, length, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const data = buffer.getChannelData(ch);
    for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / length) ** 3 * 0.3;
  }
  return buffer;
}

function out(node, bus, wet) {
  node.connect(bus);
  if (wet > 0) node.connect(gainNode(wet, reverbIn));
}

function envelope(param, t, peak, attack, release) {
  param.setValueAtTime(0.0001, t);
  param.exponentialRampToValueAtTime(Math.max(peak, 0.0002), t + attack);
  param.exponentialRampToValueAtTime(0.0001, t + attack + release);
}

function tone({ t, freq, to = freq, type = "sine", peak, attack = 0.005, release = 0.2, bus = sfxBus, wet = 0.1 }) {
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (to !== freq) o.frequency.exponentialRampToValueAtTime(to, t + attack + release * 0.6);
  envelope(g.gain, t, peak, attack, release);
  o.connect(g);
  out(g, bus, wet);
  o.start(t);
  o.stop(t + attack + release + 0.05);
}

function hiss({ t, freq, to = freq, q = 1, peak, attack = 0.003, release = 0.05, bus = sfxBus, wet = 0.05 }) {
  const src = ctx.createBufferSource();
  const f = ctx.createBiquadFilter();
  const g = ctx.createGain();
  src.buffer = noise;
  f.type = "bandpass";
  f.Q.value = q;
  f.frequency.setValueAtTime(freq, t);
  if (to !== freq) f.frequency.exponentialRampToValueAtTime(to, t + attack + release);
  envelope(g.gain, t, peak, attack, release);
  src.connect(f).connect(g);
  out(g, bus, wet);
  src.start(t, Math.random() * 0.5);
  src.stop(t + attack + release + 0.05);
}

// ---- Instruments ----

// Electric piano: a sine whose brightness (FM) fades quickly, which gives the warm bell of the real thing.
function epiano(t, note, dur, vel, bus = musicBus, wet = 0.3) {
  const f = midi(note);
  const car = ctx.createOscillator();
  const mod = ctx.createOscillator();
  const depth = ctx.createGain();
  const g = ctx.createGain();
  car.frequency.value = f;
  mod.frequency.value = f;
  depth.gain.setValueAtTime(f * 1.6, t);
  depth.gain.exponentialRampToValueAtTime(f * 0.15, t + 0.5);
  mod.connect(depth).connect(car.frequency);
  envelope(g.gain, t, vel, 0.008, dur);
  car.connect(g);
  out(g, bus, wet);
  car.start(t); mod.start(t);
  car.stop(t + dur + 0.1); mod.stop(t + dur + 0.1);
}

function pad(t, notes, dur, vel, bright = 750) {
  const f = ctx.createBiquadFilter();
  const g = ctx.createGain();
  f.type = "lowpass";
  f.frequency.value = bright;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(vel, t + dur * 0.35);
  g.gain.linearRampToValueAtTime(0.0001, t + dur);
  f.connect(g);
  out(g, musicBus, 0.4);
  for (const n of notes) {
    for (const cents of [-7, 7]) {
      const o = ctx.createOscillator();
      o.type = "sawtooth";
      o.frequency.value = midi(n);
      o.detune.value = cents;
      o.connect(f);
      o.start(t);
      o.stop(t + dur + 0.05);
    }
  }
}

function bass(t, note, dur, vel) {
  tone({ t, freq: midi(note), peak: vel, attack: 0.01, release: dur, bus: musicBus, wet: 0.05 });
  tone({ t, freq: midi(note + 12), type: "triangle", peak: vel * 0.15, attack: 0.01, release: dur * 0.5, bus: musicBus, wet: 0 });
}

function pluck(t, note, vel) {
  tone({ t, freq: midi(note), type: "triangle", peak: vel, attack: 0.002, release: 0.45, bus: musicBus, wet: 0.35 });
  tone({ t, freq: midi(note + 12), peak: vel * 0.35, attack: 0.002, release: 0.12, bus: musicBus, wet: 0.2 });
}

// Inharmonic partials, like a small bell far away.
function bell(t, note, vel, bus = musicBus) {
  [[1, 1.6], [2.76, 0.8], [5.4, 0.35]].forEach(([ratio, len], k) =>
    tone({ t, freq: midi(note) * ratio, peak: vel / (k + 1), attack: 0.003, release: len, bus, wet: 0.5 }));
}

// Vibraphone: a sine with its bright fourth partial, and the motor's slow tremolo.
function vibes(t, note, dur, vel) {
  const trem = ctx.createGain();
  const lfo = ctx.createOscillator();
  const lfoDepth = ctx.createGain();
  lfo.frequency.value = 5.5;
  lfoDepth.gain.value = 0.35;
  trem.gain.value = 0.65;
  lfo.connect(lfoDepth).connect(trem.gain);
  out(trem, musicBus, 0.35);
  for (const [ratio, level, len] of [[1, 1, dur], [4, 0.12, dur * 0.3]]) {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.frequency.value = midi(note) * ratio;
    envelope(g.gain, t, vel * level, 0.004, len);
    o.connect(g).connect(trem);
    o.start(t);
    o.stop(t + dur + 0.1);
  }
  lfo.start(t);
  lfo.stop(t + dur + 0.1);
}

// ---- Music ----

const rand = (a, b) => a + Math.random() * (b - a);
const chance = (p) => Math.random() < p;
const vary = (vel) => vel * rand(0.85, 1.12);
// A human player is never exactly on the grid; a few milliseconds late is enough to stop it sounding like a machine.
const loose = (t, amount = 0.012) => t + Math.random() * amount;

// The loop is 16 bars long: a sparse start, two melody phrases, and a last bar that breathes before it starts again.
function form(bar) {
  const sec = bar % 16;
  return {
    intro: sec < 2,
    bass: sec >= 1 && sec !== 15,
    drums: sec >= 2 && sec !== 15,
    melody: (sec >= 4 && sec < 8) || (sec >= 10 && sec < 14),
    cadence: sec === 7 || sec === 13,
    pause: sec === 15,
  };
}

// Small steps on a scale sound like a tune someone hums, where random chord notes sound like a wind chime.
function walk(s) {
  s.step = Math.max(0, Math.min(s.scale.length - 1, (s.step ?? 3) + Math.round(rand(-2, 2))));
  return s.scale[s.step];
}

function phrase(s, t, beat, slots, density, play, swing = 0) {
  for (let e = 0; e < slots; e++) if (chance(density)) play(loose(t + (e + (e % 2 ? swing : 0)) * beat / 2), walk(s));
}

// Each chord lasts two bars, so the second bar can answer the first instead of repeating it.
const STYLES = {
  // Cozy: a soft electric piano over a warm pad, jazzy chords.
  acid: {
    bpm: 72, beats: 4,
    scale: [64, 67, 69, 72, 74, 76, 79, 81],
    chords: [
      { root: 41, notes: [53, 57, 60, 64] },
      { root: 40, notes: [52, 55, 59, 62] },
      { root: 38, notes: [50, 53, 57, 60] },
      { root: 34, notes: [46, 50, 53, 57] },
    ],
    bar(t, { root, notes }, k, beat, f) {
      if (k === 0) pad(t, notes, 8 * beat, vary(0.018));
      const stab = t + (k ? 1.5 * beat : 0);
      notes.forEach((n, i) => epiano(loose(stab) + i * 0.025, n, 2.6 * beat, vary(k ? 0.035 : 0.05)));
      if (!f.intro && !f.pause && chance(0.45)) notes.forEach((n, i) => epiano(loose(t + 2.5 * beat) + i * 0.02, n, 1.2 * beat, vary(0.022)));
      if (f.bass) {
        bass(t, root, 1.6 * beat, vary(0.16));
        bass(loose(t + 2 * beat), chance(0.3) ? root + 12 : root + 7, 1.4 * beat, vary(0.12));
      }
      if (f.melody) phrase(this, t, beat, 8, f.cadence ? 0.2 : 0.4, (at, n) => epiano(at, n, beat, vary(0.04)), 0.12);
      else if (f.drums) for (let e = 0; e < 8; e++) if (chance(0.12)) epiano(loose(t + e * beat / 2), pick(notes) + 12, beat, vary(0.025));
    },
  },
  // Alpine: an "oom-pa-pa" waltz, a plucked zither, an accordion-like drone, a bell far away now and then.
  poster: {
    bpm: 80, beats: 3,
    scale: [67, 69, 71, 74, 76, 79, 81, 83],
    chords: [
      { root: 43, notes: [55, 59, 62] },
      { root: 36, notes: [55, 60, 64] },
      { root: 38, notes: [54, 57, 60, 62] },
      { root: 43, notes: [55, 59, 62] },
    ],
    bar(t, { root, notes }, k, beat, f) {
      pad(t, notes, 3 * beat, vary(0.012), 1300);
      if (f.pause) { bell(t + beat, pick(notes) + 24, 0.014); return; }
      if (f.bass) bass(loose(t, 0.008), k ? root + 7 : root, 0.8 * beat, vary(0.16));
      for (const b of [1, 2]) notes.slice(-2).forEach((n) => pluck(loose(t + b * beat, 0.008), n, vary(0.022)));
      if (f.melody) phrase(this, t, beat, 6, f.cadence ? 0.17 : k ? 0.2 : 0.33, (at, n) => pluck(at, n, vary(0.04)));
      else if (f.drums && chance(0.2)) bell(t + 2 * beat, pick(notes) + 24, vary(0.012));
    },
  },
  // Sixties lounge: bossa bass, vibraphone comping, a soft shaker.
  riso: {
    bpm: 68, beats: 4,
    scale: [62, 65, 67, 69, 72, 74, 77, 79],
    comps: [[[0, 1.5, 3], [0.5, 2, 3.5]], [[0, 2.5], [1, 2.5, 3.5]]],
    chords: [
      { root: 38, notes: [53, 57, 60, 64] },
      { root: 43, notes: [53, 57, 59, 64] },
      { root: 36, notes: [52, 55, 59, 62] },
      { root: 45, notes: [49, 52, 55, 58] },
    ],
    bar(t, { root, notes }, k, beat, f) {
      if (f.pause) { notes.forEach((n) => vibes(loose(t), n, 3 * beat, vary(0.022))); return; }
      if (f.bass) for (const [at, n] of [[0, root], [1.5, root + 7], [2, root], [3.5, chance(0.25) ? root + 12 : root + 7]]) bass(loose(t + at * beat), n, 0.7 * beat, vary(0.15));
      for (const at of this.comps[chance(0.7) ? 0 : 1][k]) notes.forEach((n) => vibes(loose(t + at * beat), n, 0.8 * beat, vary(0.022)));
      if (f.drums) for (let e = 0; e < 8; e++) if (!chance(0.15)) hiss({ t: loose(t + e * beat / 2, 0.008), freq: 7000, q: 1.2, peak: vary(e % 2 ? 0.02 : 0.012), release: 0.05, bus: musicBus, wet: 0 });
      if (f.melody) phrase(this, t, beat, 8, f.cadence ? 0.2 : k ? 0.25 : 0.35, (at, n) => vibes(at, n, beat, vary(0.03)), 0.08);
      else if (f.drums) for (let e = 0; e < 8; e++) if (chance(0.1)) vibes(loose(t + e * beat / 2), pick(notes) + 12, beat, vary(0.025));
    },
  },
};

let timer = 0;
let nextBar = 0;
let barCount = 0;
let playingStyle = null;

// Bars are scheduled a little ahead of time, so the rhythm stays steady even if the page is busy.
function tick() {
  if (!ctx || ctx.state !== "running" || muted || !musicOn) { nextBar = 0; return; }
  if (playingStyle !== style || !nextBar) {
    playingStyle = style;
    barCount = 0;
    nextBar = Math.max(nextBar, ctx.currentTime + 0.1);
  }
  const s = STYLES[playingStyle];
  const beat = 60 / s.bpm;
  while (nextBar < ctx.currentTime + 0.8) {
    s.bar(nextBar, s.chords[Math.floor(barCount / 2) % s.chords.length], barCount % 2, beat, form(barCount));
    nextBar += s.beats * beat;
    barCount++;
  }
}

function startMusic() {
  if (!timer) timer = setInterval(tick, 200);
  tick();
}

// ---- Settings ----

export function initSound({ muted: m, music, theme }) {
  muted = m;
  musicOn = music;
  style = STYLES[theme] ? theme : "acid";
  const unlock = () => { if (audio()) startMusic(); };
  window.addEventListener("pointerdown", unlock, { passive: true });
  window.addEventListener("keydown", unlock);
  // A hidden tab stops making sound, and doesn't drift out of time while the browser slows it down.
  document.addEventListener("visibilitychange", () => {
    if (!ctx) return;
    if (document.hidden) ctx.suspend();
    else ctx.resume().then(startMusic);
  });
}

export function setMuted(m) {
  muted = m;
  if (ctx) master.gain.setTargetAtTime(m ? 0 : 1, ctx.currentTime, 0.05);
}

export function setMusic(on) {
  musicOn = on;
  if (ctx) musicBus.gain.setTargetAtTime(on ? MUSIC_LEVEL : 0, ctx.currentTime, 0.3);
}

export function setStyle(theme) {
  if (STYLES[theme]) style = theme;
}

// ---- Effects ----

const now = () => (muted || !audio() ? null : ctx.currentTime + 0.01);

// Player 2's token sounds a little lower, so a move can be told apart without looking.
export function drop(player) {
  const t = now();
  if (t === null) return;
  const f = player === 1 ? 330 : 262;
  tone({ t, freq: f, to: f * 0.55, peak: 0.22, attack: 0.003, release: 0.14 });
  hiss({ t, freq: 1800, peak: 0.07, release: 0.025 });
}

export function toss() {
  const t = now();
  if (t === null) return;
  hiss({ t, freq: 600, to: 3200, q: 0.8, peak: 0.1, attack: 0.05, release: 0.35, wet: 0.2 });
  tone({ t, freq: 500, to: 950, peak: 0.025, attack: 0.05, release: 0.3 });
}

export function coinLand() {
  const t = now();
  if (t !== null) bell(t, 91, 0.09, sfxBus);
}

// The melt: a liquid glide up, then a bright arpeggio.
export function win() {
  const t = now();
  if (t === null) return;
  tone({ t, freq: 220, to: 660, peak: 0.1, attack: 0.05, release: 0.5, wet: 0.3 });
  [72, 76, 79, 84].forEach((n, i) => epiano(t + 0.45 + i * 0.09, n, 0.9, 0.11, sfxBus, 0.35));
}

export function lose() {
  const t = now();
  if (t === null) return;
  [67, 63, 60].forEach((n, i) => epiano(t + i * 0.18, n, 0.7, 0.09, sfxBus, 0.3));
}

export function draw() {
  const t = now();
  if (t === null) return;
  [60, 65, 67].forEach((n) => epiano(t, n, 1.1, 0.07, sfxBus, 0.35));
}

export function click() {
  const t = now();
  if (t !== null) tone({ t, freq: 540, peak: 0.06, release: 0.05, wet: 0 });
}

export function full() {
  const t = now();
  if (t !== null) tone({ t, freq: 110, to: 80, type: "triangle", peak: 0.08, release: 0.16, wet: 0 });
}

export function join() {
  const t = now();
  if (t === null) return;
  epiano(t, 72, 0.5, 0.08, sfxBus);
  epiano(t + 0.12, 79, 0.6, 0.08, sfxBus);
}

export function leave() {
  const t = now();
  if (t === null) return;
  epiano(t, 79, 0.5, 0.08, sfxBus);
  epiano(t + 0.12, 72, 0.6, 0.08, sfxBus);
}
