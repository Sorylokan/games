// Generic game catalog. Knows no game in particular:
//   - cards.json lists the cards (GitHub Pages can't list a folder);
//   - each card_*.json gives its content, style, preview, light colors and dates.
// Adding a game = a card_MYGAME.json (with its "added" date) + a line in cards.json; nothing else changes.
// The week's game is computed (weekGame): a new game for its first week, otherwise a weekly draw.
// Page text is in locales/<lang>.json. Card text is a string, or { "fr": "…", "en": "…" }.

const $ = (id) => document.getElementById(id);
const catalog = $("catalog");

// Available languages: locales/xx.json + a line here (missing texts fall back to English).
const LANGS = { fr: "Français", en: "English" };
const DEFAULT_LANG = "en";
const LANG_KEY = "games-lang";

let lang = DEFAULT_LANG;
let messages = {};
let fallback = {};
let entries = [];     // [[class, card], ...]
let filter = "all";   // "all" | "solo" | "multi" (card "mode" field)

// localStorage that never throws (private browsing, blocked storage…).
const store = {
  get: (k) => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* ignore */ } },
};

// --- Translation ---

const t = (key, vars = {}) =>
  (messages[key] ?? fallback[key] ?? key).replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? `{${k}}`);

// Card text in the active language: plain string, or { fr, en } object.
const tr = (v) =>
  v && typeof v === "object" && !Array.isArray(v) ? v[lang] ?? v[DEFAULT_LANG] ?? Object.values(v)[0] : v;

const loadLocale = (code) =>
  fetch(`locales/${code}.json`).then((r) => (r.ok ? r.json() : {})).catch(() => ({}));

function initialLang() {
  const saved = store.get(LANG_KEY);
  if (LANGS[saved]) return saved;
  const nav = (navigator.language || "").split("-")[0];
  return LANGS[nav] ? nav : DEFAULT_LANG;
}

function applyTexts() {
  document.documentElement.lang = lang;
  document.title = t("page.title");
  document.querySelectorAll("[data-i18n]").forEach((el) => { el.textContent = t(el.dataset.i18n); });
  document.querySelectorAll("[data-i18n-html]").forEach((el) => { el.innerHTML = t(el.dataset.i18nHtml); });
  document.querySelectorAll("[data-i18n-aria]").forEach((el) => { el.setAttribute("aria-label", t(el.dataset.i18nAria)); });
}

async function setLang(code) {
  lang = LANGS[code] ? code : DEFAULT_LANG;
  store.set(LANG_KEY, lang);
  [messages, fallback] = await Promise.all([loadLocale(lang), loadLocale(DEFAULT_LANG)]);
  $("lang").value = lang;
  applyTexts();
  render();
}

function initLangSelect() {
  const select = $("lang");
  select.innerHTML = Object.entries(LANGS)
    .map(([code, label]) => `<option value="${code}">${label}</option>`) // each language named in itself
    .join("");
  select.addEventListener("change", (e) => setLang(e.target.value));
}

// --- Styles ---

// JS object (camelCase) → CSS declarations. Custom properties (--x) are kept as-is.
const toDeclarations = (style) =>
  Object.entries(style ?? {})
    .map(([k, v]) => `${k.startsWith("--") ? k : k.replace(/[A-Z]/g, (c) => "-" + c.toLowerCase())}: ${v};`)
    .join(" ");

// One rule per card: .tile.card-xxx { <style> <css> }. The "css" field uses native CSS nesting
// (&, descendant selectors), so :hover, ::before etc. need nothing in styles.css.
const injectStyles = (list) => {
  const el = document.createElement("style");
  el.textContent = list
    .map(([cls, card]) => `.tile.${cls} { ${toDeclarations(card.style)} ${[].concat(card.css ?? []).join("\n")} }`)
    .join("\n");
  document.head.appendChild(el);
};

// card_FTM.json → "card-ftm": unique class from the file name.
const cardClass = (file) => "card-" + file.replace(/^card_?|\.json$/gi, "").toLowerCase();

// Google Fonts per card ("fonts" field, e.g. ["Fredoka:wght@600"]), deduplicated into one <link>.
const injectFonts = (list) => {
  const families = [...new Set(list.flatMap(([, card]) => card.fonts ?? []))];
  if (!families.length) return;
  const link = document.createElement("link");
  link.rel = "stylesheet";
  link.href = `https://fonts.googleapis.com/css2?${families.map((f) => `family=${f}`).join("&")}&display=swap`;
  document.head.appendChild(link);
};

