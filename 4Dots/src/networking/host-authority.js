// The host's browser is the only one that runs the rules and flips the coin; the guest only sends requests. The host is seat 1, the guest seat 2.
import { coinFlip } from "../game/rules.js";
import { startMatch, playMove, nextRound } from "../game/match.js";
import { MESSAGE_TYPES, cleanName } from "./messages.js";

export class HostAuthority {
  #transport;
  #random;
  #onState;
  #names;
  #guestPeer = null;
  #guestToken = null;
  #match = null;
  // Bumped at each new match, so both screens know when to show the coin flip.
  #matchId = 0;

  constructor({ transport, hostName, random = Math.random, onState = () => {} }) {
    this.#transport = transport;
    this.#random = random;
    this.#onState = onState;
    this.#names = { 1: cleanName(hostName, "Host"), 2: null };
  }

  get state() {
    return { names: { ...this.#names }, guestHere: this.#guestPeer !== null, match: this.#match, matchId: this.#matchId };
  }

  broadcast() {
    const state = this.state;
    this.#transport.sendPublic({ type: MESSAGE_TYPES.STATE_UPDATE, state });
    this.#onState(state);
  }

  #refuse(peerId, reason) {
    this.#transport.sendPrivate(peerId, { type: MESSAGE_TYPES.ROOM_REFUSED, reason });
    return null;
  }

  #forgetGuest() {
    this.#names[2] = null;
    this.#guestToken = null;
  }

  // The seat token lets the guest take their seat back after a reload, with a new peerId.
  assignPeer(peerId, name, seatToken = null) {
    if (!peerId) return null;
    if (peerId === this.#guestPeer) return 2;
    const returning = Boolean(seatToken) && seatToken === this.#guestToken;
    if (!returning) {
      if (this.#guestPeer !== null) return this.#refuse(peerId, "full");
      if (this.#match) return this.#refuse(peerId, "started");
      this.#guestToken = seatToken;
    }
    this.#guestPeer = peerId;
    this.#names[2] = cleanName(name, this.#names[2] ?? "Player");
    this.#transport.sendPrivate(peerId, { type: MESSAGE_TYPES.PLAYER_ASSIGNED, seat: 2 });
    this.broadcast();
    return 2;
  }

  // During a match the seat stays reserved, so the guest can come back.
  releasePeer(peerId) {
    if (peerId !== this.#guestPeer) return;
    this.#guestPeer = null;
    if (!this.#match) this.#forgetGuest();
    this.broadcast();
  }

  // peerId is null for the host's own requests.
  handleRequest(action, peerId = null) {
    const seat = peerId === null ? 1 : peerId === this.#guestPeer ? 2 : 0;
    if (!seat) return { ok: false, reason: "unknownPeer" };
    if (action?.type === "play") {
      if (!this.#match) return { ok: false, reason: "noMatch" };
      const r = playMove(this.#match, seat, action.col);
      if (!r.ok) return r;
      this.#match = r.match;
    } else if (seat !== 1) {
      return { ok: false, reason: "hostOnly" };
    } else if (action?.type === "start") {
      if (this.#match || this.#guestPeer === null) return { ok: false, reason: "cannotStart" };
      this.#match = startMatch(coinFlip(this.#random));
      this.#matchId++;
    } else if (action?.type === "next") {
      if (!this.#match) return { ok: false, reason: "noMatch" };
      const r = nextRound(this.#match);
      if (!r.ok) return r;
      this.#match = r.match;
    } else if (action?.type === "stop") {
      this.#match = null;
      if (this.#guestPeer === null) this.#forgetGuest();
    } else {
      return { ok: false, reason: "unknownAction" };
    }
    this.broadcast();
    return { ok: true };
  }
}
