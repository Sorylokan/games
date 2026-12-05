// A match is a series of games between the same two players: the score, the round, and who starts the next game.
import { newGame, nextStarter, play, isOver } from "./rules.js";

export const startMatch = (starter) => ({ round: 1, score: { 1: 0, 2: 0 }, game: newGame(starter) });

export function playMove(match, player, col) {
  const r = play(match.game, player, col);
  if (!r.ok) return r;
  const { winner } = r.game;
  const score = winner ? { ...match.score, [winner]: match.score[winner] + 1 } : match.score;
  return { ok: true, match: { ...match, game: r.game, score } };
}

export function nextRound(match) {
  if (!isOver(match.game)) return { ok: false, reason: "notOver" };
  return { ok: true, match: { ...match, round: match.round + 1, game: newGame(nextStarter(match.game)) } };
}