// --- Previews (generic, not tied to a game) ---

const PREVIEWS = {
  // Dice (hover animation: initDice).
  dice: (p) =>
    `<div class="preview preview-dice" aria-hidden="true">` +
    p.dice.map((d) => `<div class="die" data-sides="${d.sides}">${d.value}</div>`).join("") +
    `</div>`,

  // Flippable cards. colors: the first entry with "max" >= value wins; the last may omit "max" (default).
  grid: (p) => {
    const colour = (v) => (p.colors.find((c) => c.max === undefined || v <= c.max) ?? {}).color;
    const cells = p.values
      .map(
        (v, i) =>
          `<span class="cell${(p.revealed ?? []).includes(i) ? " up" : ""}" style="--i:${i}">` +
          `<span class="cell-in"><span class="cell-back"></span>` +
          `<span class="cell-face" style="--c:${colour(v)}">${v}</span></span></span>`
      )
      .join("");
    return (
      `<div class="preview preview-grid" aria-hidden="true" style="grid-template-columns: repeat(${p.columns}, 1fr);` +
      ` grid-template-rows: repeat(${Math.ceil(p.values.length / p.columns)}, 1fr)">${cells}</div>`
    );
  },

  // Pixel mural: on hover, pixels vanish ring by ring from the edge (with some randomness).
  // map: rows of letters, colors: letter → color, "." = empty.
  mural: (p) => {
    const n = p.map.length;
    const px = p.map
      .flatMap((row, r) =>
        [...row].map((ch, c) => {
          if (ch === ".") return "<i></i>";
          const ring = Math.min(r, c, n - 1 - r, n - 1 - c);
          const delay = ring * 110 + Math.floor(Math.random() * 90);
          return `<i class="px" style="--c:${p.colors[ch]};--d:${delay}ms"></i>`;
        })
      )
      .join("");
    return (
      `<div class="preview preview-mural" aria-hidden="true">` +
      `<div class="mural-grid" style="grid-template-columns: repeat(${p.map[0].length}, 1fr)">${px}</div>` +
      `</div>`
    );
  },

  // Grid of colored districts (one letter per district, colors: letter → color); on hover the lanterns ([row, col]) light up one by one.
  regions: (p) => {
    const at = (r, c) => p.map[r]?.[c];
    const cells = p.map
      .flatMap((row, r) =>
        [...row].map((ch, c) => {
          const edges = [["t", r - 1, c], ["b", r + 1, c], ["l", r, c - 1], ["r", r, c + 1]].filter(([, rr, cc]) => at(rr, cc) !== undefined && at(rr, cc) !== ch).map(([e]) => e);
          const k = p.lanterns.findIndex(([lr, lc]) => lr === r && lc === c);
          return `<i class="${edges.join(" ")}" style="--c:${p.colors[ch]}">${k < 0 ? "" : `<b style="--d:${k * 180}ms"></b>`}</i>`;
        })
      )
      .join("");
    return (
      `<div class="preview preview-regions" aria-hidden="true">` +
      `<div class="regions-grid" style="grid-template-columns: repeat(${p.map[0].length}, 1fr)">${cells}</div>` +
      `</div>`
    );
  },

  // Falling-token board: moves are columns played in turn by players 1 and 2; the first `start` rest on the grid, the others drop on hover, then the `win` cells ([row, col], row 0 at the bottom) melt into one shape.
  drop: (p) => {
    const end = (p.moves.length - p.start) * 260;
    const at = ([r, c]) => [c * 10 + 5, (p.rows - 1 - r) * 10 + 5];
    const near = (a, b) => Math.abs(a[0] - b[0]) <= 1 && Math.abs(a[1] - b[1]) <= 1;
    const bridges = p.win.flatMap((a, k) => p.win.slice(k + 1).filter((b) => near(a, b)).map((b) => [at(a), at(b)]));
    // Blurring then sharpening the alpha makes the swelling blobs flow into each other, like the win in the game.
    const melt =
      `<svg class="drop-melt" viewBox="0 0 ${p.columns * 10} ${p.rows * 10}">` +
      `<filter id="drop-goo"><feGaussianBlur stdDeviation="1.5"/><feColorMatrix values="1 0 0 0 0 0 1 0 0 0 0 0 1 0 0 0 0 0 22 -9"/></filter>` +
      `<g filter="url(#drop-goo)">` +
      p.win.map((w) => `<circle cx="${at(w)[0]}" cy="${at(w)[1]}" r="4.2"/>`).join("") +
      bridges.map(([[x1, y1], [x2, y2]]) => `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/>`).join("") +
      `</g></svg>`;
    const height = new Array(p.columns).fill(0);
    const placed = new Map(p.moves.map((c, k) => [`${height[c]++},${c}`, k]));
    const cells = [];
    for (let r = p.rows - 1; r >= 0; r--) {
      for (let c = 0; c < p.columns; c++) {
        const k = placed.get(`${r},${c}`);
        if (k === undefined) { cells.push("<i></i>"); continue; }
        const win = p.win.some(([wr, wc]) => wr === r && wc === c);
        const cls = `p${(k % 2) + 1}${k >= p.start ? " late" : ""}${win ? " w" : ""}`;
        cells.push(`<i><b class="${cls}" style="--d:${Math.max(0, k - p.start) * 260}ms;--fall:${p.rows - r}"></b></i>`);
      }
    }
    return (
      `<div class="preview preview-drop" aria-hidden="true" style="--melt:${end + 250}ms">` +
      `<div class="drop-grid" style="grid-template-columns: repeat(${p.columns}, 1fr)">${cells.join("")}${melt}</div>` +
      `</div>`
    );
  },

  // Hidden-fleet board under a fog of short random codes: on hover the shots ([row, col]) land in turn, a hit if a ship covers the cell, and a ship whose cells are all hit shows its frame.
  // ships: [{ at: [row, col], length, down, name }]; texts: { miss, hit, sunk } written on the marks and before a sunk ship's name.
  probe: (p) => {
    const cells = (s) => Array.from({ length: s.length }, (_, k) => (s.down ? [s.at[0] + k, s.at[1]] : [s.at[0], s.at[1] + k]));
    const covers = (r, c) => p.ships.some((s) => cells(s).some(([sr, sc]) => sr === r && sc === c));
    const when = new Map(p.shots.map(([r, c], k) => [`${r},${c}`, k * 300]));
    const fog = () => Math.floor(Math.random() * 256).toString(16).toUpperCase().padStart(2, "0");
    const grid = [];
    for (let r = 0; r < p.size; r++) {
      for (let c = 0; c < p.size; c++) {
        const d = when.get(`${r},${c}`);
        const hit = covers(r, c);
        grid.push(`<i>${fog()}${d === undefined ? "" : `<b class="${hit ? "hit" : "miss"}" style="--d:${d}ms">${hit ? p.texts.hit : p.texts.miss}</b>`}</i>`);
      }
    }
    const frames = p.ships.map((s) => {
      const times = cells(s).map(([r, c]) => when.get(`${r},${c}`));
      if (times.some((d) => d === undefined)) return "";
      const area = `${s.at[0] + 1} / ${s.at[1] + 1} / span ${s.down ? s.length : 1} / span ${s.down ? 1 : s.length}`;
      return `<span class="probe-ship${s.down ? " down" : ""}" style="grid-area:${area};--d:${Math.max(...times) + 300}ms">${p.texts.sunk} ${tr(s.name)}</span>`;
    });
    return (
      `<div class="preview preview-probe" aria-hidden="true">` +
      `<div class="probe-grid" style="grid-template-columns: repeat(${p.size}, 1fr)">${grid.join("")}${frames.join("")}</div>` +
      `</div>`
    );
  },

  // Two medallions face off: on hover they bob to the three chant words, show their moves, the winner strikes and the stamp lands.
  // left, right: SVG drawings (inked with currentColor); winner: "left" | "right"; chant: three words; stamp: the verdict (colors in the JSON, --sd-*).
  showdown: (p) => {
    const side = (k) => `<span class="sd-side ${k} ${p.winner === k ? "win" : "lose"}"><span class="sd-face sd-hidden">?</span><span class="sd-face sd-shown">${p[k]}</span></span>`;
    return (
      `<div class="preview preview-showdown" aria-hidden="true"><div class="sd-ring">${side("left")}` +
      `<span class="sd-chant">${p.chant.map((w, k) => `<b style="--d:${k * 600}ms">${tr(w)}</b>`).join("")}</span>` +
      `${side("right")}</div><span class="sd-stamp">${tr(p.stamp)}</span></div>`
    );
  },

  // Switch-grid demo (initToggle). Full config passed via data-config; the HTML only has empty cells.
  toggle: (p) =>
    `<div class="preview preview-toggle" aria-hidden="true" data-config="${encodeURIComponent(JSON.stringify(p))}">` +
    `<div class="tg-grid" style="grid-template-columns: repeat(${p.columns}, 1fr)">` +
    Array.from({ length: p.columns * (p.rows ?? p.columns) }, () => `<span class="tg off"></span>`).join("") +
    `</div></div>`,
};

