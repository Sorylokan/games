// Round Three UI: home, room, and the table (your duel + the bracket). Against the computer, the page builds the same view the host broadcasts, so drawing never depends on the mode.
import { createTournament, playMatch } from "../game/tournament.js";
import { ELEMENTS, randomElement } from "../game/rules.js";
import { loadTranslator, initialLocale, saveLocale, applyTexts, fillLangSelect } from "../i18n.js";
import { createHostSession, createGuestSession } from "../networking/game-session.js";
import { MODES, TIMERS } from "../networking/host-authority.js";
import { sealMove } from "../networking/seal.js";
import { createRoomId, createRoomLink, getRoomIdFromLocation, isValidRoomCode, normalizeRoomCode } from "../networking/room.js";
import { cleanName } from "../networking/messages.js";
import { THEMES, savedTheme, saveTheme, savedName, saveName, savedSetup, saveSetup, seatToken, soundOn, saveSound, musicOn, saveMusic } from "./prefs.js";
import { artFor, UNKNOWN, waitingFor } from "./art.js";
import * as sound from "./sound.js";

const $ = (id) => document.getElementById(id);
const MASK = "••••-••••";
// Reveal timing: one chant word per bob, a pause to read both moves, then the hit lands IMPACT_MS after the winner leaves.
const CHANT_MS = 650;
const SHOW_MS = 550;
const IMPACT_MS = 420;
const REDUCED = matchMedia("(prefers-reduced-motion: reduce)").matches;

let t = (key) => key;
let locale = initialLocale();
let theme = savedTheme();
let setup = savedSetup();

let mode = null; // "bot" | "host" | "guest"
let me = 1;
let network = null;
let session = null;
let roomCode = "";
let codeShown = false;
let hostGone = false;
let assignedTimer = 0;

let view = null;
let botId = 0;
// My choice for the round being played: kept until the host asks to open it.
let sealed = null;
let deadline = null;
// While the reveal plays, the screen keeps the score from before the round, so nothing is spoiled.
let anim = null;
let revealSeq = 0;
// For the sounds: how many players the room had, and the last clock second that ticked.
let lastHere = null;
let lastTick = "";

// ---- Reading the view ----

const tournament = () => view?.tournament;
const player = (id) => view.players.find((p) => p.id === id);
const nameOf = (id) => (mode === "bot" ? t(id === me ? "player.you" : "player.bot") : player(id)?.name ?? "?");
const isHere = (id) => mode === "bot" || player(id)?.here !== false;
const elementName = (e) => t(`theme.${theme}.e${e}`);
// A theme may tell its own story: the key "<theme>.<key>" replaces "<key>" when it exists.
const tt = (key, vars) => (t.has(`${theme}.${key}`) ? t(`${theme}.${key}`, vars) : t(key, vars));
// A text that only some themes have (the memo title, the badge strip…): empty elsewhere.
const themed = (key) => (t.has(`${theme}.${key}`) ? t(`${theme}.${key}`) : "");
const targetLabel = (target) => (target === null ? t("target.endless") : t("target.wins", { n: target }));
const timerLabel = (s) => (s ? t("timer.sec", { n: s }) : t("timer.none"));

// The last match I was in: the one I'm playing, waiting after, or lost.
function myMatch() {
  const tt = tournament();
  if (!tt) return null;
  for (let r = tt.rounds.length - 1; r >= 0; r--) {
    const i = tt.rounds[r].findIndex((m) => m.players.includes(me));
    if (i >= 0) return { r, i, m: tt.rounds[r][i], current: r === tt.rounds.length - 1 };
  }
  return null;
}
const liveOf = (mm) => (mm?.current ? view.live[mm.i] : undefined);
const keyOf = (mm) => `${view.tournamentId}:${mm.r}:${mm.i}:${mm.m.duel?.played}`;
const stillIn = (tt, r, m, p) => !tt.over && r === tt.rounds.length - 1 && !tt.out.includes(p) && (!m.done || m.winner === p);

