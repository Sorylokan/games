// Single elimination. The bracket has 2, 4, 8 or 16 slots; the empty ones are byes, all in the first round, so from round 2 on the bracket is full.
// A duel (mode "duel" or against the computer) is just a tournament of two players.
import { isElement, newDuel, playRound } from "./rules.js";

export const bracketSize = (n) => 2 ** Math.ceil(Math.log2(n));

function shuffle(list, random) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// A match where fewer than two players are still in is settled at once: a bye, a forfeit, or nobody left.
function makeMatch(players, target, out) {
  const alive = players.filter((p) => p !== null && !out.includes(p));
  if (alive.length === 2) return { players, duel: newDuel(target), winner: null, done: false };
  return { players, duel: null, winner: alive[0] ?? null, done: true };
}

export const currentRound = (t) => t.rounds.at(-1);
export const roundOver = (t) => currentRound(t).every((m) => m.done);

// The final is the round with a single match: once it is done, its winner is the champion (null if both forfeited).
function settle(t) {
  const round = currentRound(t);
  if (round.length === 1 && round[0].done) return { ...t, over: true, champion: round[0].winner };
  return t;
}

const withMatch = (t, index, match) =>
  settle({ ...t, rounds: [...t.rounds.slice(0, -1), currentRound(t).map((m, i) => (i === index ? match : m))] });

export function createTournament(players, target, random = Math.random) {
  if (players.length < 2) throw new RangeError("A tournament needs at least two players.");
  const order = shuffle(players, random);
  const size = bracketSize(order.length);
  const byes = size - order.length;
  const pairs = Array.from({ length: size / 2 }, (_, k) => (k < byes ? [order.shift(), null] : [order.shift(), order.shift()]));
  return settle({ target, out: [], rounds: [pairs.map((p) => makeMatch(p, target, []))], over: false, champion: null });
}

// Index of the match `player` is playing right now in the current round, or -1.
export const matchOf = (t, player) => currentRound(t).findIndex((m) => !m.done && m.players.includes(player));

// Still in the tournament: not out, and either playing or winner of their match in the current round.
export const isAlive = (t, player) =>
  !t.out.includes(player) && currentRound(t).some((m) => m.players.includes(player) && (!m.done || m.winner === player));

// moves follow the order of match.players; null = no move.
export function playMatch(t, index, moves) {
  const m = currentRound(t)[index];
  if (t.over || !m || m.done) return { ok: false, reason: "notPlaying" };
  if (moves.length !== 2 || !moves.every((e) => e === null || isElement(e))) return { ok: false, reason: "badMove" };
  const duel = playRound(m.duel, moves);
  const winner = duel.winner === null ? null : m.players[duel.winner];
  return { ok: true, tournament: withMatch(t, index, { ...m, duel, winner, done: winner !== null }) };
}

// A player who left for good: their opponent wins the current match, and any later match is settled at once.
export function forfeit(t, player) {
  if (t.over || !isAlive(t, player)) return { ok: false, reason: "notAlive" };
  const out = [...t.out, player];
  const index = matchOf(t, player);
  if (index < 0) return { ok: true, tournament: { ...t, out } };
  const m = currentRound(t)[index];
  const winner = m.players.find((p) => p !== player);
  return { ok: true, tournament: withMatch({ ...t, out }, index, { ...m, winner, done: true }) };
}

export function nextRound(t) {
  if (t.over || !roundOver(t)) return { ok: false, reason: "notOver" };
  const winners = currentRound(t).map((m) => m.winner);
  const round = Array.from({ length: winners.length / 2 }, (_, k) => makeMatch([winners[2 * k], winners[2 * k + 1]], t.target, t.out));
  return { ok: true, tournament: settle({ ...t, rounds: [...t.rounds, round] }) };
}