const REDUCED = matchMedia("(prefers-reduced-motion: reduce)");

// "dice" previews scramble on hover/focus, then land on a new roll. Off with reduced motion.
const initDice = () => {
  if (REDUCED.matches) return;
  document.querySelectorAll(".preview-dice").forEach((preview) => {
    const tile = preview.closest(".tile");
    const dice = [...preview.querySelectorAll(".die")];
    const roll = () => {
      let n = 0;
      const timer = setInterval(() => {
        dice.forEach((d) => (d.textContent = 1 + Math.floor(Math.random() * Number(d.dataset.sides))));
        if (++n > 8) clearInterval(timer);
      }, 70);
    };
    tile.addEventListener("mouseenter", roll);
    tile.addEventListener("focus", roll);
    tile.addEventListener("play", roll);
  });
};

const TOUCH = matchMedia("(hover: none)");

// Touch screens can't hover: the week's game plays its preview (.play, same effect as :hover) while it is
// in the middle of the screen, and replays the next time it scrolls back in. The carousel lights its own middle screen.
const initAutoplay = () => {
  if (!TOUCH.matches) return;
  const io = new IntersectionObserver((entries) => entries.forEach(({ target, isIntersecting }) => {
    target.classList.toggle("play", isIntersecting);
    if (isIntersecting) target.dispatchEvent(new Event("play"));
  }), { rootMargin: "-30% 0px -30% 0px" }); // the middle band of the screen
  document.querySelectorAll("#featured-slot .tile:has(.preview)").forEach((tile) => io.observe(tile));
};

