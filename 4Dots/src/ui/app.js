// 4dots UI: one table screen; the other side of the grid is played by the computer (locally) or by a friend (through the host).
import { ROWS, COLS, cellIndex, coinFlip, isOver, landingRow } from "../game/rules.js";
import { startMatch, playMove, nextRound } from "../game/match.js";
import { LEVELS, chooseMove } from "../game/bot.js";
import { loadTranslator, initialLocale, saveLocale, applyTexts, fillLangSelect } from "../i18n.js";
import { createHostSession, createGuestSession } from "../networking/game-session.js";
import { createRoomId, createRoomLink, getRoomIdFromLocation, isValidRoomCode, normalizeRoomCode } from "../networking/room.js";
import { cleanName } from "../networking/messages.js";
import { initTheme, theme, initSymbols, savedLevel, saveLevel, savedName, saveName, seatToken, soundOn, saveSound, musicOn, saveMusic } from "./prefs.js";
import * as sound from "./sound.js";

const $ = (id) => document.getElementById(id);
const boardEl = $("board");

const BOT = 2;
const SYMBOLS = { 1: "M12 2.5 21 12l-9 9.5L3 12z", 2: "M12 2.5l2.9 6.1 6.6.8-4.9 4.6 1.3 6.6L12 17.3l-5.9 3.3 1.3-6.6-4.9-4.6 6.6-.8z" };
const BOT_PAUSE_MS = 650;
const END_PAUSE_MS = 600;
const MASK = "••••-••••";

let t = (key) => key;
let locale = initialLocale();
let level = savedLevel();

let mode = null;
let mySeat = 1;
let network = null;
let session = null;
let roomCode = "";
let codeShown = false;
let hostGone = false;
let assignedTimer = 0;

// Bot mode builds the same state the host sends, so drawing never depends on the mode.
let view = null;
let ended = false;
let flipping = false;
let thinking = false;
let shownMatchId = 0;
// Bumped whenever a screen is left, so a computer move or a pause still pending from it is dropped.
let epoch = 0;

const later = (ms, fn) => { const mine = epoch; setTimeout(() => { if (mine === epoch) fn(); }, ms); };
const tokenHtml = (p) => `<span class="token p${p}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${SYMBOLS[p]}"/></svg></span>`;
const game = () => view?.match?.game;
const other = (seat) => 3 - seat;

// Blurring then sharpening the alpha makes shapes that come close flow into each other, like drops of liquid.
const GOO = '<filter id="goo"><feGaussianBlur stdDeviation="9"/><feColorMatrix values="1 0 0 0 0 0 1 0 0 0 0 0 1 0 0 0 0 0 22 -9"/></filter>';
const CELL = 60;

// A ring melts into a hollow capsule: the same shape is melted again, thinner, in the background color.
function meltSvg(line, winner) {
  const at = (i) => [(i % COLS) * CELL + CELL / 2, (ROWS - 1 - Math.floor(i / COLS)) * CELL + CELL / 2];
  const near = (a, b) => Math.abs(Math.floor(a / COLS) - Math.floor(b / COLS)) <= 1 && Math.abs((a % COLS) - (b % COLS)) <= 1;
  const pairs = line.flatMap((a, k) => line.slice(k + 1).filter((b) => near(a, b)).map((b) => [at(a), at(b)]));
  const layer = (r, w, color) => `<g filter="url(#goo)" style="fill:${color};stroke:${color}">`
    + line.map((i) => `<circle class="blob" cx="${at(i)[0]}" cy="${at(i)[1]}" r="${r}"/>`).join("")
    + pairs.map(([[x1, y1], [x2, y2]]) => `<line class="bridge" style="--w:${w}px" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/>`).join("")
    + "</g>";
  const color = `var(--p${winner})`;
  const marks = line.map((i) => `<path transform="translate(${at(i)[0] - 11} ${at(i)[1] - 11}) scale(.92)" d="${SYMBOLS[winner]}"/>`).join("");
  return `<svg class="melt" viewBox="0 0 ${COLS * CELL} ${ROWS * CELL}" aria-hidden="true"><defs>${GOO}</defs>`
    + `<g class="shape" style="--c:${color}">${layer(24, 26, color)}</g>${winner === 2 && theme().ring ? layer(15, 6, "var(--bg)") : ""}`
    + `<g class="marks p${winner}">${marks}</g></svg>`;
}

