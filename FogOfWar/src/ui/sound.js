// Fog of War sounds, synthesized with the Web Audio API (no audio files): sonar-like effects shared by every theme, and a background loop whose style follows the theme.

// Kept low on purpose: players talk to each other during a game, so the sound stays in the background.
const MUSIC_LEVEL = 0.25;
const SFX_LEVEL = 0.4;
const midi = (n) => 440 * 2 ** ((n - 69) / 12);

let ctx = null;
let master, sfx, music, noise;
let muted = false;
let musicOn = true;
let style = "terminal";

// Created lazily: browsers only let audio start after a tap or a key press.
function audio() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    master = gainNode(muted ? 0 : 1, ctx.destination);
    sfx = bus(SFX_LEVEL);
    music = bus(musicOn ? MUSIC_LEVEL : 0);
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

// Each bus owns its reverb and its echo, so turning the music off also silences the music's tails.
function bus(level) {
  const g = gainNode(level, master);
  const conv = ctx.createConvolver();
  conv.buffer = impulse(2.2);
  conv.connect(g);
  const delay = ctx.createDelay(1);
  delay.delayTime.value = echoTime(); // a dotted eighth, the classic synthwave echo
  const dark = ctx.createBiquadFilter();
  dark.type = "lowpass";
  dark.frequency.value = 2400; // each repeat a little duller, like tape
  delay.connect(dark).connect(g);
  delay.connect(gainNode(0.32, delay));
  return { g, rev: gainNode(1, conv), echo: gainNode(1, delay), delay };
}

const echoTime = () => (60 / STYLES[style].bpm) * 0.75;

function out(node, b, wet = 0, echo = 0) {
  node.connect(b.g);
  if (wet > 0) node.connect(gainNode(wet, b.rev));
  if (echo > 0) node.connect(gainNode(echo, b.echo));
}

function envelope(param, t, peak, attack, release) {
  param.setValueAtTime(0.0001, t);
  param.exponentialRampToValueAtTime(Math.max(peak, 0.0002), t + attack);
  param.exponentialRampToValueAtTime(0.0001, t + attack + release);
}

function tone({ t, freq, to = freq, type = "sine", peak, attack = 0.005, release = 0.2, cut = 0, b = sfx, wet = 0.1, echo = 0 }) {
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (to !== freq) o.frequency.exponentialRampToValueAtTime(to, t + attack + release * 0.6);
  envelope(g.gain, t, peak, attack, release);
  if (cut) {
    const f = ctx.createBiquadFilter();
    f.type = "lowpass";
    f.frequency.value = cut;
    o.connect(f).connect(g);
  } else o.connect(g);
  out(g, b, wet, echo);
  o.start(t);
  o.stop(t + attack + release + 0.05);
}

function hiss({ t, freq, to = freq, q = 1, peak, attack = 0.003, release = 0.05, b = sfx, wet = 0.05 }) {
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
  out(g, b, wet);
  src.start(t, Math.random() * 0.5);
  src.stop(t + attack + release + 0.05);
}

// ---- Instruments ----

// Saw bass whose filter closes on each note: the plucky "pumping" synthwave bass.
function sawBass(t, note, dur, vel) {
  const o = ctx.createOscillator();
  const f = ctx.createBiquadFilter();
  const g = ctx.createGain();
  o.type = "sawtooth";
  o.frequency.value = midi(note);
  f.type = "lowpass";
  f.Q.value = 4;
  f.frequency.setValueAtTime(1500, t);
  f.frequency.exponentialRampToValueAtTime(260, t + dur);
  envelope(g.gain, t, vel, 0.005, dur);
  o.connect(f).connect(g);
  out(g, music, 0.05);
  o.start(t);
  o.stop(t + dur + 0.05);
}

