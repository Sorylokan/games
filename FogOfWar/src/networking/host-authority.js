// The host's browser is the only one that runs the rules; the guest only sends requests. Each side only ever receives its own view, never the match, so the host's fleet never reaches the guest's browser.
import { SIZES } from "../game/rules.js";
import { startMatch, placeFleet, shoot, nextRound } from "../game/match.js";
import { viewFor } from "../game/view.js";
import { MESSAGE_TYPES, cleanName } from "./messages.js";

export class HostAuthority {
  #transport;
  #random;
  #onState;
  #names;
  #size;
  #guestPeer = null;
  #guestToken = null;
  #match = null;
  // Bumped at each new match, so both screens know a fresh placing phase has begun.
  #matchId = 0;

  constructor({ transport, hostName, size = 10, random = Math.random, onState = () => {} }) {
    this.#transport = transport;
    this.#random = random;
    this.#onState = onState;
    this.#names = { 1: cleanName(hostName, "Host"), 2: null };
    this.#size = SIZES.includes(size) ? size : 10;
  }

  stateFor(seat) {
    return {
      names: { ...this.#names }, guestHere: this.#guestPeer !== null, size: this.#size, matchId: this.#matchId,
      view: this.#match ? viewFor(this.#match, seat) : null,
    };
  }

  broadcast() {
    if (this.#guestPeer !== null) this.#transport.sendPrivate(this.#guestPeer, { type: MESSAGE_TYPES.STATE_UPDATE, state: this.stateFor(2) });
    this.#onState(this.stateFor(1));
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
    if (action?.type === "place" || action?.type === "shoot") {
      if (!this.#match) return { ok: false, reason: "noMatch" };
      const r = action.type === "place" ? placeFleet(this.#match, seat, action.ships, this.#random) : shoot(this.#match, seat, action.row, action.col);
      if (!r.ok) return r;
      this.#match = r.match;
    } else if (seat !== 1) {
      return { ok: false, reason: "hostOnly" };
    } else if (action?.type === "next") {
      if (!this.#match) return { ok: false, reason: "noMatch" };
      const r = nextRound(this.#match);
      if (!r.ok) return r;
      this.#match = r.match;
    } else if (action?.type === "size") {
      if (this.#match || !SIZES.includes(action.size)) return { ok: false, reason: "cannotResize" };
      this.#size = action.size;
    } else if (action?.type === "start") {
      if (this.#match || this.#guestPeer === null) return { ok: false, reason: "cannotStart" };
      this.#match = startMatch(this.#size);
      this.#matchId++;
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