// ---- Screens ----

function showScreen(id) {
  for (const s of ["home", "room", "table"]) $(s).hidden = s !== id;
}

function goHome() {
  epoch++;
  clearTimeout(assignedTimer);
  session?.dispose();
  network?.disconnect();
  session = network = null;
  mode = null;
  view = null;
  $("coin").hidden = true;
  if (location.hash) history.replaceState(null, "", location.pathname + location.search);
  showScreen("home");
  renderLevels();
}

function show(next) {
  const prev = view;
  view = next;
  const m = next.match;
  if (!m) {
    if (mode === "host" && prev && prev.guestHere !== next.guestHere) (next.guestHere ? sound.join : sound.leave)();
    epoch++;
    ended = false;
    $("coin").hidden = true;
    flipping = false;
    showScreen("room");
    renderRoom();
    return;
  }
  showScreen("table");
  const old = prev?.match;
  const sameGame = old && prev.matchId === next.matchId && old.round === m.round;
  let dropped = -1;
  if (sameGame && m.game.moves.length === old.game.moves.length + 1) {
    const col = m.game.moves.at(-1);
    dropped = cellIndex(landingRow(old.game.board, col), col);
  }
  if (!sameGame) ended = isOver(m.game); // a game that was already over when we arrived (reconnection) shows its end at once
  else if (isOver(m.game) && !isOver(old.game)) {
    later(END_PAUSE_MS, () => {
      if (view.matchId !== next.matchId || view.match?.round !== m.round) return;
      ended = true;
      render();
      const { winner } = m.game;
      if (!winner) sound.draw();
      else if (winner === mySeat) sound.win();
      else sound.lose();
    });
  }
  if (mode === "host" && prev && prev.guestHere !== next.guestHere) (next.guestHere ? sound.join : sound.leave)();
  if (next.matchId !== shownMatchId) {
    shownMatchId = next.matchId;
    flipCoin(m.game.starter);
  }
  render(dropped);
  if (mode === "bot" && !flipping && !isOver(m.game) && m.game.turn === BOT) botTurn();
}

function flipCoin(starter) {
  flipping = true;
  const inner = $("coin-inner");
  inner.style.setProperty("--end", starter === 1 ? "1800deg" : "1980deg");
  inner.classList.remove("spin");
  void inner.offsetWidth; // restarts the animation
  inner.classList.add("spin");
  $("coin-result").textContent = "";
  $("coin-result").className = `p${starter}`;
  $("coin").hidden = false;
  sound.toss();
  const text = starter === mySeat ? t("coin.you") : mode === "bot" ? t("coin.bot") : t("coin.other", { name: view.names[starter] });
  later(1700, () => { $("coin-result").textContent = text; sound.coinLand(); });
  later(2900, () => {
    $("coin").hidden = true;
    flipping = false;
    render();
    if (mode === "bot" && game().turn === BOT) botTurn();
  });
}

// ---- Actions ----

function act(action) {
  if (mode !== "bot") return session?.request(action);
  if (action.type === "stop") return goHome();
  const r = action.type === "play" ? playMove(view.match, game().turn, action.col) : nextRound(view.match);
  if (r.ok) show({ ...view, match: r.match });
}

function botTurn() {
  if (thinking) return;
  thinking = true;
  render();
  later(BOT_PAUSE_MS, () => {
    thinking = false;
    act({ type: "play", col: chooseMove(game(), level) });
  });
}

function startBot() {
  epoch++;
  saveLevel(level);
  mode = "bot";
  mySeat = 1;
  thinking = false;
  show({ names: {}, guestHere: true, match: startMatch(coinFlip()), matchId: shownMatchId + 1 });
}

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

