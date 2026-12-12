// Round Three sounds, synthesized with the Web Audio API (no audio files): every theme plays the same written fight tune on its own instruments, with its own chant beats and impact; the small interface sounds are shared.

// Kept low on purpose: players talk to each other (and to a stream), so the sound stays in the background.
const MUSIC_LEVEL = 0.25;
const SFX_LEVEL = 0.32;
const BPM = 122;
const midi = (n) => 440 * 2 ** ((n - 69) / 12);

let ctx = null;
let master, sfx, music, noise;
let muted = false;
let musicOn = true;
let style = "classic";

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
  conv.buffer = impulse(1.6);
  conv.connect(g);
  const delay = ctx.createDelay(1);
  delay.delayTime.value = (60 / BPM) * 0.75; // a dotted eighth: the echo stays in time with the music
  const dark = ctx.createBiquadFilter();
  dark.type = "lowpass";
  dark.frequency.value = 2400; // each repeat a little duller, like tape
  delay.connect(dark).connect(g);
  delay.connect(gainNode(0.3, delay));
  return { g, rev: gainNode(1, conv), echo: gainNode(1, delay) };
}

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

// Struck metal: partials that are not multiples of each other are what make a bell sound like a bell.
function bell(t, base, peak, ring = 1.2, b = sfx) {
  [[1, 1], [2.76, 0.5], [5.4, 0.25], [8.9, 0.12]].forEach(([k, v]) =>
    tone({ t, freq: base * k, peak: peak * v, attack: 0.002, release: ring / Math.sqrt(k), b, wet: 0.3 }));
}

// ---- Instruments ----

// A saw whose filter closes on each note: a punchy bass, or the plucky sound of electro higher up.
function sawPluck(t, note, dur, vel, { from = 1400, to = 240, wet = 0.05, echo = 0 } = {}) {
  const o = ctx.createOscillator();
  const f = ctx.createBiquadFilter();
  const g = ctx.createGain();
  o.type = "sawtooth";
  o.frequency.value = midi(note);
  f.type = "lowpass";
  f.Q.value = 4;
  f.frequency.setValueAtTime(from, t);
  f.frequency.exponentialRampToValueAtTime(to, t + dur);
  envelope(g.gain, t, vel, 0.004, dur);
  o.connect(f).connect(g);
  out(g, music, wet, echo);
  o.start(t);
  o.stop(t + dur + 0.05);
}

// Brass stab: a short bright chord whose filter closes fast, the "hit" of fight music.
function brass(t, notes, vel, len = 0.2) {
  const f = ctx.createBiquadFilter();
  const g = ctx.createGain();
  f.type = "lowpass";
  f.frequency.setValueAtTime(3000, t);
  f.frequency.exponentialRampToValueAtTime(800, t + len);
  envelope(g.gain, t, vel, 0.008, len);
  f.connect(g);
  out(g, music, 0.3);
  for (const n of notes) for (const cents of [-7, 7]) {
    const o = ctx.createOscillator();
    o.type = "sawtooth";
    o.frequency.value = midi(n);
    o.detune.value = cents;
    o.connect(f);
    o.start(t);
    o.stop(t + len + 0.08);
  }
}

// Pad that ducks on every beat, the "pumping" of electro music.
function pumpPad(t, notes, beat, vel) {
  const f = ctx.createBiquadFilter();
  const g = ctx.createGain();
  f.type = "lowpass";
  f.frequency.value = 1600;
  g.gain.setValueAtTime(0.0001, t);
  for (let b = 0; b < 4; b++) {
    g.gain.setTargetAtTime(0.0001, t + b * beat, 0.01);
    g.gain.setTargetAtTime(vel, t + b * beat + 0.05, beat * 0.25);
  }
  g.gain.setTargetAtTime(0.0001, t + 4 * beat - 0.05, 0.02);
  f.connect(g);
  out(g, music, 0.3);
  for (const n of notes) for (const cents of [-10, 10]) {
    const o = ctx.createOscillator();
    o.type = "sawtooth";
    o.frequency.value = midi(n);
    o.detune.value = cents;
    o.connect(f);
    o.start(t);
    o.stop(t + 4 * beat + 0.05);
  }
}

