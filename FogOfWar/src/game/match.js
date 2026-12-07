// A match is a series of games between the same two players, on the grid size the host chose: the score, the round, and each game's placing phase.
import { fleetProblem, newGame, coinFlip, fire, isOver } from "./rules.js";

export const startMatch = (size) => ({ size, round: 1, score: { 1: 0, 2: 0 }, fleets: { 1: null, 2: null }, game: null });

// Only the fields the rules know are kept, so nothing else sent by a client ends up in the state.
const clean = (ships) => ships.map(({ row, col, length, horizontal }) => ({ row, col, length, horizontal }));

export function placeFleet(match, player, ships, rand = Math.random) {
  if (match.game) return { ok: false, reason: "started" };
  if (match.fleets[player]) return { ok: false, reason: "alreadyPlaced" };
  const problem = fleetProblem(match.size, ships);
  if (problem) return { ok: false, reason: problem };
  const fleets = { ...match.fleets, [player]: clean(ships) };
  const game = fleets[1] && fleets[2] ? newGame(match.size, fleets, coinFlip(rand)) : null;
  return { ok: true, match: { ...match, fleets, game } };
}

export function shoot(match, player, row, col) {
  if (!match.game) return { ok: false, reason: "notStarted" };
  const r = fire(match.game, player, row, col);
  if (!r.ok) return r;
  const { winner } = r.game;
  const score = winner ? { ...match.score, [winner]: match.score[winner] + 1 } : match.score;
  return { ok: true, result: r.result, match: { ...match, game: r.game, score } };
}

export function nextRound(match) {
  if (!match.game || !isOver(match.game)) return { ok: false, reason: "notOver" };
  return { ok: true, match: { ...match, round: match.round + 1, fleets: { 1: null, 2: null }, game: null } };
}
