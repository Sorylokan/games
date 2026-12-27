// Player preferences kept between visits. The language is handled by src/i18n.js.
import { MODES, TIMERS } from "../networking/host-authority.js";

// Each theme is a trio of elements; its names, pictures and sentences live in locales/ (theme.<id>.*).
export const THEMES = ["classic", "fuji", "office", "geek", "arcade"];

const KEY = "round3";
const read = (key) => { try { return localStorage.getItem(`${KEY}-${key}`); } catch { return null; } };
const write = (key, value) => { try { localStorage.setItem(`${KEY}-${key}`, value); } catch {} };

export function savedTheme() {
  const saved = read("theme");
  return THEMES.includes(saved) ? saved : THEMES[0];
}
export const saveTheme = (id) => write("theme", id);

export const soundOn = () => read("sound") !== "off";
export const saveSound = (on) => write("sound", on ? "on" : "off");
export const musicOn = () => read("music") !== "off";
export const saveMusic = (on) => write("music", on ? "on" : "off");

export const savedName = () => read("name") ?? "";
export const saveName = (name) => write("name", name);

// Room settings last used, checked against what the host accepts (target null = endless, stored as JSON).
export function savedSetup() {
  let s = {};
  try { s = JSON.parse(read("setup")) ?? {}; } catch {}
  const mode = MODES[s.mode] ? s.mode : "duel";
  return {
    mode,
    target: MODES[mode].targets.includes(s.target) ? s.target : MODES[mode].targets[0],
    timer: TIMERS.includes(s.timer) ? s.timer : 10,
    botTarget: MODES.duel.targets.includes(s.botTarget) ? s.botTarget : MODES.duel.targets[0],
  };
}
export const saveSetup = (setup) => write("setup", JSON.stringify(setup));

// One stable token per room: after a reload, it gives the player their seat back.
export function seatToken(roomCode) {
  let token = read(`seat:${roomCode}`);
  if (!token) {
    token = crypto.randomUUID();
    write(`seat:${roomCode}`, token);
  }
  return token;
}
