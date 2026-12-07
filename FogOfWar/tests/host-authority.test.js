import { test } from "node:test";
import assert from "node:assert/strict";
import { HostAuthority } from "../src/networking/host-authority.js";

function setup() {
  const sent = [];
  const states = [];
  const transport = {
    sendPublic: (message) => sent.push({ to: "all", message }),
    sendPrivate: (to, message) => sent.push({ to, message }),
  };
  const host = new HostAuthority({ transport, hostName: "Valentin", size: 10, onState: (s) => states.push(s) });
  return { host, sent, states };
}

test("the first guest gets seat 2, a third person is turned away", () => {
  const { host, sent } = setup();
  assert.equal(host.assignPeer("a", "Zoé", "tok-a"), 2);
  assert.deepEqual(host.stateFor(1).names, { 1: "Valentin", 2: "Zoé" });
  assert.equal(host.assignPeer("b", "Max", "tok-b"), null);
  assert.equal(sent.at(-1).to, "b");
  assert.equal(sent.at(-1).message.reason, "full");
});

test("only the host picks the size and starts, and only once the guest is there", () => {
  const { host } = setup();
  assert.equal(host.handleRequest({ type: "start" }).ok, false);
  host.assignPeer("a", "Zoé", "tok-a");
  assert.equal(host.handleRequest({ type: "size", size: 8 }, "a").ok, false);
  assert.equal(host.handleRequest({ type: "size", size: 9 }).ok, false);
  assert.equal(host.handleRequest({ type: "size", size: 12 }).ok, true);
  assert.equal(host.handleRequest({ type: "start" }, "a").ok, false);
  assert.equal(host.handleRequest({ type: "start" }).ok, true);
  assert.equal(host.stateFor(2).size, 12);
  assert.equal(host.stateFor(2).view.size, 12);
  assert.equal(host.handleRequest({ type: "size", size: 8 }).ok, false);
});

test("nothing is ever broadcast: the guest's state goes to the guest alone, as a view", () => {
  const { host, sent } = setup();
  host.assignPeer("a", "Zoé", "tok-a");
  host.handleRequest({ type: "start" });
  assert.ok(sent.every((s) => s.to !== "all"));
  const last = sent.at(-1).message.state;
  assert.equal(last.view.me, 2);
  assert.equal(last.match, undefined);
  assert.equal(last.view.fleets, undefined);
});

const fleetA = [
  { row: 0, col: 0, length: 5, horizontal: true }, { row: 2, col: 0, length: 4, horizontal: true },
  { row: 4, col: 0, length: 3, horizontal: true }, { row: 6, col: 0, length: 3, horizontal: true },
  { row: 8, col: 0, length: 2, horizontal: true },
];

function playing() {
  const s = setup();
  // rand 0 → heads → the host (seat 1) shoots first.
  s.host = new HostAuthority({ transport: { sendPublic: () => {}, sendPrivate: (to, m) => s.sent.push({ to, message: m }) }, hostName: "Valentin", random: () => 0 });
  s.host.assignPeer("a", "Zoé", "tok-a");
  s.host.handleRequest({ type: "start" });
  return s;
}

test("each seat places its own fleet, and the battle starts once both are in", () => {
  const { host } = playing();
  assert.equal(host.handleRequest({ type: "place", ships: [{ row: 0 }] }, "a").ok, false);
  assert.equal(host.handleRequest({ type: "place", ships: fleetA }, "a").ok, true);
  assert.equal(host.handleRequest({ type: "place", ships: fleetA }, "a").ok, false);
  assert.equal(host.stateFor(1).view.theyAreReady, true);
  assert.equal(host.stateFor(1).view.phase, "placing");
  assert.equal(host.handleRequest({ type: "place", ships: fleetA }).ok, true);
  assert.equal(host.stateFor(2).view.phase, "battle");
});

test("the guest never receives the host's fleet before the end, and shoots only in turn", () => {
  const { host, sent } = playing();
  host.handleRequest({ type: "place", ships: fleetA }, "a");
  host.handleRequest({ type: "place", ships: fleetA });
  assert.equal(host.handleRequest({ type: "shoot", row: 9, col: 9 }, "a").ok, false);
  assert.equal(host.handleRequest({ type: "shoot", row: 9, col: 9 }).ok, true);
  assert.equal(host.handleRequest({ type: "shoot", row: 0, col: 0 }, "a").ok, true);
  for (const { message } of sent.filter((s) => s.to === "a" && s.message.state?.view)) {
    const v = message.state.view;
    if (v.phase !== "over") assert.deepEqual(v.theirShips ?? [], []);
    assert.ok(!JSON.stringify(message).includes('"fleets"'));
  }
  assert.equal(host.handleRequest({ type: "next" }, "a").ok, false);
});

test("a guest who reloads during a match gets their seat back with their token", () => {
  const { host } = setup();
  host.assignPeer("a", "Zoé", "tok-a");
  host.handleRequest({ type: "start" });
  host.releasePeer("a");
  assert.equal(host.stateFor(1).guestHere, false);
  assert.equal(host.assignPeer("b", "Max", "tok-b"), null);
  assert.equal(host.assignPeer("c", "Zoé", "tok-a"), 2);
});
