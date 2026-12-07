// Fog of War UI: place the fleet, then fire at the enemy grid; the other side is played by the computer (locally) or by a friend (through the host).
import { FLEETS, KINDS, SIZES, shipCells, layoutProblem, fleetProblem, randomFleet } from "../game/rules.js";
import { startMatch, placeFleet, shoot, nextRound } from "../game/match.js";
import { viewFor } from "../game/view.js";
import { LEVELS, chooseShot } from "../game/bot.js";
import { loadTranslator, initialLocale, saveLocale, applyTexts, fillLangSelect } from "../i18n.js";
import { createHostSession, createGuestSession } from "../networking/game-session.js";
import { createRoomId, createRoomLink, getRoomIdFromLocation, isValidRoomCode, normalizeRoomCode } from "../networking/room.js";
import { cleanName } from "../networking/messages.js";
import { savedLevel, saveLevel, savedSize, saveSize, savedName, saveName, seatToken, soundOn, saveSound, musicOn, saveMusic, THEMES, savedTheme, saveTheme } from "./prefs.js";
import * as sound from "./sound.js";

const $ = (id) => document.getElementById(id);
const ME = 1;
const BOT = 2;
const BOT_PAUSE_MS = 750;
const END_PAUSE_MS = 500;
const MASK = "••••-••••";

let base = (key) => key;
let t = base;
let locale = initialLocale();
let theme = savedTheme();

// A theme tells its own story: "anime.ship.carrier" replaces "ship.carrier" when it exists, every other text stays shared.
function themedTranslator() {
  if (theme === THEMES[0]) return base;
  const f = (key, vars) => (base.has(`${theme}.${key}`) ? base(`${theme}.${key}`, vars) : base(key, vars));
  f.has = base.has;
  return f;
}
let level = savedLevel();
let size = savedSize();

let mode = null;
let network = null;
let session = null;
let roomCode = "";
let codeShown = false;
let hostGone = false;
let assignedTimer = 0;
// The last state the host sent: names, chosen size, and this player's own view of the match.
let online = null;
let shownMatchId = 0;
let lastFleet = null;

// The screens only ever read a view: viewFor(match, ME) against the computer, or the one the host sends online.
let match = null;
let view = null;
let fleet = [];
let held = null;
let hover = null;
let message = null;
let lastShot = null;
let flipping = false;
let thinking = false;
let ended = false;
// Bumped whenever a screen is left, so a computer shot or a pause still pending from it is dropped.
let epoch = 0;

const later = (ms, fn) => { const mine = epoch; setTimeout(() => { if (mine === epoch) fn(); }, ms); };
const letter = (c) => String.fromCharCode(65 + c);
const coord = (r, c) => `${letter(c)}${r + 1}`;
const kindName = (i) => t(`ship.${KINDS[size][i]}`);
const hitsOf = (shots) => new Set(shots.filter((s) => s.result !== "miss").map((s) => `${s.row},${s.col}`));
const isSunk = (ship, hits) => shipCells(ship).every(([r, c]) => hits.has(`${r},${c}`));

function showScreen(id) {
  for (const s of ["home", "room", "place", "battle"]) $(s).hidden = s !== id;
  renderBanner();
  $("place-quit").hidden = mode === "bot";
}

function goHome() {
  epoch++;
  clearTimeout(assignedTimer);
  session?.dispose();
  network?.disconnect();
  session = network = online = null;
  mode = null;
  shownMatchId = 0;
  match = view = held = lastFleet = null;
  size = savedSize();
  $("coin").hidden = true;
  if (location.hash) history.replaceState(null, "", location.pathname + location.search);
  showScreen("home");
  renderHome();
}

// ---- Boards ----

function buildBoard(el, n) {
  el.style.setProperty("--n", n);
  const html = ['<span class="corner"></span>'];
  for (let c = 0; c < n; c++) html.push(`<span class="label">${letter(c)}</span>`);
  for (let r = 0; r < n; r++) {
    html.push(`<span class="label">${r + 1}</span>`);
    for (let c = 0; c < n; c++) html.push(`<button type="button" class="cell" data-r="${r}" data-c="${c}" aria-label="${coord(r, c)}"></button>`);
  }
  el.innerHTML = html.join("");
}

