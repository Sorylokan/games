import { test } from "node:test";
import assert from "node:assert/strict";
import { SIZES, randomFleet, newGame, fire, isOver } from "../src/game/rules.js";
import { startMatch } from "../src/game/match.js";
import { viewFor } from "../src/game/view.js";
import { LEVELS, chooseShot } from "../src/game/bot.js";

function seeded(seed) {
  return () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
}

// The bot shoots alone at a fleet that never fires back; it only ever sees its own view.
function shotsToWin(size, level, rand) {
  let game = newGame(size, { 1: randomFleet(size, rand), 2: randomFleet(size, rand) }, 1);
  let shots = 0;
  while (!isOver(game)) {
    const fleets = { 1: game.fleets[1], 2: game.fleets[2] };
    const view = viewFor({ ...startMatch(size), fleets, game }, 1);
    const { row, col } = chooseShot(view, level, rand);
    const r = fire({ ...game, turn: 1 }, 1, row, col);
    assert.equal(r.ok, true, `${level} chose a refused shot (${row}, ${col}): ${r.reason}`);
    game = r.game;
    shots++;
  }
  return shots;
}

test("every level always picks a legal shot and finishes the job, on every grid size", () => {
  const rand = seeded(3);
  for (const size of SIZES) for (const level of LEVELS) for (let i = 0; i < 5; i++) shotsToWin(size, level, rand);
});

test("each level needs fewer shots than the one below", () => {
  const rand = seeded(11);
  const average = (level) => {
    let total = 0;
    for (let i = 0; i < 60; i++) total += shotsToWin(10, level, rand);
    return total / 60;
  };
  const [easy, medium, hard] = LEVELS.map(average);
  assert.ok(medium < easy - 5, `medium ${medium} vs easy ${easy}`);
  assert.ok(hard < medium - 3, `hard ${hard} vs medium ${medium}`);
});
