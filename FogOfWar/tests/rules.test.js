import { test } from "node:test";
import assert from "node:assert/strict";
import { FLEETS, SIZES, shipCells, fleetProblem, randomFleet, newGame, fire } from "../src/game/rules.js";

const ship = (row, col, length, horizontal = true) => ({ row, col, length, horizontal });

// 8×8 fleet (4, 3, 3, 2), one ship per even row, all against the left edge.
const rows = () => [ship(0, 0, 4), ship(2, 0, 3), ship(4, 0, 3), ship(6, 0, 2)];

function seeded(seed) {
  return () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
}

test("a ship covers its length, across or down", () => {
  assert.deepEqual(shipCells(ship(1, 2, 3)), [[1, 2], [1, 3], [1, 4]]);
  assert.deepEqual(shipCells(ship(1, 2, 3, false)), [[1, 2], [2, 2], [3, 2]]);
});

test("a fleet must match the grid size, stay inside, and never overlap", () => {
  assert.equal(fleetProblem(8, rows()), null);
  assert.equal(fleetProblem(10, rows()), "badFleet");
  assert.equal(fleetProblem(8, rows().slice(1)), "badFleet");
  assert.equal(fleetProblem(8, [ship(0, 0, 4), ship(2, 0, 3), ship(4, 0, 3), ship(6, 0, 3)]), "badFleet");
  assert.equal(fleetProblem(8, [ship(0, 5, 4), ship(2, 0, 3), ship(4, 0, 3), ship(6, 0, 2)]), "outside");
  assert.equal(fleetProblem(8, [ship(0, 0, 4), ship(0, 0, 3, false), ship(4, 0, 3), ship(6, 0, 2)]), "overlap");
  assert.equal(fleetProblem(8, [ship(0, 0, 4), ship(2, 0, 3), ship(4, 0, 3), { row: 6, col: "0", length: 2, horizontal: true }]), "badFleet");
});

test("ships may touch by a corner, not by a side", () => {
  assert.equal(fleetProblem(8, [ship(0, 0, 4), ship(1, 0, 3), ship(4, 0, 3), ship(6, 0, 2)]), "touching");
  assert.equal(fleetProblem(8, [ship(0, 0, 4), ship(0, 4, 3), ship(4, 0, 3), ship(6, 0, 2)]), "touching");
  assert.equal(fleetProblem(8, [ship(0, 0, 4), ship(1, 4, 3), ship(4, 0, 3), ship(6, 0, 2)]), null);
});

test("a random fleet is always legal, for every grid size", () => {
  const rand = seeded(7);
  for (const size of SIZES) {
    for (let i = 0; i < 200; i++) {
      const fleet = randomFleet(size, rand);
      assert.equal(fleetProblem(size, fleet), null);
      assert.deepEqual(fleet.map((s) => s.length), FLEETS[size]);
    }
  }
});

test("a miss hands the turn over, a hit plays again", () => {
  let game = newGame(8, { 1: rows(), 2: rows() }, 1);
  let r = fire(game, 1, 0, 0);
  assert.equal(r.result, "hit");
  assert.equal(r.game.turn, 1);
  r = fire(r.game, 1, 1, 0);
  assert.equal(r.result, "miss");
  assert.equal(r.game.turn, 2);
  game = r.game;
  assert.equal(fire(game, 1, 0, 1).reason, "notYourTurn");
});

test("the last cell of a ship sinks it, and names which one", () => {
  let game = newGame(8, { 1: rows(), 2: rows() }, 1);
  game = fire(game, 1, 6, 0).game;
  const r = fire(game, 1, 6, 1);
  assert.equal(r.result, "sunk");
  assert.equal(r.game.shots[1].at(-1).ship, 3);
});

test("refused shots change nothing", () => {
  const game = newGame(8, { 1: rows(), 2: rows() }, 1);
  const after = fire(game, 1, 0, 0).game;
  assert.equal(fire(after, 1, 0, 0).reason, "alreadyShot");
  assert.equal(fire(after, 1, 8, 0).reason, "badCell");
  assert.equal(fire(after, 1, 0, 1.5).reason, "badCell");
  assert.equal(game.shots[1].length, 0);
});

test("sinking the whole fleet wins and ends the game", () => {
  let game = newGame(8, { 1: rows(), 2: rows() }, 2);
  for (const s of rows()) for (const [r, c] of shipCells(s)) game = fire(game, 2, r, c).game;
  assert.equal(game.winner, 2);
  assert.equal(fire(game, 2, 7, 7).reason, "over");
});