// Classes are rebuilt from scratch at each render, so a board can never keep a mark from an older state.
function paint(el, n, marks) {
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      const extra = marks.get(`${r},${c}`);
      el.children[(r + 1) * (n + 1) + c + 1].className = extra ? `cell ${[...extra].join(" ")}` : "cell";
    }
  }
}

// Each program is drawn as one frame over its cells; the frame lets clicks through, so the cells stay the real buttons.
function frames(el, list) {
  el.querySelectorAll(".frame").forEach((f) => f.remove());
  el.insertAdjacentHTML("beforeend", list.map(({ s, i, cls = "" }) => {
    const label = t(`ship.${KINDS[size][i]}.short`);
    // --chars lets the CSS shrink a long name ("KILL " included) so it fits the frame's length.
    const chars = label.length + (cls === "sunk" && theme === "terminal" ? 5 : 0);
    return `<div class="frame ${s.horizontal ? "h" : "v"} ${cls}" style="grid-area:${s.row + 2} / ${s.col + 2} / span ${s.horizontal ? 1 : s.length} / span ${s.horizontal ? s.length : 1};--len:${s.length};--chars:${chars}"><span>${label}</span></div>`;
  }).join(""));
}

const hex = () => Math.floor(Math.random() * 256).toString(16).toUpperCase().padStart(2, "0");
const fogValue = () => (theme === "anime" ? `−${30 + Math.floor(Math.random() * 70)}` : hex());

function marker() {
  const marks = new Map();
  const add = (r, c, ...cls) => {
    if (!marks.has(`${r},${c}`)) marks.set(`${r},${c}`, new Set());
    for (const x of cls) if (x) marks.get(`${r},${c}`).add(x);
  };
  const ship = (s, ...cls) => shipCells(s).forEach(([r, c], j) =>
    add(r, c, "ship", s.horizontal ? "h" : "v", j === 0 && "first", j === s.length - 1 && "last", ...cls));
  return { marks, add, ship };
}

const cellOf = (e, boardId) => {
  const cell = document.elementFromPoint(e.clientX, e.clientY)?.closest(`#${boardId} .cell`);
  return cell ? [Number(cell.dataset.r), Number(cell.dataset.c)] : null;
};

// ---- Placing ----

function enterPlacing(previous = null) {
  fleet = previous ? previous.map((s) => ({ ...s })) : FLEETS[size].map(() => null);
  held = hover = null;
  showScreen("place");
  buildBoard($("place-board"), size);
  renderPlace();
}

function candidate() {
  const [r, c] = hover;
  const length = FLEETS[size][held.i];
  return held.horizontal ? { row: r, col: c - held.offset, length, horizontal: true } : { row: r - held.offset, col: c, length, horizontal: false };
}

const placed = () => fleet.filter(Boolean);
// Online, a fleet the host has accepted can no longer move while the other player is still placing.
const locked = () => mode !== "bot" && !!online?.view?.myFleet;
const seat = () => (mode === "guest" ? 2 : 1);
const foe = () => 3 - seat();
// Colors follow "me" and "the other player", not the seat, so each player sees themself in the same color.
const side = (p) => (p === seat() ? "me" : "foe");
const nameOf = (p) => (mode === "bot" ? t(p === ME ? "player.you" : "player.bot", { level: t(`level.${level}`) }) : online?.names[p] ?? "");

function pickUp(i, offset, e) {
  if (held) putBack();
  held = { i, offset, origin: fleet[i], horizontal: fleet[i] ? fleet[i].horizontal : true, down: true, moved: false, x: e.clientX, y: e.clientY };
  fleet[i] = null;
}

function putBack() {
  fleet[held.i] = held.origin;
  held = null;
}

function tryPlace(ship) {
  if (layoutProblem(size, [...placed(), ship])) return false;
  fleet[held.i] = ship;
  held = null;
  sound.place();
  return true;
}