// The singing line, with a vibrato: a brassy saw, a bamboo flute (sine that slides up into the note, with a breath) or a synth.
function lead(t, note, dur, vel, { type = "sawtooth", vibrato = 7, cut = 2000, slide = false, breath = false } = {}) {
  const o = ctx.createOscillator();
  const lfo = ctx.createOscillator();
  const depth = ctx.createGain();
  const f = ctx.createBiquadFilter();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(midi(slide ? note - 1 : note), t);
  if (slide) o.frequency.exponentialRampToValueAtTime(midi(note), t + 0.09);
  lfo.frequency.value = 5.5;
  depth.gain.value = vibrato;
  lfo.connect(depth).connect(o.detune);
  f.type = "lowpass";
  f.frequency.value = cut;
  envelope(g.gain, t, vel, 0.03, dur);
  o.connect(f).connect(g);
  out(g, music, 0.3, 0.25);
  o.start(t); lfo.start(t);
  o.stop(t + dur + 0.1); lfo.stop(t + dur + 0.1);
  if (breath) hiss({ t, freq: midi(note) * 2, q: 3, peak: vel * 0.25, attack: 0.03, release: 0.1, b: music, wet: 0.2 });
}

// Koto: a bright plucked string that bends down a hair into its note.
function koto(t, note, vel) {
  tone({ t, freq: midi(note) * 1.015, to: midi(note), type: "sawtooth", peak: vel * 0.3, attack: 0.002, release: 0.4, cut: 1700, b: music, wet: 0.3, echo: 0.06 });
  tone({ t, freq: midi(note), type: "triangle", peak: vel, attack: 0.002, release: 0.7, b: music, wet: 0.3 });
}

// Ukulele strum: the notes of the chord a few milliseconds apart, low to high.
function uke(t, notes, vel) {
  notes.forEach((n, i) => tone({ t: t + i * 0.014, freq: midi(n), type: "triangle", peak: vel, attack: 0.002, release: 0.24, cut: 2400, b: music, wet: 0.15 }));
}

function glock(t, note, vel) {
  tone({ t, freq: midi(note + 12), peak: vel, attack: 0.001, release: 0.7, b: music, wet: 0.3, echo: 0.2 });
  tone({ t, freq: midi(note + 12) * 2.76, peak: vel * 0.2, attack: 0.001, release: 0.15, b: music, wet: 0.2 });
}

// Round, short bass that bounces.
const bounceBass = (t, note, dur, vel) => tone({ t, freq: midi(note + 12), type: "triangle", peak: vel, attack: 0.004, release: dur, cut: 900, b: music, wet: 0.03 });

// The 8-bit voice: a pulse wave with its harshest overtones filtered off, so it stays chiptune without hurting.
const chip = (t, note, dur, vel, type = "square") => tone({ t, freq: midi(note), type, peak: vel, attack: 0.003, release: dur, cut: 2200, b: music, wet: 0.08 });

const kick = (t, vel) => tone({ t, freq: 130, to: 45, peak: vel, attack: 0.002, release: 0.2, b: music, wet: 0 });
const hat = (t, vel, len = 0.03) => hiss({ t, freq: 8500, q: 1.2, peak: vel, release: len, b: music, wet: 0 });
const shaker = (t, vel) => hiss({ t, freq: 6000, q: 0.9, peak: vel, attack: 0.01, release: 0.04, b: music, wet: 0 });
function snare(t, vel) {
  hiss({ t, freq: 1900, q: 0.6, peak: vel, release: 0.14, b: music, wet: 0.3 });
  tone({ t, freq: 200, to: 160, type: "triangle", peak: vel * 0.4, release: 0.07, b: music, wet: 0.1 });
}
function clap(t, vel) {
  for (const d of [0, 0.011, 0.022]) hiss({ t: t + d, freq: 1300, q: 0.9, peak: vel, release: d ? 0.02 : 0.015, b: music, wet: 0.2 });
  hiss({ t: t + 0.03, freq: 1300, q: 0.9, peak: vel * 0.8, release: 0.12, b: music, wet: 0.35 });
}
function snap(t, vel) {
  hiss({ t, freq: 2600, q: 1.5, peak: vel, release: 0.03, b: music, wet: 0.15 });
  tone({ t, freq: 1800, peak: vel * 0.4, attack: 0.001, release: 0.02, b: music, wet: 0 });
}
const taiko = (t, vel) => tone({ t, freq: 95, to: 55, type: "triangle", peak: vel, attack: 0.003, release: 0.35, b: music, wet: 0.35 });
// The "ka" of a taiko player hitting the rim.
const ka = (t, vel) => tone({ t, freq: 950, type: "triangle", peak: vel, attack: 0.002, release: 0.04, b: music, wet: 0.2 });

