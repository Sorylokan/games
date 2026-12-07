import { test } from "node:test";
import assert from "node:assert/strict";
import { shipCells } from "../src/game/rules.js";
import { startMatch, placeFleet, shoot, nextRound } from "../src/game/match.js";
import { viewFor } from "../src/game/view.js";

const ship = (row, col, length) => ({ row, col, length, horizontal: true });
const rows = () => [ship(0, 0, 4), ship(2, 0, 3), ship(4, 0, 3), ship(6, 0, 2)];
const heads = () => 0;

function ready(rand = heads) {
  const match = placeFleet(startMatch(8), 1, rows(), rand).match;
  return placeFleet(match, 2, rows(), rand).match;
}

function sinkAll(match, player) {
  for (const s of rows()) for (const [r, c] of shipCells(s)) match = shoot(match, player, r, c).match;
  return match;
}

test("the game starts once both fleets are placed, with a coin flip", () => {
  const one = placeFleet(startMatch(8), 1, rows(), heads).match;
  assert.equal(one.game, null);
  assert.equal(shoot(one, 1, 0, 0).reason, "notStarted");
  const both = ready();
  assert.equal(both.game.turn, 1);
});

test("a fleet can't be placed twice, nor be illegal, and extra fields are dropped", () => {
  const one = placeFleet(startMatch(8), 1, rows(), heads).match;
  assert.equal(placeFleet(one, 1, rows()).reason, "alreadyPlaced");
  assert.equal(placeFleet(startMatch(10), 1, rows()).reason, "badFleet");
  const extra = rows().map((s) => ({ ...s, note: "x" }));
  assert.equal(placeFleet(startMatch(8), 1, extra, heads).match.fleets[1][0].note, undefined);
});

test("a win scores a point, and the next round goes back to placing", () => {
  const won = sinkAll(ready(), 1);
  assert.deepEqual(won.score, { 1: 1, 2: 0 });
  assert.equal(nextRound(ready()).reason, "notOver");
  const next = nextRound(won).match;
  assert.equal(next.round, 2);
  assert.equal(next.game, null);
  assert.deepEqual(next.fleets, { 1: null, 2: null });
  assert.deepEqual(next.score, won.score);
});

test("a view never shows the other fleet, only what was sunk", () => {
  const waiting = viewFor(placeFleet(startMatch(8), 2, rows(), heads).match, 1);
  assert.equal(waiting.phase, "placing");
  assert.equal(waiting.theyAreReady, true);
  assert.equal(JSON.stringify(waiting).includes('"fleets"'), false);

  let match = ready();
  match = shoot(match, 1, 6, 0).match;
  match = shoot(match, 1, 6, 1).match;
  match = shoot(match, 1, 0, 0).match;
  const view = viewFor(match, 1);
  assert.equal(view.phase, "battle");
  assert.deepEqual(view.theirShips, [rows()[3]]);
  assert.equal(view.myShots.length, 3);
  assert.equal(viewFor(match, 2).theirShips.length, 0);
});

test("at the end, both fleets are shown", () => {
  const over = viewFor(sinkAll(ready(() => 0.9), 2), 1);
  assert.equal(over.phase, "over");
  assert.equal(over.winner, 2);
  assert.deepEqual(over.theirShips, rows());
});