function rotateHeld() {
  if (!held) return;
  held.horizontal = !held.horizontal;
  renderPlace();
}

function renderPlace() {
  if ($("place").hidden) return;
  const { marks, add, ship } = marker();
  placed().forEach((s) => ship(s));
  let problem = null;
  if (held && hover) {
    const cand = candidate();
    problem = layoutProblem(size, [...placed(), cand]);
    for (const [r, c] of shipCells(cand)) if (r >= 0 && c >= 0 && r < size && c < size) add(r, c, "preview", problem ? "bad" : "ok");
  }
  paint($("place-board"), size, marks);
  frames($("place-board"), fleet.map((s, i) => s && { s, i }).filter(Boolean));
  $("place-board").classList.toggle("holding", !!held);
  $("place-hint").textContent = problem ? t(`place.${problem}`) : t("place.hint");
  $("place-hint").classList.toggle("error", !!problem);
  $("dock").innerHTML = KINDS[size].map((kind, i) =>
    `<li><button type="button" class="dock-ship${fleet[i] ? " placed" : ""}${held?.i === i ? " held" : ""}" data-i="${i}">`
    + `<span class="squares">${"<i></i>".repeat(FLEETS[size][i])}</span><span>${t(`ship.${kind}`)}</span></button></li>`).join("");
  $("rotate").disabled = !held;
  $("ready").disabled = locked() || !!held || fleet.some((s) => !s) || !!fleetProblem(size, fleet);
  $("random").disabled = $("clear").disabled = locked();
  $("place").classList.toggle("locked", locked());
  const v = online?.view;
  $("place-status").textContent = mode === "bot" || !v ? "" : locked() ? t("place.waiting", { name: nameOf(foe()) }) : v.theyAreReady ? t("place.theyReady", { name: nameOf(foe()) }) : "";
}

function initPlacing() {
  const board = $("place-board");
  // A clicked cell would keep the focus, and pressing R then draws the keyboard focus ring on it.
  board.addEventListener("mousedown", (e) => e.preventDefault());
  board.addEventListener("pointerdown", (e) => {
    const cell = e.target.closest(".cell");
    if (!cell || e.button !== 0 || locked()) return;
    const r = Number(cell.dataset.r), c = Number(cell.dataset.c);
    e.preventDefault();
    if (held) { hover = [r, c]; return; }
    const i = fleet.findIndex((s) => s && shipCells(s).some(([sr, sc]) => sr === r && sc === c));
    if (i < 0) return;
    pickUp(i, fleet[i].horizontal ? c - fleet[i].col : r - fleet[i].row, e);
    hover = [r, c];
    renderPlace();
  });
  $("dock").addEventListener("pointerdown", (e) => {
    const b = e.target.closest("[data-i]");
    if (!b || e.button !== 0 || locked()) return;
    e.preventDefault();
    pickUp(Number(b.dataset.i), 0, e);
    hover = null;
    renderPlace();
  });
  document.addEventListener("pointermove", (e) => {
    if (!held) return;
    if (held.down && Math.hypot(e.clientX - held.x, e.clientY - held.y) > 6) held.moved = true;
    const next = cellOf(e, "place-board");
    if (String(next) === String(hover)) return;
    hover = next;
    renderPlace();
  });
  // Three cases: the end of a drag drops the ship (or sends it back), a click picks it up and keeps it in hand, and the next click places it.
  document.addEventListener("pointerup", (e) => {
    if (!held || e.button !== 0) return;
    if (held.down && !held.moved) {
      held.down = false;
    } else if (held.down) {
      if (!(hover && tryPlace(candidate()))) putBack();
    } else if (hover) {
      tryPlace(candidate());
    }
    renderPlace();
  });
  document.addEventListener("pointercancel", () => { if (held) { putBack(); renderPlace(); } });
  $("place").addEventListener("contextmenu", (e) => { if (held) { e.preventDefault(); rotateHeld(); } });
  document.addEventListener("keydown", (e) => {
    if ($("place").hidden || !held) return;
    if (e.key === "r" || e.key === "R") rotateHeld();
    if (e.key === "Escape") { putBack(); renderPlace(); }
  });
  $("rotate").addEventListener("click", rotateHeld);
  $("random").addEventListener("click", () => { held = null; fleet = randomFleet(size); renderPlace(); });
  $("clear").addEventListener("click", () => { held = null; fleet = FLEETS[size].map(() => null); renderPlace(); });
  $("ready").addEventListener("click", ready);
}

