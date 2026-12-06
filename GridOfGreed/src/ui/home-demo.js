// Home screen demo: a hand of 4 columns × 3 cards that plays by itself, drawn with the table's own
// card markup (.card > .in > .b/.f) so it shows exactly what the game looks like.
// Loop: deal face down, flip one card at a time; the column holding three equal cards is then
// cleared (its slots turn into .hole, as at the table). Reduced motion: one still, half-flipped hand.

const COLS = 4, ROWS = 3;
const range = (v) => (v < 0 ? "n" : v === 0 ? "z" : v < 5 ? "l" : v < 9 ? "m" : "h");
const rand = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

function deal() {
  const values = Array.from({ length: COLS * ROWS }, () => rand(-2, 12));
  const pair = rand(0, COLS - 1), v = rand(3, 11);                  // one column of three equal cards
  for (let r = 0; r < ROWS; r++) values[pair * ROWS + r] = v;
  return { values, pair };
}

function cardHtml(v) {
  return `<span class="card" data-r="${range(v)}"><span class="in"><span class="b"></span><span class="f">${v}</span></span></span>`;
}

export function startHomeDemo(root) {
  if (!root) return;
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const grid = document.createElement("div");
  grid.className = "grid";
  root.append(grid);

  const render = ({ values }) => {
    grid.innerHTML = values.map(cardHtml).join("");
    return [...grid.children];
  };

  if (still) {
    const hand = deal();
    render(hand).forEach((el, i) => el.classList.toggle("up", i % 3 !== 1));
    return;
  }

  (async () => {
    while (root.isConnected) {
      const hand = deal();
      const cards = render(hand);
      await wait(900);
      // Flip in a shuffled order, but keep the matching column's last card for the end.
      const order = cards.map((_, i) => i).sort(() => Math.random() - 0.5);
      const last = hand.pair * ROWS + rand(0, ROWS - 1);
      order.splice(order.indexOf(last), 1);
      order.push(last);
      for (const i of order.slice(0, order.length - 3)) {          // a few stay hidden: the gamble
        if (!root.isConnected) return;
        while (document.hidden || root.closest("[hidden]")) await wait(500);
        cards[i].classList.add("up");
        await wait(650);
      }
      // Make sure the whole matching column is face up, then clear it.
      for (let r = 0; r < ROWS; r++) {
        const el = cards[hand.pair * ROWS + r];
        if (!el.classList.contains("up")) { el.classList.add("up"); await wait(650); }
      }
      await wait(700);
      for (let r = 0; r < ROWS; r++) cards[hand.pair * ROWS + r].classList.add("cleared");
      await wait(2600);
    }
  })();
}
