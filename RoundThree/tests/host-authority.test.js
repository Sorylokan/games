import { test } from "node:test";
import assert from "node:assert/strict";
import { HostAuthority, REVEAL_MS, NEXT_ROUND_MS } from "../src/networking/host-authority.js";
import { sealMove } from "../src/networking/seal.js";
import { currentRound } from "../src/game/tournament.js";

// A clock that only moves when the test says so.
function fakeClock() {
  let now = 0, next = 1;
  const timers = new Map();
  return {
    now: () => now,
    set: (fn, ms) => { timers.set(next, { fn, at: now + ms }); return next++; },
    clear: (id) => timers.delete(id),
    tick(ms) {
      now += ms;
      for (const [id, t] of [...timers].sort((a, b) => a[1].at - b[1].at)) {
        if (t.at <= now && timers.has(id)) { timers.delete(id); t.fn(); }
      }
    },
  };
}

function setup(settings = { mode: "duel", target: 2, timer: 0 }) {
  const sent = [];
  const transport = {
    sendPublic: (message) => sent.push({ to: "all", message }),
    sendPrivate: (to, message) => sent.push({ to, message }),
  };
  const clock = fakeClock();
  const host = new HostAuthority({ transport, hostName: "Valentin", settings, random: () => 0.5, clock });
  return { host, sent, clock };
}

const peerOf = (id) => (id === 1 ? null : `peer${id}`);

// Both players of match `index` seal then open their moves; moves follow match.players.
async function playRound(host, index, moves) {
  const { players } = currentRound(host.state.tournament)[index];
  const seals = await Promise.all(moves.map(sealMove));
  players.forEach((p, k) => assert.equal(host.handleRequest({ type: "seal", hash: seals[k].hash }, peerOf(p)).ok, true));
  for (const [k, p] of players.entries()) {
    const r = await host.handleRequest({ type: "open", move: seals[k].move, salt: seals[k].salt }, peerOf(p));
    assert.equal(r.ok, true);
  }
}

test("settings are checked", () => {
  assert.throws(() => setup({ mode: "cup", target: null, timer: 0 }));
  assert.throws(() => setup({ mode: "duel", target: 2, timer: 7 }));
});

test("a duel room holds two players, a cup room twelve", () => {
  const duel = setup().host;
  assert.equal(duel.assignPeer("peer2", "Zoé", "t2"), 2);
  assert.equal(duel.assignPeer("peer3", "Max", "t3"), null);
  const cup = setup({ mode: "cup", target: 1, timer: 0 }).host;
  for (let i = 2; i <= 12; i++) assert.equal(cup.assignPeer(`peer${i}`, `P${i}`, `t${i}`), i);
  assert.equal(cup.assignPeer("peer13", "Late", "t13"), null);
});

test("only the host starts, with enough players", () => {
  const { host } = setup({ mode: "cup", target: 1, timer: 0 });
  host.assignPeer("peer2", "Zoé", "t2");
  assert.equal(host.handleRequest({ type: "start" }).ok, false);
  host.assignPeer("peer3", "Max", "t3");
  assert.equal(host.handleRequest({ type: "start" }, "peer2").ok, false);
  assert.equal(host.handleRequest({ type: "start" }).ok, true);
  assert.equal(host.state.tournamentId, 1);
});

test("sealed choices: nothing is played until both are opened, and a wrong salt is refused", async () => {
  const { host } = setup();
  host.assignPeer("peer2", "Zoé", "t2");
  host.handleRequest({ type: "start" });
  const a = await sealMove(0), b = await sealMove(1);
  host.handleRequest({ type: "seal", hash: a.hash });
  assert.equal((await host.handleRequest({ type: "open", move: 0, salt: a.salt })).ok, false, "can't open before the other has sealed");
  assert.deepEqual(host.state.live[0].sealed.filter(Boolean).length, 1);
  host.handleRequest({ type: "seal", hash: b.hash }, "peer2");
  assert.equal(host.state.live[0].phase, "reveal");
  assert.equal((await host.handleRequest({ type: "open", move: 2, salt: a.salt })).ok, false, "a changed move doesn't match the seal");
  await host.handleRequest({ type: "open", move: 0, salt: a.salt });
  assert.equal(host.state.tournament.rounds[0][0].duel.played, 0);
  await host.handleRequest({ type: "open", move: 1, salt: b.salt }, "peer2");
  assert.equal(host.state.tournament.rounds[0][0].duel.played, 1);
  assert.equal(host.state.live[0].phase, "choose");
});

test("a duel to 2 wins ends with a champion, then the host starts again", async () => {
  const { host } = setup();
  host.assignPeer("peer2", "Zoé", "t2");
  host.handleRequest({ type: "start" });
  await playRound(host, 0, [0, 1]);
  await playRound(host, 0, [0, 1]);
  const t = host.state.tournament;
  assert.equal(t.over, true);
  assert.equal(t.champion, t.rounds[0][0].players[0]);
  assert.equal(host.handleRequest({ type: "again" }, "peer2").ok, false);
  assert.equal(host.handleRequest({ type: "again" }).ok, true);
  assert.equal(host.state.tournamentId, 2);
  assert.equal(host.state.tournament.over, false);
});