// ---- Battle ----

function ready() {
  if (locked() || fleetProblem(size, fleet)) return;
  if (mode !== "bot") return session?.request({ type: "place", ships: fleet });
  match = placeFleet(match, ME, fleet).match;
  match = placeFleet(match, BOT, randomFleet(size)).match;
  view = viewFor(match, ME);
  enterBattle();
}

// A game that was already over when we arrived (reconnection) shows its end at once, without the coin.
function enterBattle() {
  message = lastShot = null;
  thinking = false;
  ended = view.phase === "over";
  lastFleet = view.myFleet;
  showScreen("battle");
  buildBoard($("their-board"), size);
  // The fog: each unknown enemy cell shows a hex address (hidden by CSS once the cell is probed).
  $("their-board").querySelectorAll(".cell").forEach((c) => { c.textContent = fogValue(); });
  buildBoard($("my-board"), size);
  if (!ended) flipCoin(view.starter);
  renderBattle();
}

function flipCoin(starter) {
  flipping = true;
  const inner = $("coin-inner");
  inner.style.setProperty("--end", starter === seat() ? "1800deg" : "1980deg");
  inner.classList.remove("spin");
  void inner.offsetWidth; // restarts the animation
  inner.classList.add("spin");
  $("coin-result").textContent = "";
  $("coin-result").className = side(starter);
  $("coin").hidden = false;
  sound.toss();
  const text = starter === seat() ? t("coin.you") : mode === "bot" ? t("coin.bot") : t("coin.other", { name: nameOf(starter) });
  later(1700, () => { $("coin-result").textContent = text; sound.coinLand(); });
  later(2900, () => {
    $("coin").hidden = true;
    flipping = false;
    renderBattle();
    nextTurn();
  });
}

// Online only: the host sees the guest's seat empty, the guest has lost the host's peer.
const opponentAway = () => (mode === "guest" ? hostGone : mode === "host" && !!online && !online.guestHere);
const canShoot = () => !flipping && !thinking && !opponentAway() && view.phase === "battle" && view.turn === seat();

// Shown while placing or fighting; the room screen already lists who is there.
function renderBanner() {
  const away = opponentAway() && ($("room").hidden && $("home").hidden);
  $("banner").hidden = !away;
  if (away) $("banner").textContent = mode === "guest" ? t("net.hostLeft") : t("net.left", { name: online.names[2] ?? "" });
}

// Called once view already holds the shot, whoever fired it and however it arrived.
function noteShot(player, { row, col, result }) {
  lastShot = { player, row, col };
  const mine = player === seat();
  const shipIndex = mine ? view.myShots.at(-1).ship : view.myFleet.findIndex((s) => shipCells(s).some(([sr, sc]) => sr === row && sc === col));
  message = result === "miss" ? (mine ? { key: "shot.miss" } : null)
    : { key: mine ? (result === "sunk" ? "shot.sunk" : "shot.hit") : (result === "sunk" ? "shot.theirSunk" : "shot.theirHit"), ship: shipIndex };
  sound.probe(mine, result);
  if (view.phase === "over") {
    later(END_PAUSE_MS, () => { ended = true; renderBattle(); });
    // After the last KILL has sounded
    later(1300, () => (view.winner === seat() ? sound.win : sound.lose)());
  }
}

function fireAt(player, row, col) {
  const r = shoot(match, player, row, col);
  if (!r.ok) return;
  match = r.match;
  view = viewFor(match, ME);
  noteShot(player, { row, col, result: r.result });
  renderBattle();
  nextTurn();
}

