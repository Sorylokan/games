import { test } from "node:test";
import assert from "node:assert/strict";
import { startMatch, playMove, nextRound } from "../src/game/match.js";

function playAll(match, cols) {
  for (const col of cols) match = playMove(match, match.game.turn, col).match;
  return match;
}

test("a win scores one point for the winner, a draw scores nothing", () => {
  const won = playAll(startMatch(1), [0, 6, 1, 6, 2, 6, 3]);
  assert.deepEqual(won.score, { 1: 1, 2: 0 });
  const draw = [1, 6, 3, 0, 0, 1, 2, 4, 6, 1, 6, 5, 5, 1, 0, 6, 0, 3, 6, 3, 1, 2, 6, 0, 4, 4, 3, 1, 3, 0, 3, 5, 2, 5, 2, 2, 5, 5, 4, 4, 4, 2];
  assert.deepEqual(playAll(startMatch(1), draw).score, { 1: 0, 2: 0 });
});

test("a refused move changes nothing", () => {
  const match = startMatch(1);
  assert.equal(playMove(match, 2, 3).ok, false);
  assert.equal(match.game.moves.length, 0);
});

test("the next round only comes after the end of a game, and the other player starts it", () => {
  const match = startMatch(2);
  assert.equal(nextRound(match).ok, false);
  const won = playAll(match, [0, 6, 1, 6, 2, 6, 3]);
  const next = nextRound(won).match;
  assert.equal(next.round, 2);
  assert.equal(next.game.starter, 1);
  assert.deepEqual(next.score, won.score);
  assert.equal(next.game.moves.length, 0);
});