test("the clock plays a random move for whoever hasn't chosen", () => {
  const { host, clock } = setup({ mode: "duel", target: 2, timer: 5 });
  host.assignPeer("peer2", "Zoé", "t2");
  host.handleRequest({ type: "start" });
  assert.equal(host.state.live[0].endsIn, 5000);
  clock.tick(5000);
  // random 0.5 → the same move for both: a tie, and a new round with its clock.
  assert.equal(host.state.tournament.rounds[0][0].duel.played, 1);
  assert.equal(host.state.live[0].phase, "choose");
});

test("a sealed choice never opened loses the round", async () => {
  const { host, clock } = setup();
  host.assignPeer("peer2", "Zoé", "t2");
  host.handleRequest({ type: "start" });
  const a = await sealMove(0), b = await sealMove(0);
  host.handleRequest({ type: "seal", hash: a.hash });
  host.handleRequest({ type: "seal", hash: b.hash }, "peer2");
  await host.handleRequest({ type: "open", move: 0, salt: a.salt });
  clock.tick(REVEAL_MS);
  const m = host.state.tournament.rounds[0][0];
  assert.deepEqual(m.duel.score[m.players.indexOf(1)], 1);
});

test("a tournament moves to the next round once every match is done", async () => {
  const { host, clock } = setup({ mode: "cup", target: 1, timer: 0 });
  for (let i = 2; i <= 4; i++) host.assignPeer(`peer${i}`, `P${i}`, `t${i}`);
  host.handleRequest({ type: "start" });
  await playRound(host, 0, [0, 1]);
  assert.equal(host.state.tournament.rounds.length, 1);
  clock.tick(NEXT_ROUND_MS);
  assert.equal(host.state.tournament.rounds.length, 1, "match 1 still running");
  await playRound(host, 1, [0, 1]);
  clock.tick(NEXT_ROUND_MS);
  assert.equal(host.state.tournament.rounds.length, 2);
  await playRound(host, 0, [2, 0]);
  assert.equal(host.state.tournament.over, true);
});

test("a player who leaves keeps their seat during a tournament, and the host can forfeit them", () => {
  const { host } = setup({ mode: "cup", target: 1, timer: 0 });
  for (let i = 2; i <= 4; i++) host.assignPeer(`peer${i}`, `P${i}`, `t${i}`);
  host.handleRequest({ type: "start" });
  host.releasePeer("peer3");
  assert.equal(host.state.players.find((p) => p.id === 3).here, false);
  assert.equal(host.assignPeer("peer3b", "P3", "t3"), 3);
  host.releasePeer("peer3b");
  assert.equal(host.handleRequest({ type: "forfeit", player: 3 }, "peer2").ok, false);
  assert.equal(host.handleRequest({ type: "forfeit", player: 3 }).ok, true);
  const m = host.state.tournament.rounds[0].find((x) => x.players.includes(3));
  assert.equal(m.done, true);
  assert.notEqual(m.winner, 3);
});

test("newcomers during a tournament wait, and join the next one", async () => {
  const { host } = setup({ mode: "cup", target: 1, timer: 0 });
  for (let i = 2; i <= 3; i++) host.assignPeer(`peer${i}`, `P${i}`, `t${i}`);
  host.handleRequest({ type: "start" });
  assert.equal(host.assignPeer("peer4", "Late", "t4"), 4);
  const inBracket = host.state.tournament.rounds[0].flatMap((m) => m.players);
  assert.equal(inBracket.includes(4), false);
  host.handleRequest({ type: "stop" });
  host.handleRequest({ type: "start" });
  assert.ok(host.state.tournament.rounds[0].flatMap((m) => m.players).includes(4));
});

test("the host changes the settings in the room only, and not to a mode too small for the players", () => {
  const { host } = setup({ mode: "cup", target: 1, timer: 0 });
  host.assignPeer("peer2", "Zoé", "t2");
  assert.equal(host.handleRequest({ type: "settings", settings: { mode: "duel", target: null, timer: 5 } }, "peer2").ok, false);
  assert.equal(host.handleRequest({ type: "settings", settings: { mode: "duel", target: 3, timer: 5 } }).ok, false);
  assert.equal(host.handleRequest({ type: "settings", settings: { mode: "duel", target: null, timer: 5 } }).ok, true);
  assert.deepEqual(host.state.settings, { mode: "duel", target: null, timer: 5 });
  assert.equal(host.assignPeer("peer3", "Max", "t3"), null, "a duel room is now full");
  host.handleRequest({ type: "settings", settings: { mode: "cup", target: 2, timer: 0 } });
  host.assignPeer("peer3", "Max", "t3");
  assert.equal(host.handleRequest({ type: "settings", settings: { mode: "duel", target: 2, timer: 0 } }).ok, false);
  host.handleRequest({ type: "start" });
  assert.equal(host.handleRequest({ type: "settings", settings: { mode: "cup", target: 1, timer: 0 } }).ok, false);
});

test("in the room, a player who leaves frees the seat", () => {
  const { host } = setup();
  host.assignPeer("peer2", "Zoé", "t2");
  host.releasePeer("peer2");
  assert.equal(host.state.players.length, 1);
  assert.equal(host.assignPeer("peerX", "Max", "tX"), 2);
});