// "toggle" previews loop a real game (a click flips a cell and its 4 neighbors), solve it, then
// switch theme. Config: columns, rows, presses (clicks that solve the grid),
// themes [{ on, off, onBg, offBg, boardBg, art }]. art: path of the game's own theme module
// (default export render(on, idx) returning SVG); on/off emojis are the fallback if it fails to load.
// Reduced motion: static start grid.
// The loop stops by itself when the card is redrawn.
const initToggle = () => {
  const still = REDUCED.matches;
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  document.querySelectorAll(".preview-toggle").forEach((preview) => {
    const cfg = JSON.parse(decodeURIComponent(preview.dataset.config));
    const cols = cfg.columns, rows = cfg.rows ?? cols;
    const cells = [...preview.querySelectorAll(".tg")];
    const themes = cfg.themes ?? [{}];
    const arts = themes.map((th) => th.art ? import(new URL(th.art, document.baseURI).href).then((m) => m.default.render, () => null) : Promise.resolve(null));
    const drawers = [];
    const state = new Array(cells.length).fill(0);
    let ti = 0;

    const press = (i) => {
      const r = Math.floor(i / cols), c = i % cols;
      [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]].forEach(([dr, dc]) => {
        const rr = r + dr, cc = c + dc;
        if (rr >= 0 && rr < rows && cc >= 0 && cc < cols) state[rr * cols + cc] ^= 1;
      });
    };
    const paint = () => {
      const th = themes[ti];
      preview.style.setProperty("--tg-on", th.onBg ?? "");
      preview.style.setProperty("--tg-off", th.offBg ?? "");
      preview.style.setProperty("--tg-board", th.boardBg ?? "");
      const draw = drawers[ti];
      cells.forEach((el, i) => {
        const on = !!state[i];
        const key = `${ti}:${on}`;
        if (el.dataset.key !== key) {
          const glyph = draw ? draw(on, i) : (on ? th.on : th.off) ?? "";
          el.classList.toggle("on", on);
          el.classList.toggle("off", !on);
          el.classList.toggle("art", !!draw);
          el.dataset.key = key;
          if (draw) el.innerHTML = glyph; else el.textContent = glyph;
          if (!still) el.animate([{ transform: "scale(.8)" }, { transform: "scale(1.1)" }, { transform: "scale(1)" }], { duration: 320 });
        }
      });
    };
    const scramble = () => { state.fill(0); cfg.presses.forEach(press); };
    const alive = () => preview.isConnected;

    scramble();
    Promise.all(arts).then((list) => { drawers.push(...list); paint(); });
    if (still) return;
    (async () => {
      while (alive()) {
        await wait(1300);
        for (const i of cfg.presses) {
          while (document.hidden && alive()) await wait(500);
          if (!alive()) return;
          press(i); paint();
          await wait(700);
        }
        await wait(1800);                    // solved: everyone is happy
        ti = (ti + 1) % themes.length;       // next theme, new grid
        scramble(); paint();
      }
    })();
  });
};