function nextTurn() {
  if (mode !== "bot" || flipping || view.phase !== "battle" || view.turn !== BOT || thinking) return;
  thinking = true;
  renderBattle();
  later(BOT_PAUSE_MS, () => {
    thinking = false;
    const { row, col } = chooseShot(viewFor(match, BOT), level);
    fireAt(BOT, row, col);
  });
}

function renderBattle() {
  if (!view || $("battle").hidden || !view.myShots) return;
  const n = view.size;
  const shotMark = (s) => (s.result === "miss" ? "miss" : "hit");
  const isLast = (p, s) => lastShot?.player === p && lastShot.row === s.row && lastShot.col === s.col && "latest";

  const theirs = marker();
  const myHits = hitsOf(view.myShots);
  view.theirShips.forEach((s) => theirs.ship(s, isSunk(s, myHits) ? "sunk" : "afloat"));
  view.myShots.forEach((s) => theirs.add(s.row, s.col, shotMark(s), isLast(seat(), s)));
  paint($("their-board"), n, theirs.marks);
  // During the game theirShips lists only the sunk ships, in the order they sank; at the end, the whole fleet in order.
  const theirIdx = view.phase === "over" ? view.theirShips.map((_, i) => i) : view.myShots.filter((s) => s.result === "sunk").map((s) => s.ship);
  frames($("their-board"), view.theirShips.map((s, k) => ({ s, i: theirIdx[k], cls: isSunk(s, myHits) ? "sunk" : "afloat" })));
  $("their-board").classList.toggle("aim", canShoot());

  const mine = marker();
  const theirHits = hitsOf(view.theirShots);
  view.myFleet.forEach((s) => mine.ship(s, isSunk(s, theirHits) && "sunk"));
  view.theirShots.forEach((s) => mine.add(s.row, s.col, shotMark(s), isLast(foe(), s)));
  paint($("my-board"), n, mine.marks);
  frames($("my-board"), view.myFleet.map((s, i) => ({ s, i, cls: isSunk(s, theirHits) ? "sunk" : "" })));

  const sunkBy = (shots) => new Set(shots.filter((s) => s.result === "sunk").map((s) => s.ship));
  const fleetList = (sunk) => KINDS[n].map((kind, i) =>
    `<li class="${sunk.has(i) ? "sunk" : ""}"><span class="squares">${"<i></i>".repeat(FLEETS[n][i])}</span>${t(`ship.${kind}`)}</li>`).join("");
  $("their-fleet").innerHTML = fleetList(sunkBy(view.myShots));
  $("my-fleet").innerHTML = fleetList(sunkBy(view.theirShots));

  const playing = view.phase === "battle" && !flipping;
  $("players").innerHTML = [seat(), foe()].map((p) =>
    `<li class="player ${side(p)}${playing && view.turn === p ? " turn" : ""}"><span class="dot"></span><span>${nameOf(p)}</span>`
    + (mode !== "bot" && p === seat() ? `<span class="you">${t("room.you")}</span>` : "")
    + (view.round > 1 ? `<span class="score">${view.score[p] - (!ended && view.winner === p ? 1 : 0)}</span>` : "") + "</li>").join("");

  let status = "";
  if (ended) status = view.winner === seat() ? t("end.win") : mode === "bot" ? t("end.lose") : t("end.otherWins", { name: nameOf(view.winner) });
  else if (playing) status = view.turn === seat() ? t("turn.you") : mode === "bot" ? t("turn.bot") : t("turn.other", { name: nameOf(view.turn) });
  $("status").textContent = status;
  $("status").className = `status${ended ? ` ${side(view.winner)}` : playing ? ` ${side(view.turn)}` : ""}`;
  $("message").textContent = !ended && message ? t(message.key, { ship: message.ship >= 0 ? kindName(message.ship).toLocaleUpperCase(locale) : "" }) : "";
  $("end-actions").hidden = !ended || mode === "guest";
  $("end-wait").hidden = !ended || mode !== "guest";
  $("quit-row").hidden = mode === "bot";
}

// ---- Home ----

