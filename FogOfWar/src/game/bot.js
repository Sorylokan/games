// The computer opponent works from its own view only (its shots and the ships it sank), so it never knows more than a player would.
import { FLEETS, shipCells } from "./rules.js";

export const LEVELS = ["easy", "medium", "hard"];

const SIDES = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const key = (r, c) => `${r},${c}`;

function knowledge({ size, myShots, theirShips }) {
  const shot = new Set(myShots.map((s) => key(s.row, s.col)));
  const sunkCells = new Set(theirShips.flatMap((s) => shipCells(s).map(([r, c]) => key(r, c))));
  // No ship touches another by a side, so the water around a sunk ship is known to be empty.
  const empty = new Set();
  for (const k of sunkCells) {
    const [r, c] = k.split(",").map(Number);
    for (const [dr, dc] of SIDES) empty.add(key(r + dr, c + dc));
  }
  const open = [];
  for (let r = 0; r < size; r++) for (let c = 0; c < size; c++) if (!shot.has(key(r, c))) open.push([r, c]);
  const hits = myShots.filter((s) => s.result === "hit" && !sunkCells.has(key(s.row, s.col))).map((s) => [s.row, s.col]);
  const left = [...FLEETS[size]];
  for (const s of theirShips) left.splice(left.indexOf(s.length), 1);
  return { size, shot, empty, open, hits, left };
}

const pick = (list, rand) => list[Math.floor(rand() * list.length)];
const isFree = (k, [r, c]) => r >= 0 && c >= 0 && r < k.size && c < k.size && !k.shot.has(key(r, c));
const neighbours = (k, cells) => cells.flatMap(([r, c]) => SIDES.map(([dr, dc]) => [r + dr, c + dc])).filter((cell) => isFree(k, cell));

function easy(k, rand) {
  const around = neighbours(k, k.hits);
  return pick(around.length ? around : k.open, rand);
}

// Two hits in a line give the ship's direction: only the two ends of that line are worth a shot.
function follow(k) {
  const useful = (cell) => !k.empty.has(key(...cell));
  for (const [r, c] of k.hits) {
    for (const [dr, dc] of [[0, 1], [1, 0]]) {
      if (!k.hits.some(([hr, hc]) => hr === r + dr && hc === c + dc)) continue;
      let [a, b] = [[r, c], [r, c]];
      while (k.hits.some(([hr, hc]) => hr === a[0] - dr && hc === a[1] - dc)) a = [a[0] - dr, a[1] - dc];
      while (k.hits.some(([hr, hc]) => hr === b[0] + dr && hc === b[1] + dc)) b = [b[0] + dr, b[1] + dc];
      const ends = [[a[0] - dr, a[1] - dc], [b[0] + dr, b[1] + dc]].filter((cell) => isFree(k, cell) && useful(cell));
      if (ends.length) return ends;
    }
  }
  return neighbours(k, k.hits).filter(useful);
}

// A checkerboard is enough to find every ship of 2 cells or more, so hunting skips half the grid.
function medium(k, rand) {
  const targets = k.hits.length ? follow(k) : [];
  if (targets.length) return pick(targets, rand);
  const useful = k.open.filter(([r, c]) => !k.empty.has(key(r, c)));
  const checker = useful.filter(([r, c]) => (r + c) % 2 === 0);
  return pick(checker.length ? checker : useful.length ? useful : k.open, rand);
}

// Counts every way the remaining ships could still lie; a placement through known hits is far more likely, since a hit ship is still there.
function hard(k, rand) {
  const hitSet = new Set(k.hits.map(([r, c]) => key(r, c)));
  const weight = new Map();
  for (const length of new Set(k.left)) {
    for (const horizontal of [true, false]) {
      for (let row = 0; row < k.size; row++) {
        for (let col = 0; col < k.size; col++) {
          const cells = shipCells({ row, col, length, horizontal });
          if (!cells.every(([r, c]) => r < k.size && c < k.size && !k.empty.has(key(r, c)) && (!k.shot.has(key(r, c)) || hitSet.has(key(r, c))))) continue;
          const covered = cells.filter(([r, c]) => hitSet.has(key(r, c))).length;
          if (k.hits.length && !covered) continue;
          const w = covered ? 50 ** covered : 1;
          for (const [r, c] of cells) if (!k.shot.has(key(r, c))) weight.set(key(r, c), (weight.get(key(r, c)) ?? 0) + w);
        }
      }
    }
  }
  let best = [];
  let top = 0;
  for (const cell of k.open) {
    const w = weight.get(key(...cell)) ?? 0;
    if (w > top) { top = w; best = [cell]; } else if (w === top && w > 0) best.push(cell);
  }
  return best.length ? pick(best, rand) : medium(k, rand);
}

export function chooseShot(view, level, rand = Math.random) {
  const k = knowledge(view);
  const [row, col] = (level === "easy" ? easy : level === "medium" ? medium : hard)(k, rand);
  return { row, col };
}
