// Player preferences kept between visits. The language is handled by src/i18n.js.
import { LEVELS } from "../game/bot.js";
import { THEMES } from "./themes/index.js";

const THEME_KEY = "4dots-theme";
const SYMBOLS_KEY = "4dots-symbols";
const LEVEL_KEY = "4dots-level";
const NAME_KEY = "4dots-name";
const SOUND_KEY = "4dots-sound";
const MUSIC_KEY = "4dots-music";

const read = (key) => { try { return localStorage.getItem(key); } catch { return null; } };
const write = (key, value) => { try { localStorage.setItem(key, value); } catch {} };

// Option labels carry data-i18n, so applyTexts translates them with the rest of the page.
export function initTheme(select, onChange) {
  const keys = Object.keys(THEMES);
  select.innerHTML = keys.map((k) => `<option value="${k}" data-i18n="theme.${k}"></option>`).join("");
  const saved = read(THEME_KEY);
  select.value = keys.includes(saved) ? saved : keys[0];
  document.documentElement.dataset.theme = select.value;
  select.addEventListener("change", () => {
    document.documentElement.dataset.theme = select.value;
    write(THEME_KEY, select.value);
    onChange();
  });
}

export const theme = () => THEMES[document.documentElement.dataset.theme];

// Symbols tell the two players apart without relying on color.
export function initSymbols(checkbox) {
  const apply = () => { document.documentElement.dataset.symbols = checkbox.checked ? "on" : "off"; };
  checkbox.checked = read(SYMBOLS_KEY) === "on";
  apply();
  checkbox.addEventListener("change", () => {
    write(SYMBOLS_KEY, checkbox.checked ? "on" : "off");
    apply();
  });
}

export function savedLevel() {
  const saved = read(LEVEL_KEY);
  return LEVELS.includes(saved) ? saved : "medium";
}

export const saveLevel = (level) => write(LEVEL_KEY, level);

export const soundOn = () => read(SOUND_KEY) !== "off";
export const saveSound = (on) => write(SOUND_KEY, on ? "on" : "off");
export const musicOn = () => read(MUSIC_KEY) !== "off";
export const saveMusic = (on) => write(MUSIC_KEY, on ? "on" : "off");

export const savedName = () => read(NAME_KEY) ?? "";
export const saveName = (name) => write(NAME_KEY, name);

// One stable token per room: after a reload, it gives the guest their seat back.
export function seatToken(roomCode) {
  const key = `4dots-seat:${roomCode}`;
  let token = read(key);
  if (!token) {
    token = crypto.randomUUID();
    write(key, token);
  }
  return token;
}