const sizeButtons = (chosen, locked = false) => SIZES.map((n) =>
  `<button type="button" class="size" data-size="${n}" aria-pressed="${n === chosen}"${locked ? " disabled" : ""}><strong>${t("size.label", { n })}</strong><span>${t(`size.${n}`)}</span></button>`).join("");

function renderHome() {
  $("levels").innerHTML = LEVELS.map((l) =>
    `<button type="button" class="level" data-level="${l}" aria-pressed="${l === level}"><strong>${t(`level.${l}`)}</strong><span>${t(`level.${l}.text`)}</span></button>`).join("");
  $("sizes").innerHTML = sizeButtons(size);
}

function startBot() {
  epoch++;
  saveLevel(level);
  saveSize(size);
  mode = "bot";
  match = startMatch(size);
  enterPlacing();
}

// ---- Online ----

// Trystero's connect() can hang if the relays are slow or blocked: cap the wait.
const withTimeout = (promise, ms = 12000) =>
  Promise.race([promise, new Promise((_, reject) => setTimeout(() => reject(new Error("timeout")), ms))]);

function onlineError(key) {
  $("online-error").textContent = key ? t(key) : "";
  $("online-error").hidden = !key;
}

function setConnecting(on) {
  $("create").disabled = on;
  $("online").querySelector("button[type=submit]").disabled = on;
  if (on) onlineError("online.connecting");
}

function readName() {
  const name = cleanName($("name").value, "");
  if (name) saveName(name);
  else onlineError("online.errorName");
  return name;
}

// Trystero comes from the esm.sh CDN: loading it only when going online keeps play against the computer working offline or when the CDN is blocked.
async function createNetwork() {
  const { TrysteroNetwork } = await import("../networking/trystero-network.js");
  return new TrysteroNetwork();
}

async function createRoom() {
  const name = readName();
  if (!name) return;
  setConnecting(true);
  try {
    const code = createRoomId();
    network = await createNetwork();
    await withTimeout(network.connect(code));
    enterRoom(code);
    mode = "host";
    session = createHostSession(network, { hostName: name, size, onState: showOnline });
    onlineError(null);
  } catch {
    network?.disconnect();
    onlineError("online.errorConnection");
  } finally {
    setConnecting(false);
  }
}

async function joinRoom(input) {
  const name = readName();
  if (!name) return;
  const code = normalizeRoomCode(input);
  if (!isValidRoomCode(code)) return onlineError("online.errorCode");
  setConnecting(true);
  try {
    network = await createNetwork();
    await withTimeout(network.connect(code));
    mode = "guest";
    session = createGuestSession(network, {
      name, seatToken: seatToken(code),
      onState: (state) => {
        if (hostGone) sound.join();
        hostGone = false;
        showOnline(state);
      },
      onAssigned: () => { clearTimeout(assignedTimer); enterRoom(code); onlineError(null); },
      onRefused: (reason) => { goHome(); onlineError(reason === "full" ? "online.errorFull" : "online.errorStarted"); },
      onHostLeft: () => { hostGone = true; sound.leave(); renderRoom(); renderBanner(); renderBattle(); },
    });
    assignedTimer = setTimeout(() => { goHome(); onlineError("online.errorNoHost"); }, 10000);
  } catch {
    network?.disconnect();
    onlineError("online.errorConnection");
  } finally {
    setConnecting(false);
  }
}

function enterRoom(code) {
  roomCode = code;
  codeShown = false;
  hostGone = false;
  history.replaceState(null, "", `#salle=${code}`);
  paintCode();
}

function paintCode() {
  $("room-code").textContent = codeShown ? roomCode : MASK;
  $("toggle-code").setAttribute("aria-pressed", String(codeShown));
}

