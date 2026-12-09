// The host's browser is the referee: it alone seats the players, runs the tournament and keeps the clock. Choices arrive sealed (seal.js), so even the host can't see a move before its own is locked in.
import { createTournament, currentRound, playMatch, forfeit, roundOver, nextRound, matchOf } from "../game/tournament.js";
import { isElement, randomElement } from "../game/rules.js";
import { checkSeal } from "./seal.js";
import { MESSAGE_TYPES, cleanName } from "./messages.js";

// target = wins needed to take a duel; null = endless duel, stopped by the host.
export const MODES = Object.freeze({
  duel: { min: 2, max: 2, targets: [2, null] },
  cup: { min: 3, max: 12, targets: [1, 2, 3] },
});
export const TIMERS = [0, 5, 10, 20];

// Opening a sealed choice is automatic and instant: a player who hasn't within this time (reloaded page, or cheating) loses the round.
export const REVEAL_MS = 10000;
// Every screen shows how a round ended before the next round of the bracket starts.
export const NEXT_ROUND_MS = 5500;
// The clock of the next duel round only starts once the previous reveal has been shown.
export const GRACE_MS = 3500;
const HOST = 1;

const realClock = { now: () => Date.now(), set: (fn, ms) => setTimeout(fn, ms), clear: (id) => clearTimeout(id) };

export const validSettings = (s) =>
  Boolean(MODES[s?.mode]) && MODES[s.mode].targets.includes(s.target) && TIMERS.includes(s.timer);

export class HostAuthority {
  #transport;
  #random;
  #clock;
  #onState;
  #settings;
  #players;
  #tournament = null;
  #tournamentId = 0;
  // Per match of the current round still being played: its sealed choices, the opened ones, and its clock.
  #live = new Map();
  #nextTimer = null;

  constructor({ transport, hostName, settings, random = Math.random, clock = realClock, onState = () => {} }) {
    if (!validSettings(settings)) throw new RangeError("Invalid room settings.");
    this.#transport = transport;
    this.#random = random;
    this.#clock = clock;
    this.#onState = onState;
    this.#settings = { mode: settings.mode, target: settings.target, timer: settings.timer };
    this.#players = [{ id: HOST, name: cleanName(hostName, "Host"), peer: null, token: null }];
  }

