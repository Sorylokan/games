// Three elements in a loop: each beats the next one (0 beats 1, 1 beats 2, 2 beats 0). Themes only give them names and pictures.
export const ELEMENTS = [0, 1, 2];

export const isElement = (e) => ELEMENTS.includes(e);
export const beats = (a, b) => (a + 1) % 3 === b;
export const randomElement = (random = Math.random) => Math.floor(random() * 3);

// null = no move (a sealed choice never opened): it loses to any move, and two of them make a tie.
export function roundSide(a, b) {
  if (a === null || b === null) return a === b ? null : a === null ? 1 : 0;
  return beats(a, b) ? 0 : beats(b, a) ? 1 : null;
}

// A duel: rounds until one side reaches `target` wins. target null = endless, only the host stops it. Ties don't count.
export const newDuel = (target) => ({ target, score: [0, 0], played: 0, last: null, winner: null });

export function playRound(duel, moves) {
  const side = roundSide(moves[0], moves[1]);
  const score = side === null ? duel.score : duel.score.map((s, i) => (i === side ? s + 1 : s));
  const winner = duel.target !== null && side !== null && score[side] >= duel.target ? side : null;
  return { ...duel, score, played: duel.played + 1, last: { moves, side }, winner };
}
