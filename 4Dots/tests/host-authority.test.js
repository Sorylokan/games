import { test } from "node:test";
import assert from "node:assert/strict";
import { HostAuthority } from "../src/networking/host-authority.js";

function setup() {
  const sent = [];
  const transport = {
    sendPublic: (message) => sent.push({ to: "all", message }),
    sendPrivate: (to, message) => sent.push({ to, message }),
  };
  // rand 0 → heads → the host (seat 1) starts.
  const host = new HostAuthority({ transport, hostName: "Valentin", random: () => 0 });
  return { host, sent, last: () => sent.at(-1).message };
}

test("the first guest gets seat 2, a third person is turned away", () => {
  const { host, sent } = setup();
  assert.equal(host.assignPeer("a", "Zoé", "tok-a"), 2);
  assert.deepEqual(host.state.names, { 1: "Valentin", 2: "Zoé" });
  assert.equal(host.assignPeer("b", "Max", "tok-b"), null);
  assert.equal(sent.at(-1).to, "b");
  assert.equal(sent.at(-1).message.reason, "full");
});

test("only the host starts, and only once the guest is there", () => {
  const { host } = setup();
  assert.equal(host.handleRequest({ type: "start" }).ok, false);
  host.assignPeer("a", "Zoé", "tok-a");
  assert.equal(host.handleRequest({ type: "start" }, "a").ok, false);
  assert.equal(host.handleRequest({ type: "start" }).ok, true);
  assert.equal(host.state.matchId, 1);
  assert.equal(host.state.match.game.starter, 1);
});

test("each seat only plays its own tokens, in turn", () => {
  const { host } = setup();
  host.assignPeer("a", "Zoé", "tok-a");
  host.handleRequest({ type: "start" });
  assert.equal(host.handleRequest({ type: "play", col: 3 }, "a").ok, false);
  assert.equal(host.handleRequest({ type: "play", col: 3 }).ok, true);
  assert.equal(host.handleRequest({ type: "play", col: 3 }, "stranger").ok, false);
  assert.equal(host.handleRequest({ type: "play", col: 4 }, "a").ok, true);
  assert.deepEqual(host.state.match.game.moves, [3, 4]);
});

test("a guest who leaves mid-match keeps the seat and gets it back with the same token", () => {
  const { host } = setup();
  host.assignPeer("a", "Zoé", "tok-a");
  host.handleRequest({ type: "start" });
  host.releasePeer("a");
  assert.equal(host.state.guestHere, false);
  assert.equal(host.assignPeer("b", "Max", "tok-b"), null);
  assert.equal(host.assignPeer("a2", "Zoé", "tok-a"), 2);
  assert.equal(host.state.guestHere, true);
  host.handleRequest({ type: "play", col: 0 });
  assert.equal(host.handleRequest({ type: "play", col: 1 }, "a2").ok, true);
});

test("in the waiting room, a guest who leaves frees the seat", () => {
  const { host } = setup();
  host.assignPeer("a", "Zoé", "tok-a");
  host.releasePeer("a");
  assert.equal(host.state.names[2], null);
  assert.equal(host.assignPeer("b", "Max", "tok-b"), 2);
});

test("only the host starts the next game or stops the match", () => {
  const { host } = setup();
  host.assignPeer("a", "Zoé", "tok-a");
  host.handleRequest({ type: "start" });
  for (const [col, peer] of [[0, null], [6, "a"], [1, null], [6, "a"], [2, null], [6, "a"], [3, null]]) host.handleRequest({ type: "play", col }, peer);
  assert.deepEqual(host.state.match.score, { 1: 1, 2: 0 });
  assert.equal(host.handleRequest({ type: "next" }, "a").ok, false);
  assert.equal(host.handleRequest({ type: "next" }).ok, true);
  assert.equal(host.state.match.game.starter, 2);
  assert.equal(host.handleRequest({ type: "stop" }, "a").ok, false);
  assert.equal(host.handleRequest({ type: "stop" }).ok, true);
  assert.equal(host.state.match, null);
});

test("every change is broadcast with the full state", () => {
  const { host, last } = setup();
  host.assignPeer("a", "Zoé", "tok-a");
  host.handleRequest({ type: "start" });
  assert.equal(last().type, "STATE_UPDATE");
  assert.equal(last().state.matchId, 1);
});