// ---- The tune ----

const rand = (a, b) => a + Math.random() * (b - a);
const chance = (p) => Math.random() < p;
const vary = (vel) => vel * rand(0.88, 1.1);
// A few milliseconds late now and then is enough to stop it sounding like a machine.
const loose = (t, amount = 0.008) => t + Math.random() * amount;

// A minor, Am-F-C-G: the same chords as a pop song, but starting on the minor one gives the fight its edge.
const CHORDS = [
  { root: 45, notes: [60, 64, 69] },
  { root: 41, notes: [60, 65, 69] },
  { root: 36, notes: [60, 64, 67] },
  { root: 43, notes: [59, 62, 67] },
];
// The tune every theme plays, one bar per chord: [beat, note, length in beats].
const MELODY = [
  [[0, 76, 0.5], [0.5, 76, 0.5], [1, 81, 1], [2, 79, 0.5], [2.5, 76, 0.5], [3, 74, 0.5], [3.5, 76, 0.5]],
  [[0, 72, 1.5], [1.5, 69, 0.5], [2, 72, 0.5], [2.5, 74, 0.5], [3, 77, 1]],
  [[0, 79, 0.75], [0.75, 76, 0.75], [1.5, 72, 0.5], [2, 74, 0.5], [2.5, 76, 0.5], [3, 79, 1]],
  [[0, 74, 1.5], [1.5, 71, 0.5], [2, 74, 0.5], [2.5, 79, 0.5], [3, 83, 1]],
];
// The last bar of the loop: the tune climbs back to the top.
const PICKUP = [[0, 79, 0.5], [0.5, 81, 3]];
// The fight-music push: chord hits on 1, the "and" of 2... and the last eighth.
const STABS = [0, 0.75, 1.5, 3.5];
// Bass lines: [beat, interval above the root].
const DRIVE = [[0, 0], [0.5, 0], [1, 12], [1.5, 0], [2, 0], [2.5, 0], [3, 12], [3.5, 7]];
const BOUNCE = [[0, 0], [0.75, 0], [1.5, 12], [2, 0], [2.75, 0], [3.5, 7]];

// The intro plays once (chords, then the bass, then the drums); after it the song never goes back to it, so it runs forever like a single track.
// Then a 16-bar cycle: the tune twice, six bars of groove without it, and a bar where only the drums drop out while the tune climbs back in.
function bar(s, t, n, beat) {
  const { root, notes } = CHORDS[n % 4];
  const intro = n < 8;
  const sec = intro ? -1 : (n - 8) % 16;
  const breath = sec === 15;
  s.comp(t, notes, beat, breath);
  if (n >= 2) for (const [at, up] of s.groove) s.bass(loose(t + at * beat, 0.004), root + up, beat * 0.3, vary(s.low));
  if (n >= 4 && !breath) s.drums(t, beat, n === 7 || sec === 7 || sec === 14);
  if (sec >= 0 && sec < 8) for (const [at, note, d] of MELODY[sec % 4]) s.voice(loose(t + at * beat), s.tune(note), d * beat * 0.9, vary(s.lead));
  if (breath) for (const [at, note, d] of PICKUP) s.voice(t + at * beat, s.tune(note), d * beat, s.lead);
}

// Manga plays the tune on a Japanese-sounding scale: B becomes B flat, D and G step down to C and F (A B♭ C E F).
const JAPAN = { 11: -1, 2: -2, 7: -2 };
const japan = (n) => n + (JAPAN[n % 12] ?? 0);
const same = (n) => n;