// Online, the grid size always comes from the host; a new matchId or round means a fresh placing phase, and a new shot is found by comparing with the previous view.
function showOnline(state) {
  const before = online?.view;
  const sameMatch = state.matchId === shownMatchId;
  if (mode === "host" && online && online.guestHere !== state.guestHere) (state.guestHere ? sound.join : sound.leave)();
  online = state;
  renderBanner();
  size = state.size;
  shownMatchId = state.matchId;
  const v = state.view;
  if (!v) {
    epoch++;
    showScreen("room");
    renderRoom();
    return;
  }
  const fresh = !sameMatch || v.round !== before?.round;
  if (v.phase === "placing") {
    if (fresh || $("place").hidden) {
      epoch++;
      enterPlacing(v.myFleet ?? (sameMatch ? lastFleet : null));
    } else renderPlace();
    return;
  }
  const prev = view;
  view = v;
  if (fresh || $("battle").hidden) {
    epoch++;
    enterBattle();
    return;
  }
  if (v.myShots.length > prev.myShots.length) noteShot(seat(), v.myShots.at(-1));
  else if (v.theirShots.length > prev.theirShots.length) noteShot(foe(), v.theirShots.at(-1));
  renderBattle();
}

function renderRoom() {
  if (!online || $("room").hidden) return;
  const mySeat = mode === "guest" ? 2 : 1;
  const tag = (seat) => [seat === 1 ? t("room.host") : "", seat === mySeat ? t("room.you") : ""].filter(Boolean).join(", ");
  $("room-players").innerHTML = [1, 2].map((p) => online.names[p] && !(p === 2 && !online.guestHere)
    ? `<li class="player ${side(p)}"><span class="dot"></span><span>${online.names[p]}</span><span class="you">${tag(p)}</span></li>`
    : `<li class="player waiting">${t("room.waiting")}</li>`).join("");
  $("room-sizes").innerHTML = sizeButtons(online.size, mode !== "host");
  $("room-start").hidden = mode !== "host";
  $("room-start").disabled = !online.guestHere;
  $("room-hint").textContent = mode === "guest" ? t(hostGone ? "net.hostLeft" : "room.onlyHost") : "";
}

// ---- Setup ----

// Every screen is redrawn, so a change of language or theme shows at once.
function retranslate() {
  t = themedTranslator();
  applyTexts(t);
  fillThemeSelect();
  renderHome();
  renderRoom();
  renderPlace();
  renderBattle();
  renderBanner();
}

function fillThemeSelect() {
  $("theme").replaceChildren(...THEMES.map((id) => new Option(t(`theme.${id}`), id, false, id === theme)));
}

function applyTheme() {
  document.documentElement.dataset.theme = theme;
  sound.setStyle(theme);
  // The fog is drawn in the theme's own way: hex addresses or signal readings.
  $("their-board").querySelectorAll(".cell").forEach((c) => { c.textContent = fogValue(); });
}

