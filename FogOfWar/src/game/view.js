// What one player may know: the host sends each player this view and never the match itself, since a fleet hidden only by the page could be read in the browser's tools.
import { other, isOver } from "./rules.js";

export function viewFor(match, player) {
  const them = other(player);
  const { game } = match;
  const base = { size: match.size, round: match.round, score: match.score, me: player, myFleet: match.fleets[player], theyAreReady: !!match.fleets[them] };
  if (!game) return { ...base, phase: "placing" };
  const myShots = game.shots[player];
  const theirFleet = match.fleets[them];
  const over = isOver(game);
  return {
    ...base,
    phase: over ? "over" : "battle",
    starter: game.starter,
    turn: game.turn,
    winner: game.winner,
    myShots,
    theirShots: game.shots[them],
    theirShips: over ? theirFleet : myShots.filter((s) => s.result === "sunk").map((s) => theirFleet[s.ship]),
  };
}