const STYLES = {
  // Fun, but a fight: brass hits, a punchy bass, snare on 2 and 4, a brassy lead.
  classic: {
    low: 0.06, lead: 0.022, groove: DRIVE, tune: same,
    comp(t, notes, beat, last) {
      if (last) return brass(t, notes, 0.024, 0.6);
      for (const at of STABS) brass(loose(t + at * beat), notes, vary(0.016));
    },
    bass: (t, note, dur, vel) => sawPluck(t, note, dur, vel, { from: 900, to: 180 }),
    voice: (t, note, dur, vel) => lead(t, note, dur, vel),
    drums(t, beat, fill) {
      kick(t, 0.24); kick(t + 1.5 * beat, 0.16); kick(t + 2 * beat, 0.22);
      snare(loose(t + beat), vary(0.08)); snare(loose(t + 3 * beat), vary(0.08));
      for (let e = 0; e < 8; e++) hat(loose(t + e * beat / 2), vary(e % 2 ? 0.022 : 0.012));
      if (fill) for (let e = 0; e < 8; e++) snare(t + (2 + e / 4) * beat, 0.025 + e * 0.008);
    },
    // Fight effects: a glove on the pads, a brass note, a real punch, and the ring bell for a win.
    perc(t, big) {
      tone({ t, freq: big ? 120 : 95, to: 55, peak: big ? 0.32 : 0.24, attack: 0.002, release: 0.16, wet: 0.1 });
      hiss({ t, freq: 500, q: 0.8, peak: big ? 0.12 : 0.09, release: 0.06, wet: 0.05 });
    },
    note: (t, n, vel, len) => brass(t, [n], vel * 0.8, Math.max(len, 0.12)),
    punch(t, verdict) {
      if (verdict === "tie") {
        for (const d of [0, 0.035]) hiss({ t: t + d, freq: 700, q: 0.8, peak: 0.12, release: 0.08 });
        tone({ t, freq: 80, to: 50, peak: 0.2, release: 0.18 });
        return;
      }
      hiss({ t, freq: 1600, q: 0.7, peak: 0.16, release: 0.09, wet: 0.2 });
      tone({ t, freq: 110, to: 40, peak: 0.34, attack: 0.002, release: 0.3, wet: 0.15 });
      if (verdict === "win") { bell(t + 0.5, 900, 0.05); bell(t + 0.75, 900, 0.045); }
    },
  },
  // The same tune on a Japanese scale: koto on the hits, a bamboo flute, taiko and rim "ka" instead of the drum kit.
  fuji: {
    low: 0.12, lead: 0.03, groove: DRIVE, tune: japan,
    comp(t, notes, beat, last) {
      const up = notes.map((n) => japan(n + 12));
      if (last) return up.forEach((n, i) => koto(t + i * 0.09, n, 0.03));
      // Fewer, softer koto plucks that walk the chord: the same bright hit four times a bar wore thin.
      [0, 1.5, 2.5].forEach((at, i) => koto(loose(t + at * beat), up[i], vary(i ? 0.014 : 0.02)));
    },
    bass: bounceBass,
    voice: (t, note, dur, vel) => lead(t, note, dur, vel, { type: "sine", vibrato: 9, cut: 4000, slide: true, breath: true }),
    drums(t, beat, fill) {
      taiko(t, 0.2); taiko(t + 0.75 * beat, 0.14); taiko(t + 2 * beat, 0.18);
      ka(loose(t + beat), vary(0.03)); ka(loose(t + 3 * beat), vary(0.03));
      for (let e = 0; e < 8; e++) if (e % 2) shaker(loose(t + e * beat / 2), vary(0.012));
      if (fill) for (let e = 0; e < 8; e++) taiko(t + (2 + e / 4) * beat, 0.06 + e * 0.02);
    },
    // Fight effects: taiko ("Pon" lands harder), koto notes, a boom as the speed lines burst, blades meeting on a tie.
    perc(t, big) {
      tone({ t, freq: big ? 100 : 90, to: 55, type: "triangle", peak: big ? 0.2 : 0.15, attack: 0.006, release: 0.3, wet: 0.3 });
      hiss({ t, freq: 220, q: 0.7, peak: big ? 0.04 : 0.03, release: 0.06, wet: 0.2 });
    },
    note: (t, n, vel) => koto(t, japan(n), vel * 1.1),
    punch(t, verdict) {
      if (verdict === "tie") {
        bell(t, 1250, 0.05, 0.7);
        hiss({ t, freq: 5000, q: 2, peak: 0.08, release: 0.2, wet: 0.3 });
        return;
      }
      tone({ t, freq: 75, to: 34, peak: 0.3, attack: 0.003, release: 0.6, wet: 0.4 });
      hiss({ t, freq: 3500, q: 0.5, peak: 0.06, release: 0.5, wet: 0.4 });
    },
  },
  // The same tune in a start-up open space: ukulele, glockenspiel, finger snaps and a shaker.
  office: {
    low: 0.13, lead: 0.03, groove: BOUNCE, tune: same,
    comp(t, notes, beat, last) {
      if (last) return uke(t, notes, 0.03);
      for (const at of [0, 0.75, 1.5, 2.5, 3, 3.5]) uke(loose(t + at * beat), notes, vary(at % 1 ? 0.016 : 0.022));
    },
    bass: bounceBass,
    voice: (t, note, dur, vel) => glock(t, note, vel),
    drums(t, beat, fill) {
      kick(t, 0.2); kick(t + 2 * beat, 0.18);
      snap(loose(t + beat), vary(0.07)); snap(loose(t + 3 * beat), vary(0.07));
      clap(t + 3 * beat, 0.04);
      for (let e = 0; e < 8; e++) hat(loose(t + e * beat / 2), vary(e % 2 ? 0.022 : 0.012));
      for (let e = 0; e < 16; e++) shaker(loose(t + e * beat / 4), vary(e % 2 ? 0.008 : 0.014));
      if (fill) for (const at of [3.25, 3.5, 3.75]) clap(t + at * beat, vary(0.04));
    },
    // Fight effects: a laptop key, glockenspiel notes, the rubber stamp (papers shuffled on a tie).
    perc(t, big) {
      hiss({ t, freq: 4200, q: 2.5, peak: big ? 0.13 : 0.1, release: 0.02, wet: 0.03 });
      tone({ t, freq: 240, to: 150, peak: big ? 0.09 : 0.06, attack: 0.001, release: 0.03, wet: 0 });
    },
    note: (t, n, vel) => glock(t, n - 12, vel * 2),
    punch(t, verdict) {
      if (verdict === "tie") {
        hiss({ t, freq: 2200, to: 700, q: 0.7, peak: 0.08, attack: 0.04, release: 0.3, wet: 0.1 });
        return;
      }
      tone({ t, freq: 120, to: 60, peak: 0.3, attack: 0.002, release: 0.14, wet: 0.05 });
      hiss({ t, freq: 900, q: 0.6, peak: 0.16, release: 0.08, wet: 0.05 });
    },
  },
  // The same tune, more synth and electro: saw plucks through the echo, a pumping pad, a four-on-the-floor kick.
  geek: {
    low: 0.06, lead: 0.022, groove: DRIVE, tune: same,
    comp(t, notes, beat, last) {
      pumpPad(t, notes, beat, last ? 0.01 : 0.008);
      if (last) return;
      const up = [notes[0], notes[1], notes[2], notes[1]].map((n) => n + 12);
      for (let e = 0; e < 8; e++) sawPluck(t + e * beat / 2, up[e % 4], beat * 0.3, vary(0.012), { from: 3200, to: 500, wet: 0.2, echo: 0.35 });
    },
    bass: sawPluck,
    voice: (t, note, dur, vel) => lead(t, note, dur, vel, { vibrato: 6, cut: 2200 }),
    drums(t, beat, fill) {
      for (let b = 0; b < 4; b++) kick(t + b * beat, 0.24);
      clap(loose(t + beat), vary(0.07)); clap(loose(t + 3 * beat), vary(0.07));
      for (let e = 0; e < 4; e++) hat(t + (e + 0.5) * beat, vary(0.03), 0.09);
      for (let e = 0; e < 16; e++) if (e % 4 !== 2) hat(t + e * beat / 4, vary(0.008));
      if (fill) for (let e = 0; e < 8; e++) clap(t + (2 + e / 4) * beat, 0.015 + e * 0.006);
    },
    // Fight effects: an electro kick, saw plucks through the echo, a sub drop with a glitch (an error buzz on a tie).
    perc(t, big) {
      tone({ t, freq: big ? 130 : 115, to: 45, peak: big ? 0.18 : 0.13, attack: 0.004, release: 0.12, wet: 0 });
      hiss({ t, freq: 7000, q: 1.2, peak: 0.02, release: 0.025, wet: 0 });
    },
    // A softer filter and a short echo: the saw stays electro without biting.
    note: (t, n, vel, len) => sawPluck(t, n, Math.max(len, 0.15), vel * 0.9, { from: 1800, to: 450, wet: 0.2, echo: 0.12 }),
    punch(t, verdict) {
      if (verdict === "tie") {
        for (const f of [110, 117]) tone({ t, freq: f, type: "square", peak: 0.04, attack: 0.002, release: 0.25, cut: 1400, wet: 0.05 });
        return;
      }
      tone({ t, freq: 160, to: 32, peak: 0.36, attack: 0.002, release: 0.45, wet: 0.1 });
      tone({ t, freq: 1800, to: 120, type: "square", peak: 0.025, attack: 0.002, release: 0.18, cut: 1800, wet: 0.1 });
      hiss({ t, freq: 3000, to: 400, q: 0.6, peak: 0.08, release: 0.2, wet: 0.2 });
    },
  },
  // The same tune as an 8-bit cartridge: chords as a quick arpeggio on one pulse voice, a triangle bass, noise drums.
  arcade: {
    low: 0.13, lead: 0.016, groove: DRIVE, tune: same,
    comp(t, notes, beat, last) {
      if (last) return notes.forEach((n, i) => chip(t + i * 0.06, n + 12, beat * 1.5, 0.008));
      for (let e = 0; e < 8; e++) chip(loose(t + e * beat / 2, 0.003), notes[e % 3] + 12, beat * 0.3, vary(e % 2 ? 0.005 : 0.007));
    },
    bass: bounceBass,
    voice: (t, note, dur, vel) => lead(t, note, dur, vel, { type: "square", vibrato: 8, cut: 2400 }),
    drums(t, beat, fill) {
      kick(t, 0.2); kick(t + 2 * beat, 0.18); kick(t + 2.5 * beat, 0.12);
      for (const b of [1, 3]) hiss({ t: loose(t + b * beat), freq: 2500, q: 0.5, peak: vary(0.06), release: 0.1, b: music, wet: 0.05 });
      for (let e = 0; e < 8; e++) hat(loose(t + e * beat / 2), vary(e % 2 ? 0.018 : 0.01));
      if (fill) for (let e = 0; e < 8; e++) hiss({ t: t + (2 + e / 4) * beat, freq: 2500, q: 0.5, peak: 0.02 + e * 0.006, release: 0.06, b: music, wet: 0.05 });
    },
    // Fight effects: a noise snap with a blip on each announcer word, pulse notes, the crunchy 8-bit hit (two pulses that clash on a tie).
    perc(t, big) {
      hiss({ t, freq: 2600, q: 0.6, peak: big ? 0.09 : 0.06, release: 0.06, wet: 0.05 });
      tone({ t, freq: big ? 260 : 220, to: 110, type: "square", peak: big ? 0.04 : 0.03, attack: 0.002, release: 0.06, cut: 1600, wet: 0 });
    },
    note: (t, n, vel, len) => chip(t, n, Math.max(len, 0.12), vel * 0.9),
    punch(t, verdict) {
      if (verdict === "tie") {
        for (const f of [440, 466]) tone({ t, freq: f, type: "square", peak: 0.025, attack: 0.002, release: 0.2, cut: 1800, wet: 0.05 });
        return;
      }
      hiss({ t, freq: 1400, to: 300, q: 0.5, peak: 0.14, release: 0.28, wet: 0.08 });
      tone({ t, freq: 520, to: 60, type: "square", peak: 0.04, attack: 0.002, release: 0.25, cut: 1800, wet: 0.05 });
      tone({ t, freq: 120, to: 40, peak: 0.28, attack: 0.002, release: 0.2, wet: 0.05 });
    },
  },
};