async function init() {
  base = await loadTranslator(locale);
  t = themedTranslator();
  document.documentElement.lang = locale;
  applyTexts(t);
  fillThemeSelect();

  sound.initSound({ muted: !soundOn(), music: musicOn(), style: theme });
  applyTheme();
  $("theme").addEventListener("change", () => {
    theme = $("theme").value;
    saveTheme(theme);
    applyTheme();
    retranslate();
  });

  // Anime theme: the aimed cell's row and column light up (the reticle itself is CSS).
  const lines = (cell) => {
    $("their-board").querySelectorAll(".line").forEach((c) => c.classList.remove("line"));
    if (!cell) return;
    $("their-board").querySelectorAll(`.cell[data-r="${cell.dataset.r}"], .cell[data-c="${cell.dataset.c}"]`).forEach((c) => { if (c !== cell) c.classList.add("line"); });
  };
  $("their-board").addEventListener("pointerover", (e) => lines(e.target.closest(".cell")));
  $("their-board").addEventListener("pointerleave", () => lines(null));
  // Grid cells have their own probe and placing sounds
  document.addEventListener("click", (e) => { if (e.target.closest("button:not(.cell), summary")) sound.click(); });
  const soundBtn = $("toggle-sound");
  const paintSound = (on) => soundBtn.setAttribute("aria-pressed", String(on));
  paintSound(soundOn());
  soundBtn.addEventListener("click", () => {
    const on = soundBtn.getAttribute("aria-pressed") !== "true";
    paintSound(on);
    saveSound(on);
    sound.setMuted(!on);
  });
  $("music").checked = musicOn();
  $("music").addEventListener("change", () => {
    saveMusic($("music").checked);
    sound.setMusic($("music").checked);
  });

  // The fog drifts: a few enemy addresses change now and then (left still when the device asks for less motion).
  if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
    setInterval(() => {
      if ($("battle").hidden) return;
      const cells = $("their-board").querySelectorAll(".cell");
      for (let k = 0; k < 3; k++) { const c = cells[Math.floor(Math.random() * cells.length)]; if (c) c.textContent = fogValue(); }
    }, 220);
  }

  // <details> only closes from its own button; a tap anywhere else should close the ⚙ menu too.
  const settings = document.querySelector(".settings");
  document.addEventListener("click", (e) => { if (!settings.contains(e.target)) settings.open = false; });

  fillLangSelect($("lang"), locale);
  $("lang").addEventListener("change", async () => {
    locale = $("lang").value;
    saveLocale(locale);
    base = await loadTranslator(locale);
    document.documentElement.lang = locale;
    retranslate();
  });

  $("levels").addEventListener("click", (e) => {
    const b = e.target.closest("[data-level]");
    if (b) { level = b.dataset.level; renderHome(); }
  });
  $("sizes").addEventListener("click", (e) => {
    const b = e.target.closest("[data-size]");
    if (b) { size = Number(b.dataset.size); renderHome(); }
  });
  $("bot-start").addEventListener("click", startBot);

  $("name").value = savedName();
  $("create").addEventListener("click", createRoom);
  // An empty field joins the room of the invite link (#salle=...), if any; the code stays out of the field so it isn't shown on a stream.
  $("online").addEventListener("submit", (e) => {
    e.preventDefault();
    joinRoom($("code").value.trim() || getRoomIdFromLocation() || "");
  });
  $("toggle-code").addEventListener("click", () => { codeShown = !codeShown; paintCode(); });
  $("copy-code").addEventListener("click", () => navigator.clipboard.writeText(roomCode));
  $("copy-link").addEventListener("click", () => navigator.clipboard.writeText(createRoomLink(roomCode)));
  $("room-sizes").addEventListener("click", (e) => {
    const b = e.target.closest("[data-size]");
    if (!b || mode !== "host") return;
    saveSize(Number(b.dataset.size));
    session.request({ type: "size", size: Number(b.dataset.size) });
  });
  $("room-start").addEventListener("click", () => session?.request({ type: "start" }));
  $("room-quit").addEventListener("click", goHome);

  initPlacing();
  $("their-board").addEventListener("click", (e) => {
    const cell = e.target.closest(".cell");
    if (!cell || !canShoot() || cell.classList.contains("miss") || cell.classList.contains("hit")) return;
    const row = Number(cell.dataset.r), col = Number(cell.dataset.c);
    if (mode === "bot") fireAt(ME, row, col);
    else session?.request({ type: "shoot", row, col });
  });
  $("again").addEventListener("click", () => {
    if (mode !== "bot") return session?.request({ type: "next" });
    match = nextRound(match).match;
    enterPlacing(lastFleet);
  });
  $("stop").addEventListener("click", () => (mode === "bot" ? goHome() : session?.request({ type: "stop" })));
  $("battle-quit").addEventListener("click", goHome);
  $("place-quit").addEventListener("click", goHome);

  // A click on the name by mistake must not throw away a game, or the room of a friend.
  const closeAsk = () => { $("quit-ask").hidden = true; };
  $("brand").addEventListener("click", () => {
    if (!$("home").hidden) return;
    $("quit-text").textContent = t(mode === "bot" ? "quit.bot" : "quit.online");
    $("quit-ask").hidden = false;
    $("quit-no").focus();
  });
  $("quit-yes").addEventListener("click", () => { closeAsk(); goHome(); });
  $("quit-no").addEventListener("click", closeAsk);
  $("quit-ask").addEventListener("click", (e) => { if (e.target === e.currentTarget) closeAsk(); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeAsk(); });

  showScreen("home");
  renderHome();
}

init().catch((err) => console.error("Fog of War failed to start:", err));
