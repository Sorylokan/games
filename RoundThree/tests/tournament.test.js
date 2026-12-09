import { test } from "node:test";
import assert from "node:assert/strict";
import { bracketSize, createTournament, currentRound, playMatch, forfeit, nextRound, roundOver, isAlive, matchOf } from "../src/game/tournament.js";

const noShuffle = () => 0.999999;
const ids = (n) => Array.from({ length: n }, (_, i) => i + 1);

// Plays every open match of the round, first player winning in one round (target 1).
function winRound(t) {
  currentRound(t).forEach((m, i) => { if (!m.done) t = playMatch(t, i, [0, 1]).tournament; });
  return t;
}

test("the bracket is the next power of two", () => {
  assert.deepEqual([2, 3, 4, 5, 8, 9, 12].map(bracketSize), [2, 4, 4, 8, 8, 16, 16]);
});

for (const [n, duels, rounds] of [[3, 1, 2], [5, 1, 3], [6, 2, 3], [8, 4, 3], [12, 4, 4]]) {
  test(`${n} players: ${duels} qualifying duels, then a full bracket, ${rounds} rounds in all`, () => {
    let t = createTournament(ids(n), 1, noShuffle);
    assert.equal(currentRound(t).filter((m) => !m.done).length, duels);
    assert.equal(currentRound(t).filter((m) => m.done).length, bracketSize(n) / 2 - duels);
    let played = 1;
    for (;;) {
      t = winRound(t);
      if (t.over) break;
      t = nextRound(t).tournament;
      played++;
      assert.ok(currentRound(t).every((m) => !m.done), "no bye after the first round");
    }
    assert.equal(played, rounds);
    assert.ok(ids(n).includes(t.champion));
  });
}

test("everyone is in the bracket exactly once", () => {
  const t = createTournament(ids(12), 2, Math.random);
  const seen = currentRound(t).flatMap((m) => m.players).filter((p) => p !== null).sort((a, b) => a - b);
  assert.deepEqual(seen, ids(12));
});

test("the next round waits for every match", () => {
  let t = createTournament(ids(4), 1, noShuffle);
  t = playMatch(t, 0, [0, 1]).tournament;
  assert.equal(roundOver(t), false);
  assert.equal(nextRound(t).ok, false);
});

test("a duel of two players is a one-match tournament", () => {
  let t = createTournament([1, 2], 2, noShuffle);
  const [a, b] = currentRound(t)[0].players;
  t = playMatch(t, 0, [0, 1]).tournament;
  t = playMatch(t, 0, [1, 1]).tournament;
  assert.equal(t.over, false);
  t = playMatch(t, 0, [2, 0]).tournament;
  assert.equal(t.over, true);
  assert.equal(t.champion, a);
  assert.equal(playMatch(t, 0, [0, 1]).ok, false);
  assert.notEqual(a, b);
});

test("a forfeit gives the match to the opponent and keeps the player out later", () => {
  let t = createTournament(ids(4), 1, noShuffle);
  const [p, q] = currentRound(t)[0].players;
  t = forfeit(t, p).tournament;
  assert.equal(currentRound(t)[0].winner, q);
  assert.equal(isAlive(t, p), false);
  assert.equal(forfeit(t, p).ok, false);

  // A winner who leaves before the next round: their next match is settled at once.
  let u = createTournament(ids(4), 1, noShuffle);
  u = winRound(u);
  const winner = currentRound(u)[0].winner;
  u = forfeit(u, winner).tournament;
  u = nextRound(u).tournament;
  assert.equal(u.over, true);
  assert.equal(u.champion, currentRound(u)[0].players.find((x) => x !== winner));
});

test("bad moves are refused", () => {
  const t = createTournament([1, 2], 1, noShuffle);
  assert.equal(playMatch(t, 0, [3, 1]).ok, false);
  assert.equal(playMatch(t, 0, [0]).ok, false);
  assert.equal(matchOf(t, 1), 0);
});
