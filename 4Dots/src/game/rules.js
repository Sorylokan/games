// 4dots rules: 7×6 grid, tokens fall to the lowest free cell, 4 in a row wins. No page, no network: the UI and the host call these functions.
export const COLS = 7;
export const ROWS = 6;
export const EMPTY = 0;
export const PLAYERS = [1, 2];

// Row 0 is the bottom row, so a token falls to the lowest empty row of its column.
export const cellIndex = (row, col) => row * COLS + col;

export const other = (player) => 3 - player;

// Heads or tails before the first game: rand is injected so tests and the host decide, never a client.
export const coinFlip = (rand = Math.random) => (rand() < 0.5 ? 1 : 2);

export function newGame(starter) {
  return { board: new Array(COLS * ROWS).fill(EMPTY), starter, turn: starter, moves: [], winner: 0, line: [], draw: false };
}

export const nextStarter = (game) => other(game.starter);

export function landingRow(board, col) {
  for (let row = 0; row < ROWS; row++) if (board[cellIndex(row, col)] === EMPTY) return row;
  return -1;
}

export const legalColumns = (board) => [...Array(COLS).keys()].filter((col) => landingRow(board, col) >= 0);

export const isOver = (game) => game.winner !== 0 || game.draw;

const DIRECTIONS = [[0, 1], [1, 0], [1, 1], [1, -1]];

// A token can close two runs at once, or a run of 5: every aligned cell is kept so the UI can show them all.
export function winningLine(board, row, col) {
  const player = board[cellIndex(row, col)];
  const line = new Set();
  for (const [dr, dc] of DIRECTIONS) {
    const run = [cellIndex(row, col)];
    for (const sign of [1, -1]) {
      let r = row + dr * sign, c = col + dc * sign;
      while (r >= 0 && r < ROWS && c >= 0 && c < COLS && board[cellIndex(r, c)] === player) {
        run.push(cellIndex(r, c));
        r += dr * sign; c += dc * sign;
      }
    }
    if (run.length >= 4) run.forEach((i) => line.add(i));
  }
  return [...line].sort((a, b) => a - b);
}

// A refused move returns a reason instead of throwing, so the host can answer a bad request without crashing; the old game is never modified.
export function play(game, player, col) {
  if (isOver(game)) return { ok: false, reason: "over" };
  if (player !== game.turn) return { ok: false, reason: "notYourTurn" };
  if (!Number.isInteger(col) || col < 0 || col >= COLS) return { ok: false, reason: "badColumn" };
  const row = landingRow(game.board, col);
  if (row < 0) return { ok: false, reason: "columnFull" };

  const board = game.board.slice();
  board[cellIndex(row, col)] = player;
  const line = winningLine(board, row, col);
  const winner = line.length ? player : 0;
  const draw = !winner && board.every((cell) => cell !== EMPTY);
  return {
    ok: true,
    game: { ...game, board, moves: [...game.moves, col], turn: winner || draw ? game.turn : other(player), winner, line, draw },
  };
}