// --- Week's game ---

// Days are counted on the visitor's calendar, so the week changes on their Monday at midnight.
const DAY = 864e5;
const dayOf = (d) => Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY);
const parseDay = (s) => { const [y, m, d] = String(s).split("-").map(Number); return Math.floor(Date.UTC(y, m - 1, d) / DAY); };
// Day 0 (1 Jan 1970) was a Thursday: shifting by 3 makes every week start on a Monday.
const weekOf = (day) => Math.floor((day + 3) / 7);
// The draws start from this week, so everyone computes the same sequence.
const FIRST_WEEK = weekOf(parseDay("2026-12-07"));
const NEW_DAYS = 7;     // a new game is the week's game for its first 7 days...
const BADGE_DAYS = 30;  // ...and keeps its "New" sign for a month

const age = (card, day) => (card.added ? day - parseDay(card.added) : Infinity);
const isNew = (card, day) => age(card, day) >= 0 && age(card, day) < BADGE_DAYS;
// The newest game still in its first week on that day, if any
const newestOn = (day) =>
  entries.filter(([, c]) => age(c, day) >= 0 && age(c, day) < NEW_DAYS).sort(([, a], [, b]) => age(a, day) - age(b, day))[0];

// Same number for everyone in the same week, spread over [0, 1)
const draw = (week) => {
  let h = Math.imul(week ^ 0x9e3779b9, 0x85ebca6b);
  h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16;
  return (h >>> 0) / 2 ** 32;
};

// A new game takes the week; otherwise the week's draw, which never repeats last week's game nor a game that is new this week.
function weekGame(today = dayOf(new Date())) {
  let last = null;
  for (let w = FIRST_WEEK; w <= weekOf(today); w++) {
    const monday = w * 7 - 3;
    const avoid = new Set([last, newestOn(monday - 1)]);
    for (let d = monday; d < monday + 7; d++) avoid.add(newestOn(d));
    const pool = entries.filter((e) => !avoid.has(e));
    last = pool.length ? pool[Math.floor(draw(w) * pool.length)] : entries[0];
  }
  return newestOn(today) ?? last ?? entries[0];
}

// --- Cards ---

// Every card is a screen with the same anatomy: preview on top, title, one sentence, then the players and the game's own button.
// Each game brings its background, title, preview and button (card "style" and "css"); "New" and "Beta" signs hang on the frame.
const renderTile = ([cls, card], { featured = false, copy = false } = {}) => {
  const today = dayOf(new Date());
  const preview = card.preview && PREVIEWS[card.preview.type] ? PREVIEWS[card.preview.type](card.preview) : "";
  const signs = [
    isNew(card, today) && `<span class="sign">${t("sign.new")}</span>`,
    card.beta && `<span class="sign beta">${t("sign.beta")}</span>`,
  ].filter(Boolean);
  const text =
    `<h2>${tr(card.title)}</h2>` +
    (card.tagline ? `<p class="tagline">${tr(card.tagline)}</p>` : "") +
    `<div class="foot">${card.meta ? `<p class="meta">${tr(card.meta)}</p>` : ""}<span class="go">${tr(card.button) ?? "→"}</span></div>`;
  const body = featured ? `<div class="main">${text}</div>${preview}` : `${preview ? `<div class="stage">${preview}</div>` : ""}${text}`;
  return (
    `<div class="screen"${card.light ? ` style="--card-glow:${card.light[0]}"` : ""}>${signs.length ? `<div class="signs">${signs.join("")}</div>` : ""}` +
    `<a class="tile ${cls}${featured ? " featured" : ""}" href="${card.path}"${copy ? ` tabindex="-1"` : ""}>` +
    `<div class="body">${body}</div></a></div>`
  );
};