function pad(t, notes, dur, vel) {
  const f = ctx.createBiquadFilter();
  const g = ctx.createGain();
  f.type = "lowpass";
  f.frequency.value = 900;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(vel, t + dur * 0.3);
  g.gain.linearRampToValueAtTime(0.0001, t + dur);
  f.connect(g);
  out(g, music, 0.45);
  for (const n of notes) {
    for (const cents of [-9, 9]) {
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

const arp = (t, note, vel) => tone({ t, freq: midi(note), type: "square", peak: vel, attack: 0.003, release: 0.16, cut: 1700, b: music, wet: 0.2, echo: 0.4 });

// Lead: a saw with a slow vibrato, through the echo.
function lead(t, note, dur, vel) {
  const o = ctx.createOscillator();
  const lfo = ctx.createOscillator();
  const depth = ctx.createGain();
  const f = ctx.createBiquadFilter();
  const g = ctx.createGain();
  o.type = "sawtooth";
  o.frequency.value = midi(note);
  lfo.frequency.value = 5;
  depth.gain.value = 9;
  lfo.connect(depth).connect(o.detune);
  f.type = "lowpass";
  f.frequency.value = 2200;
  envelope(g.gain, t, vel, 0.05, dur);
  o.connect(f).connect(g);
  out(g, music, 0.35, 0.3);
  o.start(t); lfo.start(t);
  o.stop(t + dur + 0.1); lfo.stop(t + dur + 0.1);
}

const kick = (t, vel) => tone({ t, freq: 130, to: 42, peak: vel, attack: 0.002, release: 0.24, b: music, wet: 0 });
function snare(t, vel) {
  hiss({ t, freq: 1900, q: 0.6, peak: vel, release: 0.16, b: music, wet: 0.5 });
  tone({ t, freq: 190, to: 150, type: "triangle", peak: vel * 0.4, release: 0.08, b: music, wet: 0.2 });
}
const hat = (t, vel) => hiss({ t, freq: 8500, q: 1.2, peak: vel, release: 0.03, b: music, wet: 0 });

// Brass stab: a short bright saw chord, the "hit" of anime action music.
function brass(t, notes, vel) {
  const f = ctx.createBiquadFilter();
  const g = ctx.createGain();
  f.type = "lowpass";
  f.frequency.setValueAtTime(3200, t);
  f.frequency.exponentialRampToValueAtTime(900, t + 0.25);
  envelope(g.gain, t, vel, 0.008, 0.28);
  f.connect(g);
  out(g, music, 0.4);
  for (const n of notes) for (const cents of [-6, 6]) {
    const o = ctx.createOscillator();
    o.type = "sawtooth";
    o.frequency.value = midi(n);
    o.detune.value = cents;
    o.connect(f);
    o.start(t);
    o.stop(t + 0.35);
  }
}

const tom = (t, vel) => tone({ t, freq: 120, to: 70, type: "triangle", peak: vel, attack: 0.003, release: 0.3, b: music, wet: 0.35 });

// ---- Music ----

const rand = (a, b) => a + Math.random() * (b - a);
const chance = (p) => Math.random() < p;
const vary = (vel) => vel * rand(0.85, 1.12);
// A few milliseconds late now and then is enough to stop it sounding like a machine.
const loose = (t, amount = 0.008) => t + Math.random() * amount;

// Both loops are 16 bars long: a sparse start, the bass, the drums, a melody, and a last bar that breathes.
function form(bar) {
  const sec = bar % 16;
  return { arp: sec >= 1, bass: sec >= 2 && sec !== 15, drums: sec >= 4 && sec !== 15, melody: sec >= 8 && sec < 15, pause: sec === 15, fill: sec === 7 || sec === 14 };
}

// Small steps on the scale sound like a tune someone hums, where random notes sound like a wind chime.
function walk(s) {
  s.step = Math.max(0, Math.min(s.scale.length - 1, (s.step ?? 3) + Math.round(rand(-2, 2))));
  return s.scale[s.step];
}

const STYLES = {
  // Amber terminal, retrowave: A minor, Am F C G, octave bass, echoing arpeggio.
  terminal: {
    bpm: 88,
    scale: [69, 72, 74, 76, 79, 81, 84],
    chords: [
      { root: 45, notes: [57, 60, 64] },
      { root: 41, notes: [57, 60, 65] },
      { root: 48, notes: [55, 60, 64] },
      { root: 43, notes: [55, 59, 62] },
    ],
    bar(t, { root, notes }, beat, f) {
      pad(t, notes, 4 * beat, vary(0.014));
      if (f.pause) { lead(t + beat, notes[2] + 12, 2.5 * beat, 0.025); return; }
      const up = [notes[0], notes[1], notes[2], notes[1]].map((n) => n + 12);
      if (f.arp) for (let e = 0; e < 16; e++) if (!chance(0.08)) arp(t + e * beat / 4, up[e % 4], vary(0.012));
      if (f.bass) for (let e = 0; e < 8; e++) sawBass(t + e * beat / 2, root + (e % 2 ? 12 : 0), beat * 0.42, vary(0.07));
      if (f.drums) {
        kick(t, 0.32); kick(t + 2 * beat, 0.3);
        if (chance(0.3)) kick(t + 2.5 * beat, 0.2);
        snare(loose(t + beat), vary(0.09)); snare(loose(t + 3 * beat), vary(0.09));
        for (let e = 0; e < 4; e++) hat(loose(t + (e + 0.5) * beat), vary(0.025));
      }
      if (f.melody) for (let e = 0; e < 8; e++) if (chance(0.28)) lead(loose(t + e * beat / 2), walk(this), beat * rand(0.6, 1.4), vary(0.03));
    },
  },
  // Anime interface, tense action: D minor with a major A (the dramatic leading note), running bass, brass stabs, taiko-like toms.
  anime: {
    bpm: 116,
    scale: [74, 76, 77, 79, 81, 82, 85, 86],
    chords: [
      { root: 38, notes: [62, 65, 69] },
      { root: 34, notes: [62, 65, 70] },
      { root: 36, notes: [60, 64, 67] },
      { root: 33, notes: [61, 64, 69] },
    ],
    bar(t, { root, notes }, beat, f) {
      pad(t, notes, 4 * beat, vary(0.012));
      if (f.pause) { brass(t, notes, 0.03); tom(t + 2 * beat, 0.12); tom(t + 2.5 * beat, 0.1); return; }
      if (f.arp) for (const at of [0, 1.5, 3]) brass(loose(t + at * beat), notes, vary(f.drums ? 0.022 : 0.016));
      if (f.bass) for (let e = 0; e < 16; e++) sawBass(t + e * beat / 4, root + 12 + (e % 4 === 3 ? 12 : 0), beat * 0.2, vary(e % 4 ? 0.045 : 0.065));
      if (f.drums) {
        for (let b = 0; b < 4; b++) kick(t + b * beat, 0.26);
        snare(loose(t + beat), vary(0.08)); snare(loose(t + 3 * beat), vary(0.08));
        for (let e = 0; e < 8; e++) hat(loose(t + e * beat / 2), vary(e % 2 ? 0.025 : 0.015));
        if (f.fill) for (const at of [3, 3.25, 3.5, 3.75]) tom(t + at * beat, vary(0.12));
      }
      if (f.melody) for (let e = 0; e < 4; e++) if (chance(0.45)) lead(loose(t + e * beat), walk(this), beat * rand(0.8, 1.8), vary(0.028));
    },
  },
};

let timer = 0;
let nextBar = 0;
let barCount = 0;
let playing = null;

// Bars are scheduled a little ahead of time, so the rhythm stays steady even if the page is busy.
function tick() {
  if (!ctx || ctx.state !== "running" || muted || !musicOn) { nextBar = 0; return; }
  if (playing !== style || !nextBar) {
    playing = style;
    barCount = 0;
    nextBar = Math.max(nextBar, ctx.currentTime + 0.1);
    for (const b of [sfx, music]) b.delay.delayTime.setTargetAtTime(echoTime(), ctx.currentTime, 0.1);
  }
  const s = STYLES[playing];
  const beat = 60 / s.bpm;
  while (nextBar < ctx.currentTime + 0.8) {
    s.bar(nextBar, s.chords[barCount % s.chords.length], beat, form(barCount));
    nextBar += 4 * beat;
    barCount++;
  }
}

function startMusic() {
  if (!timer) timer = setInterval(tick, 200);
  tick();
}

// ---- Settings ----

export function initSound({ muted: m, music: on, style: s }) {
  muted = m;
  musicOn = on;
  if (STYLES[s]) style = s;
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

export function setStyle(s) {
  if (STYLES[s]) style = s;
}

export function setMuted(m) {
  muted = m;
  if (ctx) master.gain.setTargetAtTime(m ? 0 : 1, ctx.currentTime, 0.05);
}

export function setMusic(on) {
  musicOn = on;
  if (ctx) music.g.gain.setTargetAtTime(on ? MUSIC_LEVEL : 0, ctx.currentTime, 0.3);
}

// ---- Effects ----

const now = () => (muted || !audio() ? null : ctx.currentTime + 0.01);

// A probe is a sonar ping; what comes back tells the result. The other player's probes sound lower, so a shot can be told apart without looking.
export function probe(mine, result) {
  const t = now();
  if (t === null) return;
  const f = mine ? 1320 : 880;
  tone({ t, freq: f, peak: 0.11, attack: 0.004, release: 0.35, wet: 0.3, echo: 0.35 });
  const back = t + 0.32;
  if (result === "miss") {
    tone({ t: back, freq: f * 0.5, to: f * 0.42, peak: 0.035, attack: 0.02, release: 0.4, wet: 0.4 });
    return;
  }
  tone({ t: back, freq: f * 1.5, peak: 0.09, attack: 0.003, release: 0.16, wet: 0.2 });
  tone({ t: back + 0.09, freq: f * 1.5, peak: 0.07, attack: 0.003, release: 0.2, wet: 0.2, echo: 0.25 });
  if (result === "sunk") kill(back + 0.3, mine ? 1 : 0.7);
}

// KILL: a program shuts down, a glitchy fall and a dull thud.
function kill(t, pitch) {
  tone({ t, freq: 880 * pitch, to: 70, type: "square", peak: 0.05, attack: 0.005, release: 0.55, cut: 1800, wet: 0.3 });
  hiss({ t, freq: 3000, to: 300, q: 0.7, peak: 0.06, release: 0.4, wet: 0.3 });
  tone({ t: t + 0.05, freq: 90 * pitch, to: 40, peak: 0.16, attack: 0.003, release: 0.35, wet: 0.1 });
}

export function toss() {
  const t = now();
  if (t === null) return;
  hiss({ t, freq: 600, to: 3200, q: 0.8, peak: 0.08, attack: 0.05, release: 0.35, wet: 0.2 });
}

export function coinLand() {
  const t = now();
  if (t === null) return;
  tone({ t, freq: 1760, peak: 0.07, release: 0.5, wet: 0.4, echo: 0.3 });
  tone({ t, freq: 2640, peak: 0.03, release: 0.25, wet: 0.3 });
}

export function place() {
  const t = now();
  if (t !== null) tone({ t, freq: 660, to: 880, peak: 0.05, attack: 0.003, release: 0.08, wet: 0 });
}

export function click() {
  const t = now();
  if (t !== null) tone({ t, freq: 1200, type: "square", peak: 0.025, attack: 0.002, release: 0.03, cut: 3000, wet: 0 });
}

// The other player comes back (rising) or drops off (falling).
export function join() {
  const t = now();
  if (t === null) return;
  tone({ t, freq: 880, peak: 0.06, release: 0.15, wet: 0.2 });
  tone({ t: t + 0.12, freq: 1320, peak: 0.06, release: 0.25, wet: 0.2, echo: 0.2 });
}

export function leave() {
  const t = now();
  if (t === null) return;
  tone({ t, freq: 1320, peak: 0.06, release: 0.15, wet: 0.2 });
  tone({ t: t + 0.12, freq: 660, peak: 0.06, release: 0.35, wet: 0.3 });
}

export function win() {
  const t = now();
  if (t === null) return;
  [69, 72, 76, 81, 84].forEach((n, i) => tone({ t: t + i * 0.11, freq: midi(n), type: "sawtooth", peak: 0.05, attack: 0.01, release: 0.5, cut: 2600, wet: 0.35, echo: 0.3 }));
}

export function lose() {
  const t = now();
  if (t === null) return;
  [76, 72, 69, 64].forEach((n, i) => tone({ t: t + i * 0.22, freq: midi(n), type: "square", peak: 0.04, attack: 0.01, release: 0.6, cut: 1200, wet: 0.4 }));
}