function canChoose() {
  if (anim) return false;
  const mm = myMatch();
  const live = liveOf(mm);
  if (!live || live.phase !== "choose" || hostGone) return false;
  return !live.sealed[mm.m.players.indexOf(me)] && sealed?.key !== keyOf(mm);
}

// ---- Screens ----

function showScreen(id) {
  for (const s of ["home", "room", "table"]) $(s).hidden = s !== id;
}

function goHome() {
  clearTimeout(assignedTimer);
  session?.dispose();
  network?.disconnect();
  session = network = null;
  mode = null;
  view = null;
  sealed = deadline = anim = null;
  revealSeq++;
  hostGone = false;
  lastHere = null;
  if (location.hash) history.replaceState(null, "", location.pathname + location.search);
  showScreen("home");
  renderSetup();
}

const matchId = (mm) => `${view.tournamentId}:${mm.r}:${mm.i}`;

function show(next) {
  const before = view && myMatch();
  const prev = before?.m.duel ? { id: matchId(before), played: before.m.duel.played, score: before.m.duel.score } : null;
  const wasOver = view?.tournament?.over;
  view = next;
  if (!next.tournament) {
    showScreen("room");
    renderRoom();
    return;
  }
  showScreen("table");
  const mm = myMatch();
  const live = liveOf(mm);
  if (prev && mm?.m.duel && matchId(mm) === prev.id && mm.m.duel.played === prev.played + 1) startReveal(prev.score);
  else if (!mm || !prev || matchId(mm) !== prev.id) { revealSeq++; anim = null; $("ring").className = `ring ${verdictOf() && `strike ${verdictOf()}`}`; }
  deadline = live?.phase === "choose" && live.endsIn !== null ? { key: keyOf(mm), at: performance.now() + live.endsIn } : null;
  if (wasOver === false && next.tournament.over) fanfare();
  maybeOpen();
  render();
}

// The end of the duel or the tournament sounds once the last reveal is over.
function fanfare() {
  const mine = revealSeq;
  const wait = anim ? 3 * CHANT_MS + 60 + SHOW_MS + IMPACT_MS + 400 : 0;
  setTimeout(() => { if (mine === revealSeq) (tournament()?.champion === me ? sound.win : sound.lose)(); }, wait);
}

// ---- Actions ----

async function choose(e) {
  if (!canChoose()) return;
  sound.pick();
  const mm = myMatch();
  if (mode === "bot") {
    const moves = mm.m.players.map((p) => (p === me ? e : randomElement()));
    return showBot(playMatch(view.tournament, mm.i, moves).tournament);
  }
  const key = keyOf(mm);
  sealed = { key, move: e };
  render();
  const s = await sealMove(e);
  if (sealed?.key !== key) return;
  sealed = { key, ...s, opened: false };
  session?.request({ type: "seal", hash: s.hash });
}

// Once both choices are locked in, the host asks everyone to open theirs.
function maybeOpen() {
  const mm = myMatch();
  if (mode === "bot" || liveOf(mm)?.phase !== "reveal" || sealed?.key !== keyOf(mm) || !sealed.hash || sealed.opened) return;
  sealed.opened = true;
  session?.request({ type: "open", move: sealed.move, salt: sealed.salt });
}

function act(action) {
  if (mode !== "bot") return session?.request(action);
  if (action.type === "stop") return goHome();
  if (action.type === "again") startBot();
}

function showBot(tt) {
  show({
    settings: { mode: "duel", target: setup.botTarget, timer: 0 },
    tournamentId: botId,
    players: [{ id: 1, here: true }, { id: 2, here: true }],
    tournament: tt,
    live: tt.over ? {} : { 0: { phase: "choose", sealed: [false, false], endsIn: null } },
  });
}

