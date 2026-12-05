import { test } from "node:test";
import assert from "node:assert/strict";
import { COLS, ROWS, EMPTY, cellIndex, newGame, play, legalColumns, coinFlip, nextStarter, isOver } from "../src/game/rules.js";

// Plays columns in order, alternating players from the starter; fails loudly on a refused move.
function playAll(cols, starter = 1) {
  let game = newGame(starter);
  for (const col of cols) {
    const r = play(game, game.turn, col);
    assert.ok(r.ok, `move in column ${col} refused: ${r.reason}`);
    game = r.game;
  }
  return game;
}

test("a token falls to the lowest free cell", () => {
  const game = playAll([3, 3]);
  assert.equal(game.board[cellIndex(0, 3)], 1);
  assert.equal(game.board[cellIndex(1, 3)], 2);
  assert.equal(game.board[cellIndex(2, 3)], EMPTY);
});

test("turns alternate and the old game is untouched", () => {
  const start = newGame(2);
  const r = play(start, 2, 0);
  assert.equal(r.game.turn, 1);
  assert.equal(start.board[cellIndex(0, 0)], EMPTY);
  assert.deepEqual(start.moves, []);
});

test("refused moves: wrong player, full column, bad column, finished game", () => {
  assert.equal(play(newGame(1), 2, 0).reason, "notYourTurn");
  assert.equal(play(newGame(1), 1, 7).reason, "badColumn");
  assert.equal(play(newGame(1), 1, 1.5).reason, "badColumn");
  const full = playAll([0, 0, 0, 0, 0, 0]);
  assert.equal(play(full, full.turn, 0).reason, "columnFull");
  assert.ok(!legalColumns(full.board).includes(0));
  const won = playAll([0, 1, 0, 1, 0, 1, 0]);
  assert.equal(play(won, won.turn, 2).reason, "over");
});

test("four in a row wins in every direction", () => {
  const horizontal = playAll([0, 0, 1, 1, 2, 2, 3]);
  assert.equal(horizontal.winner, 1);
  assert.deepEqual(horizontal.line, [0, 1, 2, 3].map((c) => cellIndex(0, c)));

  const vertical = playAll([4, 5, 4, 5, 4, 5, 4]);
  assert.equal(vertical.winner, 1);
  assert.deepEqual(vertical.line, [0, 1, 2, 3].map((r) => cellIndex(r, 4)));

  // Diagonal going up-right: 1 at (0,0) (1,1) (2,2) (3,3).
  const rising = playAll([0, 1, 1, 2, 2, 3, 2, 3, 3, 6, 3]);
  assert.equal(rising.winner, 1);
  assert.deepEqual(rising.line, [cellIndex(0, 0), cellIndex(1, 1), cellIndex(2, 2), cellIndex(3, 3)]);

  // Diagonal going up-left: 1 at (0,6) (1,5) (2,4) (3,3).
  const falling = playAll([6, 5, 5, 4, 4, 3, 4, 3, 3, 0, 3]);
  assert.equal(falling.winner, 1);
  assert.deepEqual(falling.line, [cellIndex(0, 6), cellIndex(1, 5), cellIndex(2, 4), cellIndex(3, 3)].sort((a, b) => a - b));
});

test("a token closing two runs at once lights up both", () => {
  // Player 1 owns (0,0) (0,1) (0,2) and (1,4) (2,5) (3,6); (0,3) closes the row and the diagonal.
  const game = newGame(1);
  [[0, 0], [0, 1], [0, 2], [1, 4], [2, 5], [3, 6]].forEach(([r, c]) => { game.board[cellIndex(r, c)] = 1; });
  [[0, 4], [0, 5], [1, 5], [0, 6], [1, 6], [2, 6]].forEach(([r, c]) => { game.board[cellIndex(r, c)] = 2; });
  const r = play(game, 1, 3);
  assert.equal(r.game.winner, 1);
  assert.equal(r.game.line.length, 7);
});

test("a full grid without a line is a draw", () => {
  // Found by random playouts: fills all 42 cells without ever lining up 4.
  const order = [1, 6, 3, 0, 0, 1, 2, 4, 6, 1, 6, 5, 5, 1, 0, 6, 0, 3, 6, 3, 1, 2, 6, 0, 4, 4, 3, 1, 3, 0, 3, 5, 2, 5, 2, 2, 5, 5, 4, 4, 4, 2];
  const game = playAll(order);
  assert.equal(game.winner, 0);
  assert.ok(game.draw);
  assert.ok(isOver(game));
  assert.equal(game.moves.length, COLS * ROWS);
});

test("heads or tails picks either player, and starts alternate", () => {
  assert.equal(coinFlip(() => 0.2), 1);
  assert.equal(coinFlip(() => 0.8), 2);
  assert.equal(nextStarter(newGame(1)), 2);
  assert.equal(nextStarter(newGame(2)), 1);
  assert.equal(ROWS * COLS, 42);
});