// A copy only fills the loop: hidden from screen readers and from the Tab key, the original is enough.
const renderCard = (entry, copy) =>
  `<li data-mode="${entry[1].mode}"${copy ? ` aria-hidden="true"` : ""}>${renderTile(entry, { copy })}</li>`;

// --- Filters (All / Solo / With friends) ---

// One button per mode present, with its game count.
function renderFilters(list) {
  const modes = ["all", "solo", "multi"].filter((m) => m === "all" || list.some(([, c]) => c.mode === m));
  const count = (m) => (m === "all" ? list.length : list.filter(([, c]) => c.mode === m).length);
  $("filters").innerHTML = modes.length > 2
    ? modes
        .map((m) => `<button type="button" data-filter="${m}" aria-pressed="${m === filter}">` +
          `${t(`filter.${m}`)} <span class="n">${count(m)}</span></button>`)
        .join("")
    : ""; // a single kind of game: no filter needed
}

// A filter switches the other screens off rather than removing them: the wall keeps its shape.
function applyFilter() {
  $("filters").querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.filter === filter)));
  catalog.querySelectorAll(":scope > li").forEach((li) => {
    const off = filter !== "all" && li.dataset.mode !== filter;
    li.classList.toggle("off", off);
    li.querySelector("a").tabIndex = off || li.hasAttribute("aria-hidden") ? -1 : 0;
  });
}

$("filters").addEventListener("click", (e) => {
  const button = e.target.closest("[data-filter]");
  if (!button || button.dataset.filter === filter) return;
  filter = button.dataset.filter;
  applyFilter();
});

// --- Carousel ---
// No native scroll: the carousel keeps a position x along a loop, and each screen is drawn where it falls on it, around the
// middle of the page (translateX). A screen only crosses from one end to the other out of sight, so nothing ever jumps.

let x = 0, target = 0, frame = 0, others = [];
const pitch = () => (catalog.firstElementChild?.offsetWidth ?? 300) + parseFloat(getComputedStyle(catalog).columnGap || 0);
// Where screen i falls on the loop, between half a loop to the left and half to the right of the middle
const offset = (i, at) => {
  const total = catalog.children.length * pitch();
  return ((((i * pitch() - at) % total) + total * 1.5) % total) - total / 2;
};

function place() {
  const p = pitch(), w = catalog.firstElementChild?.offsetWidth ?? 0, mid = catalog.clientWidth / 2;
  [...catalog.children].forEach((li, i) => {
    const d = offset(i, x);
    li.style.transform = `translateX(${mid + d - w / 2 - i * p}px)`;
    // on a touch screen the middle screen is lit and plays its preview, as a hover would
    if (TOUCH.matches) {
      const lit = Math.abs(d) < p / 2;
      const tile = li.querySelector(".tile");
      if (lit && !tile.classList.contains("play")) tile.dispatchEvent(new Event("play"));
      li.classList.toggle("lit", lit);
      tile.classList.toggle("play", lit);
    }
  });
}

// x glides toward target; a drag moves x directly, and every move ends on a screen
function glide() {
  frame = 0;
  x += (target - x) * (REDUCED.matches ? 1 : 0.14);
  if (Math.abs(target - x) < 0.5) x = target;
  place();
  if (x !== target) frame = requestAnimationFrame(glide);
}
const go = (to) => { target = to; if (!frame) frame = requestAnimationFrame(glide); };
const snap = (at) => go(Math.round(at / pitch()) * pitch());
const stop = () => { cancelAnimationFrame(frame); frame = 0; };
$("walk-prev").addEventListener("click", () => snap(target - pitch()));
$("walk-next").addEventListener("click", () => snap(target + pitch()));

// Drag with a finger or the mouse; a drag that moved is not a click on the card under it
let drag = null;
catalog.addEventListener("pointerdown", (e) => {
  if (e.button !== 0) return;
  stop();
  drag = { start: e.clientX, from: x, last: e.clientX, time: e.timeStamp, speed: 0, moved: false };
});
addEventListener("pointermove", (e) => {
  if (!drag) return;
  const dx = e.clientX - drag.start;
  if (!drag.moved && Math.abs(dx) > 6) { drag.moved = true; catalog.classList.add("dragging"); }
  if (!drag.moved) return;
  drag.speed = (e.clientX - drag.last) / Math.max(1, e.timeStamp - drag.time);
  drag.last = e.clientX; drag.time = e.timeStamp;
  x = target = drag.from - dx;
  place();
});
const release = () => {
  if (!drag) return;
  const moved = drag.moved;
  if (moved) {
    snap(x - drag.speed * 220); // a flick carries on a little before settling
    // the click that ends a mouse drag is swallowed; a finger drag sends none, so the guard is dropped right after
    const swallow = (e) => { e.preventDefault(); e.stopPropagation(); };
    catalog.addEventListener("click", swallow, { capture: true, once: true });
    setTimeout(() => { catalog.removeEventListener("click", swallow, true); catalog.classList.remove("dragging"); }, 60);
  }
  drag = null;
};
addEventListener("pointerup", release);
addEventListener("pointercancel", release);