// Trystero comes from the esm.sh CDN: load it only when the player goes online,
// so local and computer play still work offline or when the CDN is blocked.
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
    mySeat = 1;
    session = createHostSession(network, { hostName: name, onState: show });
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
    mySeat = 2;
    session = createGuestSession(network, {
      name, seatToken: seatToken(code),
      onState: (state) => {
        if (hostGone) sound.join();
        hostGone = false;
        show(state);
      },
      onAssigned: () => { clearTimeout(assignedTimer); enterRoom(code); onlineError(null); },
      onRefused: (reason) => { goHome(); onlineError(reason === "full" ? "online.errorFull" : "online.errorStarted"); },
      onHostLeft: () => { hostGone = true; sound.leave(); render(); renderRoom(); },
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

// ---- Drawing ----

function buildBoard() {
  boardEl.innerHTML = "";
  for (let c = 0; c < COLS; c++) {
    const col = document.createElement("button");
    col.type = "button";
    col.className = "col";
    col.dataset.col = c;
    for (let r = 0; r < ROWS; r++) col.insertAdjacentHTML("beforeend", '<span class="cell"></span>');
    boardEl.append(col);
  }
}

const nameOf = (seat) => (mode === "bot" ? t(seat === 1 ? "player.you" : "player.bot", { level: t(`level.${level}`) }) : view.names[seat] ?? "");
const opponentAway = () => mode === "guest" ? hostGone : mode === "host" && !view.guestHere;
const canPlay = () => !flipping && !thinking && !opponentAway() && !isOver(game()) && game().turn === mySeat;

function render(dropped = -1) {
  const g = game();
  if (!g || $("table").hidden) return;
  const yourTurn = canPlay();
  for (const colEl of boardEl.querySelectorAll(".col")) {
    const c = Number(colEl.dataset.col), next = landingRow(g.board, c);
    colEl.setAttribute("aria-label", t("ui.column", { n: c + 1 }));
    colEl.setAttribute("aria-disabled", String(!yourTurn || next < 0));
    for (let r = 0; r < ROWS; r++) {
      const cell = colEl.children[r], i = cellIndex(r, c), p = g.board[i];
      cell.classList.toggle("next", r === next);
      if (cell.dataset.p !== String(p)) {
        cell.dataset.p = p;
        cell.innerHTML = p ? tokenHtml(p) : "";
      }
      const token = cell.firstElementChild;
      if (!token) continue;
      if (i === dropped) {
        token.style.setProperty("--fall", ROWS - r);
        token.classList.add("drop");
        later(140 + (ROWS - r) * 55, () => sound.drop(p)); // when the falling token lands, same timing as the CSS drop
      }
      token.classList.toggle("win", ended && g.line.includes(i));
    }
  }
  boardEl.classList.toggle("my-turn", yourTurn);
  boardEl.classList.toggle("me-p2", mySeat === 2);
  boardEl.classList.toggle("over", ended && g.winner !== 0);
  const melts = ended && g.winner !== 0 && theme().melt;
  boardEl.classList.toggle("melting", melts);
  const melt = boardEl.querySelector(".melt");
  if (melts && !melt) boardEl.insertAdjacentHTML("beforeend", meltSvg(g.line, g.winner));
  if (!melts && melt) melt.remove();

  const away = opponentAway();
  $("banner").hidden = !away;
  if (away) $("banner").textContent = mode === "guest" ? t("net.hostLeft") : t("net.left", { name: view.names[2] });
  renderSide();
}

function renderSide() {
  const { game: g, round, score } = view.match;
  // The point of a game that just ended is shown with its end, not while the last token is still falling.
  const shownScore = (p) => score[p] - (!ended && g.winner === p ? 1 : 0);
  $("players").innerHTML = [1, 2].map((p) =>
    `<li class="player p${p}${!isOver(g) && g.turn === p ? " turn" : ""}">${tokenHtml(p)}<span>${nameOf(p)}</span>`
    + (mode !== "bot" && p === mySeat ? `<span class="you">${t("room.you")}</span>` : "")
    + (round > 1 ? `<span class="score">${shownScore(p)}</span>` : "") + "</li>").join("");
  let status = "", color = 0;
  if (ended) {
    color = g.winner;
    status = g.draw ? t("end.draw") : g.winner === mySeat ? t("end.win") : mode === "bot" ? t("end.lose") : t("end.otherWins", { name: nameOf(g.winner) });
  } else if (!isOver(g)) {
    color = g.turn;
    status = g.turn === mySeat ? t("turn.you") : mode === "bot" ? t("turn.bot") : t("turn.other", { name: nameOf(g.turn) });
  }
  $("status").textContent = status;
  $("status").className = color ? `status p${color}` : "status";
  $("end-actions").hidden = !ended || mode === "guest";
  $("end-wait").hidden = !ended || mode !== "guest";
  $("quit-row").hidden = mode === "bot";
}

function renderRoom() {
  if (!view || $("room").hidden) return;
  const tag = (seat) => [seat === 1 ? t("room.host") : "", seat === mySeat ? t("room.you") : ""].filter(Boolean).join(", ");
  $("room-players").innerHTML = [1, 2].map((p) => view.names[p] && !(p === 2 && !view.guestHere)
    ? `<li class="player p${p}">${tokenHtml(p)}<span>${view.names[p]}</span><span class="you">${tag(p)}</span></li>`
    : `<li class="player waiting">${t("room.waiting")}</li>`).join("");
  $("room-start").hidden = mode !== "host";
  $("room-start").disabled = !view.guestHere;
  $("room-hint").textContent = mode === "guest" ? (hostGone ? t("net.hostLeft") : t("room.onlyHost")) : "";
}

function renderLevels() {
  $("levels").innerHTML = LEVELS.map((l) =>
    `<button type="button" class="level" data-level="${l}" aria-pressed="${l === level}"><strong>${t(`level.${l}`)}</strong><span>${t(`level.${l}.text`)}</span></button>`).join("");
}

// ---- Setup ----

async function init() {
  t = await loadTranslator(locale);
  document.documentElement.lang = locale;
  applyTexts(t);
  initSymbols($("symbols"));
  initTheme($("theme"), () => {
    sound.setStyle(document.documentElement.dataset.theme);
    boardEl.querySelector(".melt")?.remove(); // the melted shape is redrawn in the new theme, or not at all
    applyTexts(t);
    render();
  });
  applyTexts(t);
  sound.initSound({ muted: !soundOn(), music: musicOn(), theme: document.documentElement.dataset.theme });

  // <details> only closes from its own button; a tap anywhere else should close the ⚙ menu too.
  const settings = document.querySelector(".settings");
  document.addEventListener("click", (e) => { if (!settings.contains(e.target)) settings.open = false; });

  fillLangSelect($("lang"), locale);
  $("lang").addEventListener("change", async () => {
    locale = $("lang").value;
    saveLocale(locale);
    t = await loadTranslator(locale);
    document.documentElement.lang = locale;
    applyTexts(t);
    renderLevels();
    renderRoom();
    render();
  });

  $("levels").addEventListener("click", (e) => {
    const b = e.target.closest("[data-level]");
    if (!b) return;
    level = b.dataset.level;
    renderLevels();
  });
  $("bot-start").addEventListener("click", startBot);

  $("name").value = savedName();
  $("create").addEventListener("click", createRoom);
  // An empty field joins the room of the invite link (#salle=...), if any.
  $("online").addEventListener("submit", (e) => {
    e.preventDefault();
    joinRoom($("code").value.trim() || getRoomIdFromLocation() || "");
  });

  $("toggle-code").addEventListener("click", () => { codeShown = !codeShown; paintCode(); });
  $("copy-code").addEventListener("click", () => navigator.clipboard.writeText(roomCode));
  $("copy-link").addEventListener("click", () => navigator.clipboard.writeText(createRoomLink(roomCode)));
  $("room-start").addEventListener("click", () => act({ type: "start" }));
  $("room-quit").addEventListener("click", goHome);
  $("table-quit").addEventListener("click", goHome);

  buildBoard();
  boardEl.addEventListener("click", (e) => {
    const col = e.target.closest(".col");
    if (!col || !canPlay()) return;
    if (landingRow(game().board, Number(col.dataset.col)) < 0) sound.full();
    else act({ type: "play", col: Number(col.dataset.col) });
  });
  document.addEventListener("click", (e) => { if (e.target.closest("button:not(.col)")) sound.click(); });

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
  $("again").addEventListener("click", () => act({ type: "next" }));
  $("stop").addEventListener("click", () => act({ type: "stop" }));

  // The code of an invite link stays in the address and out of the field, so it isn't shown on a stream.
  showScreen("home");
  renderLevels();
}

init().catch((err) => console.error("4dots failed to start:", err));
