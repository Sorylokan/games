// The computer opponent: look-ahead search (minimax with alpha-beta pruning); the level only changes how far it looks.
import { COLS, ROWS, EMPTY, cellIndex, landingRow, legalColumns, other, play } from "./rules.js";

export const LEVELS = ["easy", "medium", "hard"];
const MEDIUM_DEPTH = 4;
// Hard looks one move further at a time until its time is spent: few moves are left late in a game, so it then reads to the end.
const HARD_BUDGET_MS = 250;
const WIN = 1_000_000;

// Center first: those moves are usually best, which lets alpha-beta cut far more branches.
const ORDER = [3, 2, 4, 1, 5, 0, 6];

const WINDOWS = [];
for (let r = 0; r < ROWS; r++) {
  for (let c = 0; c < COLS; c++) {
    for (const [dr, dc] of [[0, 1], [1, 0], [1, 1], [1, -1]]) {
      const cells = [0, 1, 2, 3].map((k) => [r + dr * k, c + dc * k]);
      if (cells.every(([rr, cc]) => rr >= 0 && rr < ROWS && cc >= 0 && cc < COLS)) WINDOWS.push(cells.map(([rr, cc]) => cellIndex(rr, cc)));
    }
  }
}

// A threat (3 tokens and one empty cell) weighs more on the row parity that favors its owner: as the grid fills, the starter's threats on rows 1, 3, 5 and the other player's on rows 2, 4, 6 end up unstoppable.
function evaluate(game, me) {
  const { board, starter } = game;
  const them = other(me);
  const goodRow = (player, row) => (row % 2 === 0) === (player === starter);
  let score = 0;
  for (let r = 0; r < ROWS; r++) if (board[cellIndex(r, 3)] === me) score += 3; // the center column is part of the most lines
  for (const w of WINDOWS) {
    let mine = 0, theirs = 0, hole = -1;
    for (const i of w) {
      if (board[i] === me) mine++;
      else if (board[i] === them) theirs++;
      else hole = i;
    }
    if (mine && theirs) continue;
    const holeRow = Math.floor(hole / COLS);
    if (mine === 3) score += goodRow(me, holeRow) ? 12 : 5;
    else if (mine === 2) score += 2;
    if (theirs === 3) score -= goodRow(them, holeRow) ? 12 : 5;
    else if (theirs === 2) score -= 2;
  }
  return score;
}

class OutOfTime extends Error {}

function search(game, depth, alpha, beta, me, deadline) {
  if (game.winner) return game.winner === me ? WIN + depth : -WIN - depth; // + depth: win sooner, lose later
  if (game.draw) return 0;
  if (depth === 0) return evaluate(game, me);
  if (deadline && performance.now() > deadline) throw new OutOfTime();
  const maximizing = game.turn === me;
  let best = maximizing ? -Infinity : Infinity;
  for (const col of ORDER) {
    if (landingRow(game.board, col) < 0) continue;
    const score = search(play(game, game.turn, col).game, depth - 1, alpha, beta, me, deadline);
    if (maximizing) { best = Math.max(best, score); alpha = Math.max(alpha, score); }
    else { best = Math.min(best, score); beta = Math.min(beta, score); }
    if (alpha >= beta) break;
  }
  return best;
}

// Every root move gets a full window, so equal scores really are equal and the tie can be broken at random.
function bestMoves(game, depth, deadline) {
  const me = game.turn;
  let best = -Infinity, bests = [];
  for (const col of ORDER) {
    if (landingRow(game.board, col) < 0) continue;
    const score = search(play(game, me, col).game, depth - 1, -Infinity, Infinity, me, deadline);
    if (score > best) { best = score; bests = [col]; }
    else if (score === best) bests.push(col);
  }
  return { best, bests };
}

const winningMove = (game, player) => legalColumns(game.board).find((col) => play({ ...game, turn: player }, player, col).game.winner === player);

export function chooseMove(game, level, rand = Math.random) {
  const pick = (list) => list[Math.floor(rand() * list.length)];
  if (level === "easy") return winningMove(game, game.turn) ?? pick(legalColumns(game.board));
  if (level === "medium") return pick(bestMoves(game, MEDIUM_DEPTH).bests);

  const deadline = performance.now() + HARD_BUDGET_MS;
  const empty = game.board.filter((cell) => cell === EMPTY).length;
  let bests = bestMoves(game, 1).bests;
  for (let depth = 2; depth <= empty; depth++) {
    try {
      const found = bestMoves(game, depth, deadline);
      bests = found.bests;
      if (Math.abs(found.best) >= WIN) break; // a forced win or loss is already seen: looking further changes nothing
    } catch (e) {
      if (e instanceof OutOfTime) break;
      throw e;
    }
  }
  return pick(bests);
}