// A trackpad's sideways swipe (or Shift + wheel) walks along, and settles on a screen once it stops
let wheelEnd = 0;
catalog.addEventListener("wheel", (e) => {
  const dx = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.shiftKey ? e.deltaY : 0;
  if (!dx) return;
  e.preventDefault();
  stop();
  x = target = x + dx;
  place();
  clearTimeout(wheelEnd);
  wheelEnd = setTimeout(() => snap(x), 140);
}, { passive: false });

// Tabbing onto a screen brings it to the middle
catalog.addEventListener("focusin", (e) => {
  const i = [...catalog.children].indexOf(e.target.closest("li"));
  if (i >= 0) go(x + offset(i, x));
});

// Enough copies of the list to fill the loop on this screen: one more pitch than the width on each side
const copiesNeeded = () => (others.length ? Math.max(1, Math.ceil((catalog.clientWidth + 2 * pitch()) / (others.length * pitch()))) : 1);
function fillRow() {
  catalog.innerHTML = others.map((e) => renderCard(e, false)).join("");
  const copies = copiesNeeded();
  for (let k = 1; k < copies; k++) catalog.insertAdjacentHTML("beforeend", others.map((e) => renderCard(e, true)).join(""));
  x = target = 0;
}
let resizing = 0;
addEventListener("resize", () => {
  clearTimeout(resizing);
  resizing = setTimeout(() => {
    if (copiesNeeded() * others.length !== catalog.children.length) render(); else place();
  }, 150);
});

// --- Page ---

// The wall slides slower than the page when scrolling down (vertical parallax only)
addEventListener("scroll", () => { if (!REDUCED.matches) document.documentElement.style.setProperty("--py", scrollY); }, { passive: true });

// The week's game sits on the wall above the carousel and lights the whole room in its colors.
function render() {
  const today = dayOf(new Date());
  const star = weekGame(today);
  others = entries.filter((e) => e !== star);
  $("eyebrow").textContent = t("hero.eyebrow", { n: entries.length });
  $("featured").hidden = !star;
  $("featured-label").textContent = t(star && age(star[1], today) < NEW_DAYS ? "featured.new" : "featured.label");
  $("featured-slot").innerHTML = star ? renderTile(star, { featured: true }) : "";
  const [glow, glow2] = star?.[1].light ?? [];
  if (glow) document.documentElement.style.setProperty("--glow", glow);
  if (glow2) document.documentElement.style.setProperty("--glow2", glow2);
  $("list-title").textContent = t(star ? "list.others" : "list.all");
  renderFilters(others);
  fillRow();
  applyFilter();
  initDice();
  initToggle();
  initAutoplay();
  place();
}

// --- Startup ---

async function main() {
  initLangSelect();
  // cards.json: { "cards": [...] } (a plain array still works); the week's game is computed, not listed.
  const list = await fetch("cards.json").then((r) => r.json());
  const files = Array.isArray(list) ? list : list.cards ?? [];
  const results = await Promise.all(files.map(async (file) => {
    try {
      const r = await fetch(encodeURI(file));
      if (!r.ok) throw new Error(r.status);
      return [cardClass(file), await r.json()];
    } catch (err) {
      console.error(`Fiche ignorée (${file}) :`, err);
      return null;
    }
  }));
  entries = results.filter(Boolean);
  injectFonts(entries);
  injectStyles(entries);
  await setLang(initialLang()); // translates the page and draws the cards
}

main().catch(async (err) => {
  console.error("Impossible de charger le catalogue des jeux :", err);
  if (!Object.keys(messages).length) [messages, fallback] = await Promise.all([loadLocale(lang), loadLocale(DEFAULT_LANG)]);
  catalog.innerHTML = `<li class="error">${t("error.load")}</li>`;
});
