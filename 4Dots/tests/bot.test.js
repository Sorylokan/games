import { test } from "node:test";
import assert from "node:assert/strict";
import { newGame, play, legalColumns } from "../src/game/rules.js";
import { chooseMove, LEVELS } from "../src/game/bot.js";

function seeded(seed) {
  return () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
}

function playAll(cols, starter = 1) {
  let game = newGame(starter);
  for (const col of cols) game = play(game, game.turn, col).game;
  return game;
}

test("every level takes a winning move", () => {
  // Player 1 has three in a row on the bottom, columns 0-2; column 3 wins.
  const game = playAll([0, 6, 1, 6, 2, 5]);
  for (const level of LEVELS) assert.equal(chooseMove(game, level, seeded(1)), 3, level);
});

test("medium and hard block the other player's four", () => {
  // Player 2 to play; player 1 threatens column 3.
  const game = playAll([0, 6, 1, 6, 2]);
  for (const level of ["medium", "hard"]) assert.equal(chooseMove(game, level, seeded(2)), 3, level);
});

test("the computer always plays a legal column, even on a nearly full grid", () => {
  const order = [1, 6, 3, 0, 0, 1, 2, 4, 6, 1, 6, 5, 5, 1, 0, 6, 0, 3, 6, 3, 1, 2, 6, 0, 4, 4, 3, 1, 3, 0, 3, 5, 2, 5, 2, 2, 5, 5, 4, 4, 4];
  const game = playAll(order);
  for (const level of LEVELS) assert.deepEqual([chooseMove(game, level, seeded(3))], legalColumns(game.board), level);
});

function match(levelA, levelB, games, rand) {
  let winsA = 0;
  for (let k = 0; k < games; k++) {
    const a = k % 2 ? 2 : 1;
    let game = newGame(1);
    while (!game.winner && !game.draw) {
      const level = game.turn === a ? levelA : levelB;
      game = play(game, game.turn, chooseMove(game, level, rand)).game;
    }
    if (game.winner === a) winsA++;
  }
  return winsA;
}

test("a stronger level beats a weaker one most of the time", () => {
  assert.ok(match("medium", "easy", 20, seeded(4)) >= 17);
  assert.ok(match("hard", "medium", 10, seeded(5)) >= 6);
});

test("hard answers fast enough for a phone", () => {
  const start = performance.now();
  chooseMove(newGame(1), "hard", seeded(6));
  chooseMove(playAll([3, 3, 2]), "hard", seeded(7));
  const each = (performance.now() - start) / 2;
  assert.ok(each < 400, `hard took ${each.toFixed(0)} ms per move`);
});
