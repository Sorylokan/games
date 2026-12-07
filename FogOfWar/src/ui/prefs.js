// Player preferences kept between visits. The language is handled by src/i18n.js.
import { LEVELS } from "../game/bot.js";
import { SIZES } from "../game/rules.js";

const LEVEL_KEY = "fow-level";
const SIZE_KEY = "fow-size";
const NAME_KEY = "fow-name";
const SOUND_KEY = "fow-sound";
const MUSIC_KEY = "fow-music";

const read = (key) => { try { return localStorage.getItem(key); } catch { return null; } };
const write = (key, value) => { try { localStorage.setItem(key, value); } catch {} };

export function savedLevel() {
  const saved = read(LEVEL_KEY);
  return LEVELS.includes(saved) ? saved : "medium";
}

export const saveLevel = (level) => write(LEVEL_KEY, level);

export function savedSize() {
  const saved = Number(read(SIZE_KEY));
  return SIZES.includes(saved) ? saved : 10;
}

export const saveSize = (size) => write(SIZE_KEY, String(size));

export const soundOn = () => read(SOUND_KEY) !== "off";
export const saveSound = (on) => write(SOUND_KEY, on ? "on" : "off");
export const musicOn = () => read(MUSIC_KEY) !== "off";
export const saveMusic = (on) => write(MUSIC_KEY, on ? "on" : "off");

export const savedName = () => read(NAME_KEY) ?? "";
export const saveName = (name) => write(NAME_KEY, name);

// One stable token per room: after a reload, it gives the guest their seat back.
export function seatToken(roomCode) {
  const key = `fow-seat:${roomCode}`;
  let token = read(key);
  if (!token) {
    token = crypto.randomUUID();
    write(key, token);
  }
  return token;
}