function startBot() {
  mode = "bot";
  me = 1;
  botId++;
  sealed = null;
  showBot(createTournament([1, 2], setup.botTarget));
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

// Trystero comes from the esm.sh CDN: load it only when the player goes online, so the computer mode works offline.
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
    me = 1;
    const { mode: m, target, timer } = setup;
    session = createHostSession(network, { hostName: name, settings: { mode: m, target, timer }, onState: show });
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
    me = 0;
    session = createGuestSession(network, {
      name, seatToken: seatToken(code),
      onState: (state) => { hostGone = false; show(state); },
      onAssigned: (seat) => { clearTimeout(assignedTimer); me = seat; enterRoom(code); onlineError(null); if (view) show(view); },
      onRefused: () => { goHome(); onlineError("online.errorFull"); },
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
  history.replaceState(null, "", `#salle=${code}`);
  paintCode();
}

function paintCode() {
  $("room-code").textContent = codeShown ? roomCode : MASK;
  $("toggle-code").setAttribute("aria-pressed", String(codeShown));
}

// ---- Drawing ----

// A row of toggle buttons; `locked` greys out the values that can't be picked (or all of them, for a guest).
function segment(id, values, current, label, pick, locked = () => false) {
  const box = $(id);
  box.innerHTML = values.map((v, i) =>
    `<button type="button" data-i="${i}" aria-pressed="${v === current}"${locked(v) ? " disabled" : ""}>${label(v)}</button>`).join("");
  box.onclick = (e) => {
    const b = e.target.closest("[data-i]:not(:disabled)");
    if (b) pick(values[b.dataset.i]);
  };
}

function renderSetup() {
  segment("pick-bot-target", MODES.duel.targets, setup.botTarget, targetLabel, (v) => {
    setup.botTarget = v;
    saveSetup(setup);
    renderSetup();
  });
}

// The host sets the room up while players arrive; the choice is remembered for the next room.
function changeSettings(change) {
  const s = { ...view.settings, ...change };
  if (!MODES[s.mode].targets.includes(s.target)) s.target = MODES[s.mode].targets[0];
  Object.assign(setup, s);
  saveSetup(setup);
  act({ type: "settings", settings: { mode: s.mode, target: s.target, timer: s.timer } });
}

function renderRoom() {
  if (!view || $("room").hidden) return;
  const s = view.settings;
  const { min, max } = MODES[s.mode];
  const guest = mode !== "host";
  const tooMany = (m) => guest || view.players.length > MODES[m].max;
  segment("pick-mode", Object.keys(MODES), s.mode, (m) => t(`mode.${m}`), (m) => changeSettings({ mode: m }), tooMany);
  segment("pick-target", MODES[s.mode].targets, s.target, targetLabel, (v) => changeSettings({ target: v }), () => guest);
  segment("pick-timer", TIMERS, s.timer, timerLabel, (v) => changeSettings({ timer: v }), () => guest);
  $("settings-hint").textContent = guest ? t("room.onlyHostSettings") : tooMany("duel") && s.mode !== "duel" ? t("room.tooManyForDuel") : "";

  const tag = (id) => [id === 1 ? t("room.host") : "", id === me ? t("room.you") : ""].filter(Boolean).join(", ");
  const here = view.players.filter((p) => p.here);
  if (lastHere !== null && here.length !== lastHere) (here.length > lastHere ? sound.join : sound.leave)();
  lastHere = here.length;
  $("room-count").textContent = t("room.players", { n: here.length, max });
  $("room-players").innerHTML = here.map((p) => `<li class="player"><span>${p.name}</span><span class="tag">${tag(p.id)}</span></li>`).join("")
    + (here.length < max ? `<li class="player waiting">${t("room.waiting")}</li>` : "");
  $("room-start").hidden = mode !== "host";
  $("room-start").disabled = here.length < min;
  $("room-hint").textContent = mode === "guest" ? (hostGone ? t("net.hostLeft") : t("room.onlyHost"))
    : here.length < min ? t("room.needs", { n: min }) : "";
}

// The reveal: both medallions bob to the chant, then the moves land and the verdict is stamped.
function startReveal(score) {
  const mine = ++revealSeq;
  const ring = $("ring");
  ring.className = "ring";
  void ring.offsetWidth; // restarts the animation
  if (REDUCED) {
    anim = null;
    ring.className = `ring hit strike ${verdictOf()}`;
    sound.hit(verdictOf());
    return;
  }
  anim = { score, phase: "bob" };
  ring.classList.add("bob");
  const at = (ms, fn) => setTimeout(() => { if (mine === revealSeq) fn(); }, ms);
  const shown = 3 * CHANT_MS + 60;
  // Each word restarts the "beat" class, so a theme can animate every word as it lands.
  [0, 1, 2].forEach((k) => at(k * CHANT_MS, () => {
    const chant = $("chant");
    chant.textContent = t(`theme.${theme}.chant${k}`);
    chant.classList.remove("beat");
    void chant.offsetWidth;
    chant.classList.add("beat");
    sound.chant(k);
  }));
  at(shown, () => {
    $("chant").textContent = "";
    anim.phase = "show";
    sound.reveal();
    ring.className = "ring hit";
    render();
  });
  // The winner crosses the ring to hit the loser (a tie: both meet in the middle); --reach is how far it has to go.
  at(shown + SHOW_MS, () => {
    const [a, b] = [...ring.querySelectorAll(".medal")].map((el) => el.getBoundingClientRect());
    ring.style.setProperty("--reach", `${b.left - a.left - a.width * 0.8}px`);
    ring.classList.add("strike", verdictOf());
  });
  at(shown + SHOW_MS + IMPACT_MS, () => {
    sound.hit(verdictOf());
    anim = null;
    render();
  });
}

function verdictOf() {
  const mm = myMatch();
  const last = mm?.m.duel?.last;
  if (!last) return "";
  return last.side === null ? "tie" : last.side === mm.m.players.indexOf(me) ? "win" : "lose";
}

const art = (e) => (e === null ? UNKNOWN : artFor(theme, e));
const roundTitle = (r, total) => (total - r === 1 ? t("bracket.final") : total - r === 2 ? t("bracket.semi") : t("bracket.round", { n: r + 1 }));
const roundsTotal = (tt) => Math.log2(tt.rounds[0].length * 2);

// The score of my running match is held back while its reveal plays.
const scoreOf = (m) => (anim && m === myMatch()?.m ? anim.score : m.duel?.score);

function render() {
  const tour = tournament();
  if (!tour || $("table").hidden) return;
  const mm = myMatch();
  const live = liveOf(mm);
  const m = mm?.m;
  const pos = m ? m.players.indexOf(me) : -1;
  const opp = m ? m.players[1 - pos] : null;
  const score = m?.duel ? scoreOf(m) : null;
  const mine = (s) => s[pos], theirs = (s) => s[1 - pos];

  // Billing: the mode, the stage of the tournament, and what it takes to win a duel.
  const s = view.settings;
  $("billing-left").innerHTML = mode === "bot" ? t("poster.bot")
    : s.mode === "duel" ? t("mode.duel")
    : `${t("mode.cup")} · <b>${roundTitle(mm ? mm.r : tour.rounds.length - 1, roundsTotal(tour))}</b>`;
  $("billing-right").textContent = targetLabel(s.target);
  $("poster-title").textContent = themed("poster.title");
  $("poster-title").hidden = !themed("poster.title");
  $("clock-label").textContent = tt("poster.clock");
  $("bracket-title").textContent = tt("bracket.title");
  $("rules-title").textContent = tt("rules.title");

  // Corners: me in red, my opponent in blue.
  const corner = (side, p, sc) => `<div class="corner ${side}"><small>${tt(`poster.${side}`)}</small>`
    + `<span class="name">${p === null ? t("bracket.bye") : nameOf(p)}</span><span class="score">${sc ?? ""}</span></div>`;
  $("corners").innerHTML = m ? corner("me", me, score && mine(score)) + `<span class="vs">${t("ui.vs")}</span>` + corner("foe", opp, score && theirs(score)) : "";
  const played = m?.duel?.played ?? 0;
  $("round-no").textContent = m?.duel ? t("poster.round", { n: Math.max(1, m.done || anim ? played : played + 1) }) : "";
  const point = s.target !== null && m?.duel && !m.done && score ? [mine(score), theirs(score)].map((v) => v === s.target - 1) : [false, false];
  $("matchpoint").textContent = point[0] && point[1] ? tt("poster.matchPointBoth") : point[0] ? tt("poster.matchPointYou") : point[1] ? tt("poster.matchPointFoe") : "";

  // The ring: the last round of my duel, from my side.
  $("ring").hidden = !m?.duel;
  const last = anim?.phase === "bob" ? null : m?.duel?.last;
  $("medal-me").innerHTML = last ? art(last.moves[pos]) : waitingFor(theme);
  $("medal-foe").innerHTML = last ? art(last.moves[1 - pos]) : waitingFor(theme);
  $("label-me").textContent = last ? (last.moves[pos] === null ? t("reveal.none") : elementName(last.moves[pos])) : "";
  $("label-foe").textContent = last ? (last.moves[1 - pos] === null ? t("reveal.none") : elementName(last.moves[1 - pos])) : "";
  // Read by some themes' CSS: the pane title of each fighter, its badge strip, what a knocked-out pane says.
  for (const [side, p] of [["me", me], ["foe", opp]]) {
    $(`fighter-${side}`).dataset.who = p === null || p === undefined ? "" : nameOf(p);
    $(`fighter-${side}`).dataset.down = themed("poster.down");
    $(`medal-${side}`).dataset.tag = themed("poster.badge");
  }
  const verdict = !last ? "" : last.side === null ? "tie" : last.side === pos ? "win" : "lose";
  for (const [sel, won] of [[".fighter.me", "win"], [".fighter.foe", "lose"]]) {
    const f = document.querySelector(sel);
    f.classList.toggle("winner", verdict === won);
    f.classList.toggle("loser", verdict !== "" && verdict !== "tie" && verdict !== won);
  }
  $("stamp").className = `stamp ${verdict}`;
  $("stamp").textContent = verdict ? tt(`reveal.${verdict}`) : "";
  $("stamp").hidden = !verdict;

  $("status").textContent = statusText(tour, mm, live);

  const choosing = canChoose();
  const picked = sealed && mm && sealed.key === keyOf(mm) ? sealed.move : null;
  $("hands").innerHTML = ELEMENTS.map((e) =>
    `<button type="button" class="hand" data-e="${e}" aria-pressed="${e === picked}" aria-keyshortcuts="${e + 1}"${choosing ? "" : " disabled"}>`
    + `${art(e)}<span class="hand-name">${elementName(e)}</span><kbd aria-hidden="true">${e + 1}</kbd></button>`).join("");
  $("hands").hidden = !live;
  renderClock();

  const host = mode === "host" || mode === "bot";
  $("end-actions").hidden = !host || (!tour.over && s.target !== null);
  $("again").hidden = !tour.over;
  $("end-wait").hidden = mode !== "guest" || !tour.over;
  $("quit-row").hidden = mode === "bot";

  // Who's away: the host may forfeit them.
  const oppAway = opp !== null && live && !isHere(opp);
  $("banner").hidden = !(mode === "guest" && hostGone) && !oppAway;
  $("banner").innerHTML = mode === "guest" && hostGone ? t("net.hostLeft")
    : oppAway ? t("net.away", { name: nameOf(opp) }) + (mode === "host" ? ` <button type="button" class="small" data-forfeit="${opp}">${t("bracket.forfeit")}</button>` : "") : "";

  $("bracket-card").hidden = s.mode !== "cup";
  if (s.mode === "cup") renderBracket(tour);
  $("rules").innerHTML = [0, 1, 2].map((e) => `<li><span class="rule-art">${art(e)}</span><span><b class="rule-name">${elementName(e)}</b>${t(`theme.${theme}.beat${e}`)}</span></li>`).join("");
}

function statusText(tour, mm, live) {
  if (anim) return t("status.reveal");
  if (tour.over) {
    if (tour.champion === null) return t("end.nobody");
    const duel = view.settings.mode === "duel";
    if (tour.champion === me) return tt(duel ? "end.youDuel" : "end.youCup");
    return tt(duel ? "end.otherDuel" : "end.otherCup", { name: nameOf(tour.champion) });
  }
  if (!mm) return t("status.nextOne");
  const { m } = mm;
  if (live) {
    if (live.phase === "reveal") return t("status.reveal");
    return canChoose() ? tt("status.choose") : t("status.waiting", { name: nameOf(m.players.find((p) => p !== me)) });
  }
  if (m.winner !== me) return tt("status.out");
  if (m.players.includes(null)) return t("status.bye");
  return tt("status.wonDuel");
}

function renderClock() {
  const mm = myMatch();
  const left = deadline && mm && deadline.key === keyOf(mm) && canChoose() ? deadline.at - performance.now() : null;
  $("clock").hidden = left === null;
  if (left === null) return;
  const total = view.settings.timer * 1000;
  const shown = Math.min(total, Math.max(0, left));
  $("clock-left").textContent = t("ui.clock", { n: Math.ceil(shown / 1000) });
  $("clock-bar").style.setProperty("--left", `${(shown / total) * 100}%`);
  $("clock").classList.toggle("urgent", shown <= 3000);
  const second = `${deadline.key}:${Math.ceil(shown / 1000)}`;
  if (shown > 0 && shown <= 3000 && second !== lastTick) sound.clockTick();
  lastTick = second;
}

// The fight card: every round, the next one with the winners known so far, and the rest to come.
function renderBracket(tour) {
  const total = roundsTotal(tour);
  const cur = tour.rounds.length - 1;
  let html = "";
  for (let r = 0; r < total; r++) {
    let matches = tour.rounds[r];
    if (!matches) {
      const above = r === cur + 1 ? tour.rounds[cur] : null;
      matches = Array.from({ length: 2 ** (total - r - 1) }, (_, j) => ({
        players: [0, 1].map((k) => (above?.[2 * j + k].done ? above[2 * j + k].winner : undefined)), duel: null, done: false, future: true,
      }));
    }
    html += `<h3 class="bout-round">${roundTitle(r, total)}</h3>${matches.map((m, i) => boutHtml(tour, m, r, i)).join("")}`;
  }
  $("bracket").innerHTML = html;
}

function boutHtml(tour, m, r, i) {
  const live = !m.future && r === tour.rounds.length - 1 ? view.live[i] : undefined;
  const sc = scoreOf(m);
  const side = (p, k) => {
    if (p === undefined) return `<span class="tbd">${t("bracket.tbd")}</span>`;
    if (p === null) return `<span class="tbd">${t("bracket.bye")}</span>`;
    const cls = [m.done && m.winner === p ? "win" : "", m.done && m.winner !== p ? "lose" : "", p === me ? "me" : "", isHere(p) ? "" : "away"].filter(Boolean).join(" ");
    const extra = (live?.sealed[k] ? `<i class="ready" title="${t("bracket.ready")}"></i>` : "")
      + (mode === "host" && !m.future && !isHere(p) && stillIn(tour, r, m, p) ? `<button type="button" class="small" data-forfeit="${p}">${t("bracket.forfeit")}</button>` : "");
    const who = `<span class="who">${nameOf(p)}</span>`;
    return `<span class="${cls}">${k ? extra + who : who + extra}</span>`;
  };
  const mid = sc ? `${sc[0]}–${sc[1]}` : m.future ? t("ui.vs") : "—";
  return `<div class="bout${live ? " live" : ""}">${side(m.players[0], 0)}<span class="x">${mid}</span>${side(m.players[1], 1)}</div>`;
}

// ---- Setup ----

function initTheme() {
  const select = $("theme");
  select.innerHTML = THEMES.map((k) => `<option value="${k}" data-i18n="theme.${k}"></option>`).join("");
  select.value = theme;
  applyTheme();
  select.addEventListener("change", () => {
    theme = select.value;
    saveTheme(theme);
    applyTheme();
    render();
  });
}

// The browser bar takes the page colour of the theme (--bg in each theme's CSS).
function applyTheme() {
  document.documentElement.dataset.theme = theme;
  sound.setStyle(theme);
  const bg = getComputedStyle(document.documentElement).getPropertyValue("--bg").trim();
  document.querySelector('meta[name="theme-color"]').content = bg;
}

function initSoundButtons() {
  const toggle = (id, on, save, apply) => {
    const btn = $(id);
    btn.setAttribute("aria-pressed", String(on));
    btn.addEventListener("click", () => {
      const next = btn.getAttribute("aria-pressed") !== "true";
      btn.setAttribute("aria-pressed", String(next));
      save(next);
      apply(next);
    });
  };
  toggle("toggle-sound", soundOn(), saveSound, (on) => sound.setMuted(!on));
  toggle("toggle-music", musicOn(), saveMusic, sound.setMusic);
  // The moves have their own "locked in" sound.
  document.addEventListener("click", (e) => { if (e.target.closest("button:not(.hand), summary")) sound.click(); });
}

async function init() {
  t = await loadTranslator(locale);
  document.documentElement.lang = locale;
  sound.initSound({ muted: !soundOn(), music: musicOn(), style: theme });
  initTheme();
  applyTexts(t);
  initSoundButtons();

  // <details> only closes from its own button; a tap anywhere else should close the settings menu too.
  const settings = document.querySelector(".settings");
  document.addEventListener("click", (e) => { if (!settings.contains(e.target)) settings.open = false; });

  fillLangSelect($("lang"), locale);
  $("lang").addEventListener("change", async () => {
    locale = $("lang").value;
    saveLocale(locale);
    t = await loadTranslator(locale);
    document.documentElement.lang = locale;
    applyTexts(t);
    renderSetup();
    renderRoom();
    render();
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
  // A copy gives a short sign that it worked, read aloud through the hint.
  const copy = (btn, text) => navigator.clipboard.writeText(text).then(() => {
    btn.classList.add("copied");
    $("settings-hint").textContent = t("room.copied");
    setTimeout(() => { btn.classList.remove("copied"); renderRoom(); }, 1500);
  });
  $("copy-code").addEventListener("click", (e) => copy(e.currentTarget, roomCode));
  $("copy-link").addEventListener("click", (e) => copy(e.currentTarget, createRoomLink(roomCode)));
  $("room-start").addEventListener("click", () => act({ type: "start" }));
  $("room-quit").addEventListener("click", goHome);
  $("table-quit").addEventListener("click", goHome);
  $("again").addEventListener("click", () => act({ type: "again" }));
  $("stop").addEventListener("click", () => act({ type: "stop" }));

  $("hands").addEventListener("click", (e) => {
    const b = e.target.closest("[data-e]");
    if (b) choose(Number(b.dataset.e));
  });
  document.addEventListener("click", (e) => {
    const b = e.target.closest("[data-forfeit]");
    if (b && mode === "host") act({ type: "forfeit", player: Number(b.dataset.forfeit) });
  });
  setInterval(() => { if (view?.tournament) renderClock(); }, 250);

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
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") closeAsk();
    // 1, 2, 3 play the three moves, unless the player is typing somewhere.
    const typing = e.target.closest?.("input, select, textarea");
    if (["1", "2", "3"].includes(e.key) && !typing && !e.ctrlKey && !e.metaKey && !e.altKey && !$("table").hidden && $("quit-ask").hidden) {
      choose(Number(e.key) - 1);
    }
  });

  // The code of an invite link stays in the address and out of the field, so it isn't shown on a stream.
  showScreen("home");
  renderSetup();
}

init().catch((err) => console.error("Round Three failed to start:", err));