let timer = 0;
let nextBar = 0;
let barCount = 0;

// Bars are scheduled a little ahead of time, so the rhythm stays steady even if the page is busy. A theme change takes over at the next bar, without restarting the tune.
function tick() {
  if (!ctx || ctx.state !== "running" || muted || !musicOn) { nextBar = 0; return; }
  // After a pause (hidden tab, music off) the song picks up where it was, without replaying the intro.
  if (!nextBar) nextBar = ctx.currentTime + 0.1;
  const beat = 60 / BPM;
  while (nextBar < ctx.currentTime + 0.8) {
    bar(STYLES[style], nextBar, barCount, beat);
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

// The fight effects borrow the music's instruments: pointed at the effects bus for the call, so they still play with the music off.
function onSfx(fn) {
  const keep = music;
  music = sfx;
  try { fn(); } finally { music = keep; }
}

// The chant climbs A, C, E (the key of the music), the third word hits harder: the tension before the reveal.
const CHANT = [69, 72, 76];
// After the blow: a rising major arpeggio for a win, the comic "wah wah wah" for a loss, two plain notes for a tie.
const STINGS = {
  win: [[0, 69, 0.1], [0.08, 73, 0.1], [0.16, 76, 0.1], [0.24, 81, 0.5]],
  lose: [[0, 70, 0.18], [0.22, 69, 0.18], [0.44, 68, 0.18], [0.66, 67, 0.7]],
  tie: [[0, 74, 0.12], [0.16, 74, 0.2]],
};

// k: 0, 1, 2, one call per chant word.
export function chant(k) {
  const t = now();
  if (t === null) return;
  const s = STYLES[style];
  s.perc(t, k === 2);
  onSfx(() => s.note(t, CHANT[k], k === 2 ? 0.04 : 0.03, 0.18));
}

// Both moves appear: a quick swish and a pop.
export function reveal() {
  const t = now();
  if (t === null) return;
  hiss({ t, freq: 800, to: 5000, q: 0.8, peak: 0.07, attack: 0.05, release: 0.04, wet: 0.1 });
  tone({ t: t + 0.07, freq: 520, to: 880, peak: 0.08, attack: 0.002, release: 0.08, wet: 0.1 });
}

// verdict: "win" | "lose" | "tie", from my side, when the blow lands.
export function hit(verdict) {
  const t = now();
  if (t === null || !STINGS[verdict]) return;
  const s = STYLES[style];
  s.punch(t, verdict);
  onSfx(() => { for (const [at, n, len] of STINGS[verdict]) s.note(t + 0.12 + at, n, 0.03, len); });
}

export function click() {
  const t = now();
  if (t !== null) tone({ t, freq: 1200, type: "square", peak: 0.022, attack: 0.002, release: 0.03, cut: 3000, wet: 0 });
}

// My move is locked in: a short rising pair, so the player knows the choice went through.
export function pick() {
  const t = now();
  if (t === null) return;
  tone({ t, freq: 660, peak: 0.06, attack: 0.003, release: 0.08, wet: 0 });
  tone({ t: t + 0.06, freq: 990, peak: 0.05, attack: 0.003, release: 0.12, wet: 0.1 });
}

// The last seconds of the clock.
export function clockTick() {
  const t = now();
  if (t !== null) tone({ t, freq: 1800, type: "triangle", peak: 0.05, attack: 0.001, release: 0.04, wet: 0 });
}

// Someone arrives (rising) or leaves (falling).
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

// End of the duel or the tournament.
export function win() {
  const t = now();
  if (t === null) return;
  [69, 72, 76, 81, 84].forEach((n, i) => tone({ t: t + i * 0.11, freq: midi(n), type: "sawtooth", peak: 0.05, attack: 0.01, release: 0.5, cut: 2600, wet: 0.35, echo: 0.3 }));
}

export function lose() {
  const t = now();
  if (t === null) return;
  [76, 72, 69, 64].forEach((n, i) => tone({ t: t + i * 0.22, freq: midi(n), type: "triangle", peak: 0.05, attack: 0.01, release: 0.6, cut: 1200, wet: 0.4 }));
}