  get state() {
    const now = this.#clock.now();
    const round = this.#tournament ? currentRound(this.#tournament) : [];
    return {
      settings: { ...this.#settings },
      tournamentId: this.#tournamentId,
      players: this.#players.map(({ id, name, peer }) => ({ id, name, here: id === HOST || peer !== null })),
      tournament: this.#tournament,
      live: Object.fromEntries([...this.#live].map(([i, l]) => [i, {
        phase: l.phase,
        sealed: round[i].players.map((p) => p in l.seals),
        endsIn: l.deadline === null ? null : Math.max(0, l.deadline - now),
      }])),
    };
  }

  broadcast() {
    const state = this.state;
    this.#transport.sendPublic({ type: MESSAGE_TYPES.STATE_UPDATE, state });
    this.#onState(state);
  }

  dispose() {
    this.#clearTimers();
  }

  #refuse(peerId, reason) {
    this.#transport.sendPrivate(peerId, { type: MESSAGE_TYPES.ROOM_REFUSED, reason });
    return null;
  }

  #inBracket(id) {
    return Boolean(this.#tournament?.rounds[0].some((m) => m.players.includes(id)));
  }

  // The seat token gives a player their seat back after a reload, with a new peerId. Newcomers during a tournament wait for the next one.
  assignPeer(peerId, name, seatToken = null) {
    if (!peerId) return null;
    let player = this.#players.find((p) => p.peer === peerId);
    if (player) return player.id;
    player = seatToken ? this.#players.find((p) => p.id !== HOST && p.token === seatToken) : null;
    if (player) {
      player.peer = peerId;
    } else {
      if (this.#players.length >= MODES[this.#settings.mode].max) return this.#refuse(peerId, "full");
      let id = HOST + 1;
      while (this.#players.some((p) => p.id === id)) id++;
      player = { id, name: cleanName(name, "Player"), peer: peerId, token: seatToken };
      this.#players.push(player);
    }
    this.#transport.sendPrivate(peerId, { type: MESSAGE_TYPES.PLAYER_ASSIGNED, seat: player.id });
    this.broadcast();
    return player.id;
  }

  // A player of the running tournament keeps their seat, so they can come back; anyone else frees it.
  releasePeer(peerId) {
    const player = this.#players.find((p) => p.id !== HOST && p.peer === peerId);
    if (!player) return;
    player.peer = null;
    if (!this.#inBracket(player.id)) this.#players = this.#players.filter((p) => p !== player);
    this.broadcast();
  }

  // peerId is null for the host's own requests. "open" checks a hash, so it answers with a promise.
  handleRequest(action, peerId = null) {
    const player = peerId === null ? this.#players[0] : this.#players.find((p) => p.id !== HOST && p.peer === peerId);
    if (!player) return { ok: false, reason: "unknownPeer" };
    if (action?.type === "seal") return this.#seal(player.id, action.hash);
    if (action?.type === "open") return this.#open(player.id, action.move, action.salt);
    if (player.id !== HOST) return { ok: false, reason: "hostOnly" };
    let r;
    if (action?.type === "start") r = this.#start();
    else if (action?.type === "again") r = this.#again();
    else if (action?.type === "stop") r = this.#stop();
    else if (action?.type === "forfeit") r = this.#forfeit(action.player);
    else if (action?.type === "settings") r = this.#changeSettings(action.settings);
    else r = { ok: false, reason: "unknownAction" };
    if (r.ok) this.broadcast();
    return r;
  }

  #hereIds() {
    return this.#players.filter((p) => p.id === HOST || p.peer !== null).map((p) => p.id);
  }

  #dropAbsent() {
    this.#players = this.#players.filter((p) => p.id === HOST || p.peer !== null);
  }

  // Settings only change in the room, and never to a mode too small for the players already there.
  #changeSettings(s) {
    if (this.#tournament) return { ok: false, reason: "started" };
    if (!validSettings(s)) return { ok: false, reason: "badSettings" };
    if (this.#players.length > MODES[s.mode].max) return { ok: false, reason: "tooMany" };
    this.#settings = { mode: s.mode, target: s.target, timer: s.timer };
    return { ok: true };
  }

  #start() {
    if (this.#tournament) return { ok: false, reason: "started" };
    if (this.#hereIds().length < MODES[this.#settings.mode].min) return { ok: false, reason: "notEnough" };
    this.#begin();
    return { ok: true };
  }

  // A new tournament with whoever is here now, newcomers included; back to the room if there aren't enough.
  #again() {
    if (!this.#tournament?.over) return { ok: false, reason: "notOver" };
    this.#clearTimers();
    this.#tournament = null;
    this.#dropAbsent();
    if (this.#hereIds().length >= MODES[this.#settings.mode].min) this.#begin();
    return { ok: true };
  }

  #stop() {
    this.#clearTimers();
    this.#tournament = null;
    this.#dropAbsent();
    return { ok: true };
  }

  #forfeit(id) {
    if (!this.#tournament) return { ok: false, reason: "noTournament" };
    const index = matchOf(this.#tournament, id);
    const r = forfeit(this.#tournament, id);
    if (!r.ok) return r;
    this.#tournament = r.tournament;
    if (index >= 0) this.#closeLive(index);
    this.#checkRound();
    return { ok: true };
  }

  #begin() {
    this.#tournament = createTournament(this.#hereIds(), this.#settings.target, this.#random);
    this.#tournamentId++;
    this.#startRound();
  }

  #startRound() {
    this.#live.clear();
    currentRound(this.#tournament).forEach((m, i) => { if (!m.done) this.#openLive(i); });
    this.#checkRound();
  }

  // When every match of the round is done, the next round starts after a pause (or the tournament is over).
  #checkRound() {
    const t = this.#tournament;
    if (!t || t.over || !roundOver(t) || this.#nextTimer !== null) return;
    this.#nextTimer = this.#clock.set(() => {
      this.#nextTimer = null;
      if (this.#tournament !== t) return;
      this.#tournament = nextRound(t).tournament;
      this.#startRound();
      this.broadcast();
    }, NEXT_ROUND_MS);
  }

  #openLive(index, delay = 0) {
    const live = { phase: "choose", seals: {}, opened: {}, deadline: null, timer: null };
    if (this.#settings.timer) {
      const ms = delay + this.#settings.timer * 1000;
      live.deadline = this.#clock.now() + ms;
      live.timer = this.#clock.set(() => this.#chooseTimeout(index, live), ms);
    }
    this.#live.set(index, live);
  }

  #closeLive(index) {
    const live = this.#live.get(index);
    if (live && live.timer !== null) this.#clock.clear(live.timer);
    this.#live.delete(index);
  }

  #clearTimers() {
    for (const index of [...this.#live.keys()]) this.#closeLive(index);
    if (this.#nextTimer !== null) this.#clock.clear(this.#nextTimer);
    this.#nextTimer = null;
  }

  // Time's up: whoever hasn't chosen gets a random move, already open.
  #chooseTimeout(index, live) {
    if (this.#live.get(index) !== live) return;
    for (const p of currentRound(this.#tournament)[index].players) {
      if (p in live.seals) continue;
      live.seals[p] = "forced";
      live.opened[p] = randomElement(this.#random);
    }
    this.#afterChoice(index);
    this.broadcast();
  }

  #afterChoice(index) {
    const live = this.#live.get(index);
    const { players } = currentRound(this.#tournament)[index];
    if (!players.every((p) => p in live.seals)) return;
    if (players.every((p) => p in live.opened)) return this.#resolve(index);
    if (live.timer !== null) this.#clock.clear(live.timer);
    live.phase = "reveal";
    live.deadline = this.#clock.now() + REVEAL_MS;
    live.timer = this.#clock.set(() => {
      if (this.#live.get(index) !== live) return;
      this.#resolve(index);
      this.broadcast();
    }, REVEAL_MS);
  }

  #resolve(index) {
    const live = this.#live.get(index);
    this.#closeLive(index);
    const m = currentRound(this.#tournament)[index];
    const moves = m.players.map((p) => (p in live.opened ? live.opened[p] : null));
    this.#tournament = playMatch(this.#tournament, index, moves).tournament;
    if (!currentRound(this.#tournament)[index].done) this.#openLive(index, GRACE_MS);
    this.#checkRound();
  }

  #seal(id, hash) {
    const index = this.#tournament ? matchOf(this.#tournament, id) : -1;
    const live = this.#live.get(index);
    if (!live || live.phase !== "choose" || id in live.seals || typeof hash !== "string") return { ok: false, reason: "cannotSeal" };
    live.seals[id] = hash;
    this.#afterChoice(index);
    this.broadcast();
    return { ok: true };
  }

  async #open(id, move, salt) {
    const index = this.#tournament ? matchOf(this.#tournament, id) : -1;
    const live = this.#live.get(index);
    if (!live || live.phase !== "reveal" || !(id in live.seals) || id in live.opened || !isElement(move)) return { ok: false, reason: "cannotOpen" };
    const valid = await checkSeal(live.seals[id], move, salt);
    // The round may have ended (reveal clock, forfeit) while the hash was being checked.
    if (this.#live.get(index) !== live || id in live.opened) return { ok: false, reason: "cannotOpen" };
    if (!valid) return { ok: false, reason: "badSeal" };
    live.opened[id] = move;
    this.#afterChoice(index);
    this.broadcast();
    return { ok: true };
  }
}
