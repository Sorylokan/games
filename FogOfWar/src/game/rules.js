// Fog of War rules: fleets, placement and shots. No page, no network: the UI and the host call these functions.

export const FLEETS = { 8: [4, 3, 3, 2], 10: [5, 4, 3, 3, 2], 12: [5, 4, 4, 3, 3, 2] };
// Ships of the same length still get their own name, so "Sunk" can say which one.
export const KINDS = {
  8: ["battleship", "cruiser", "submarine", "destroyer"],
  10: ["carrier", "battleship", "cruiser", "submarine", "destroyer"],
  12: ["carrier", "battleship", "frigate", "cruiser", "submarine", "destroyer"],
};
export const SIZES = Object.keys(FLEETS).map(Number);
export const other = (player) => 3 - player;
export const coinFlip = (rand = Math.random) => (rand() < 0.5 ? 1 : 2);

export const shipCells = ({ row, col, length, horizontal }) =>
  Array.from({ length }, (_, i) => (horizontal ? [row, col + i] : [row + i, col]));

const inside = (size, [r, c]) => r >= 0 && c >= 0 && r < size && c < size;

// Ships may touch by a corner but never by a side; the reason names the first broken rule, so the UI can say what is wrong.
export function layoutProblem(size, ships) {
  const owner = new Map();
  for (const [i, ship] of ships.entries()) {
    for (const cell of shipCells(ship)) {
      if (!inside(size, cell)) return "outside";
      const key = cell.join();
      if (owner.has(key)) return "overlap";
      owner.set(key, i);
    }
  }
  for (const [key, i] of owner) {
    const [r, c] = key.split(",").map(Number);
    for (const [dr, dc] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const n = owner.get(`${r + dr},${c + dc}`);
      if (n !== undefined && n !== i) return "touching";
    }
  }
  return null;
}

// Ships come from the network too, so their shape is checked before anything else.
export function fleetProblem(size, ships) {
  const lengths = FLEETS[size];
  if (!lengths || !Array.isArray(ships) || ships.length !== lengths.length) return "badFleet";
  const wellFormed = ships.every((s, i) => s && s.length === lengths[i] && Number.isInteger(s.row) && Number.isInteger(s.col) && typeof s.horizontal === "boolean");
  return wellFormed ? layoutProblem(size, ships) : "badFleet";
}

// Big ships first, while there is still room; a dead end starts over, which is rare and cheap at these sizes.
export function randomFleet(size, rand = Math.random) {
  for (;;) {
    const ships = [];
    for (const length of FLEETS[size]) {
      for (let tries = 0; tries < 200; tries++) {
        const horizontal = rand() < 0.5;
        const row = Math.floor(rand() * (horizontal ? size : size - length + 1));
        const col = Math.floor(rand() * (horizontal ? size - length + 1 : size));
        const ship = { row, col, length, horizontal };
        if (!layoutProblem(size, [...ships, ship])) { ships.push(ship); break; }
      }
    }
    if (ships.length === FLEETS[size].length) return ships;
  }
}

export function newGame(size, fleets, starter) {
  return { size, fleets, shots: { 1: [], 2: [] }, starter, turn: starter, winner: 0 };
}

export const isOver = (game) => game.winner !== 0;

const shipAt = (ships, row, col) => ships.findIndex((s) => shipCells(s).some(([r, c]) => r === row && c === col));

// shots[p] lists p's shots at the other fleet, with their result, so both views can be rebuilt from the game alone.
export function fire(game, player, row, col) {
  if (isOver(game)) return { ok: false, reason: "over" };
  if (player !== game.turn) return { ok: false, reason: "notYourTurn" };
  if (!Number.isInteger(row) || !Number.isInteger(col) || !inside(game.size, [row, col])) return { ok: false, reason: "badCell" };
  const mine = game.shots[player];
  if (mine.some((s) => s.row === row && s.col === col)) return { ok: false, reason: "alreadyShot" };

  const ships = game.fleets[other(player)];
  const ship = shipAt(ships, row, col);
  const hitCells = new Set([...mine.filter((s) => s.result !== "miss").map((s) => `${s.row},${s.col}`), `${row},${col}`]);
  const sunk = ship >= 0 && shipCells(ships[ship]).every((cell) => hitCells.has(cell.join()));
  const result = ship < 0 ? "miss" : sunk ? "sunk" : "hit";
  const shots = { ...game.shots, [player]: [...mine, { row, col, result, ...(sunk ? { ship } : {}) }] };
  const sunkCount = shots[player].filter((s) => s.result === "sunk").length;
  const winner = sunkCount === ships.length ? player : 0;
  const turn = result === "miss" ? other(player) : player;
  return { ok: true, result, game: { ...game, shots, turn: winner ? player : turn, winner } };
}
