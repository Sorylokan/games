import { test } from "node:test";
import assert from "node:assert/strict";
import { beats, roundSide, newDuel, playRound } from "../src/game/rules.js";

test("each element beats the next one, in a loop", () => {
  assert.ok(beats(0, 1) && beats(1, 2) && beats(2, 0));
  assert.ok(!beats(1, 0) && !beats(0, 0));
});

test("a missing move loses, two missing moves tie", () => {
  assert.equal(roundSide(null, 2), 1);
  assert.equal(roundSide(2, null), 0);
  assert.equal(roundSide(null, null), null);
  assert.equal(roundSide(1, 1), null);
});

test("a duel to 2 wins ignores ties", () => {
  let d = newDuel(2);
  d = playRound(d, [0, 0]);
  assert.deepEqual(d.score, [0, 0]);
  d = playRound(d, [0, 1]);
  d = playRound(d, [1, 0]);
  assert.deepEqual(d.score, [1, 1]);
  assert.equal(d.winner, null);
  d = playRound(d, [2, 0]);
  assert.equal(d.winner, 0);
  assert.equal(d.played, 4);
  assert.deepEqual(d.last, { moves: [2, 0], side: 0 });
});

test("an endless duel never has a winner", () => {
  let d = newDuel(null);
  for (let i = 0; i < 10; i++) d = playRound(d, [0, 1]);
  assert.deepEqual(d.score, [10, 0]);
  assert.equal(d.winner, null);
});
