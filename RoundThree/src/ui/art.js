// Drawings of each theme's three elements, in element order (e0 beats e1, e1 beats e2, e2 beats e0).
// Inked with currentColor; the .cut parts take the theme's paper color (--cut), so they read as carved out.
const svg = (body) => `<svg viewBox="0 0 100 100" aria-hidden="true">${body}</svg>`;

// Pixel art on a 12×12 grid: "#" is a lit pixel.
const pixels = (rows) => `<svg class="pixels" viewBox="0 0 12 12" fill="currentColor" shape-rendering="crispEdges" aria-hidden="true">${
  rows.flatMap((row, y) => [...row].map((c, x) => (c === "#" ? `<rect x="${x}" y="${y}" width="1" height="1"/>` : ""))).join("")}</svg>`;

// Fighter sprites on a 16×17 grid, facing right: "#" takes the player's colour, "w" is the white of the mask, gloves and belt.
const sprite = (rows) => `<svg class="pixels" viewBox="0 0 16 17" fill="currentColor" shape-rendering="crispEdges" aria-hidden="true">${
  rows.flatMap((row, y) => [...row].map((c, x) => (c === "#" ? `<rect x="${x}" y="${y}" width="1" height="1"/>`
    : c === "w" ? `<rect x="${x}" y="${y}" width="1" height="1" fill="#f3efe4"/>` : ""))).join("")}</svg>`;

export const ART = {
  classic: [
    svg('<path d="M14 66 L22 40 L40 24 L64 22 L82 36 L88 60 L78 78 L50 84 L26 80 Z" fill="currentColor"/>'
      + '<path class="cut" d="M40 24 L48 46 L36 58 M64 22 L60 44 L76 56 M48 46 L60 44 M36 58 L50 70 L76 56" fill="none" stroke-width="3.5" stroke-linejoin="round"/>'),
    svg('<path d="M44 58 L82 12 L88 17 L52 64 Z" fill="currentColor"/><path d="M56 58 L18 12 L12 17 L48 64 Z" fill="currentColor"/>'
      + '<circle cx="34" cy="76" r="12" fill="none" stroke="currentColor" stroke-width="7"/><circle cx="66" cy="76" r="12" fill="none" stroke="currentColor" stroke-width="7"/>'
      + '<circle class="cut-fill" cx="50" cy="52" r="4"/>'),
    svg('<path class="cut-fill" d="M24 10 H62 L78 26 V90 H24 Z" stroke="currentColor" stroke-width="6" stroke-linejoin="round"/>'
      + '<path d="M62 10 V26 H78" fill="none" stroke="currentColor" stroke-width="6" stroke-linejoin="round"/>'
      + '<path d="M34 42 H68 M34 54 H68 M34 66 H68 M34 78 H56" stroke="currentColor" stroke-width="5" stroke-linecap="round"/>'),
  ],
  // Manga, in colour: ink outlines, flat washes, screentone shading.
  fuji: [
    svg('<circle cx="82" cy="20" r="9" fill="#f2b632" stroke="currentColor" stroke-width="3"/>'
      + '<path d="M4 86 L38 28 Q50 20 62 28 L96 86 Z" fill="#7fa3cf" stroke="currentColor" stroke-width="5" stroke-linejoin="round"/>'
      + '<path d="M50 37 L57 46 L63 37 L70 41 L96 86 L56 86 Z" fill="url(#r3-dots)"/>'
      + '<path d="M38 28 Q50 20 62 28 L70 41 L63 37 L57 46 L50 37 L43 46 L37 37 L30 41 Z" fill="#f6f1e4"/>'
      + '<path d="M30 41 L37 37 L43 46 L50 37 L57 46 L63 37 L70 41" fill="none" stroke="currentColor" stroke-width="4" stroke-linejoin="round"/>'
      + '<path d="M14 70 H30 M70 74 H88" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>'),
    svg('<g transform="rotate(-38 50 50)" stroke="currentColor" stroke-width="4" stroke-linejoin="round">'
      + '<path d="M6 45 H30 V55 H6 Z" fill="#c23b2c"/>'
      + '<path class="cut-fill" d="M10 50 L13 47 L16 50 L13 53 Z M19 50 L22 47 L25 50 L22 53 Z" stroke="none"/>'
      + '<ellipse cx="33.5" cy="50" rx="3.5" ry="12" fill="#d9a92e"/>'
      + '<path d="M38 45 L80 43.5 Q91 42.5 97 37 Q93 48 80 53.5 L38 55 Z" fill="#e3ebf2"/>'
      + '<path d="M40 51.5 Q62 51 85 48.6 L84 52 Q62 54 40 54 Z" fill="url(#r3-dots)" stroke="none"/></g>'
      + '<path d="M70 10 L78 4 M84 18 L94 14 M76 22 L82 16" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>'),
    svg('<g stroke="currentColor" stroke-width="4" stroke-linejoin="round">'
      + '<rect x="28" y="6" width="14" height="88" rx="3" fill="#9fd17a"/>'
      + '<rect x="55" y="18" width="13" height="76" rx="3" fill="#6fae55"/>'
      + '<path d="M28 32 H42 M28 58 H42 M28 80 H42 M55 42 H68 M55 66 H68"/>'
      + '<path d="M68 42 Q80 30 95 31 Q82 43 68 42 Z M28 58 Q16 48 5 51 Q16 62 28 58 Z M68 66 Q82 60 94 68 Q79 73 68 66 Z" fill="#3f8f4a"/></g>'),
  ],
  // Office pictograms: flat shapes, the cuts show the badge or the card through.
  office: [
    svg('<path d="M18 38 H64 V72 Q64 88 48 88 H34 Q18 88 18 72 Z" fill="currentColor"/>'
      + '<path d="M64 46 H71 Q82 46 82 58 Q82 70 71 70 H64" fill="none" stroke="currentColor" stroke-width="7"/>'
      + '<rect class="cut-fill" x="18" y="49" width="46" height="5"/>'
      + '<path d="M30 30 Q25 24 30 18 Q35 12 30 6 M46 30 Q41 24 46 18 Q51 12 46 6" fill="none" stroke="currentColor" stroke-width="4.5" stroke-linecap="round"/>'),
    svg('<path d="M50 34 Q50 20 64 17 T92 8" fill="none" stroke="currentColor" stroke-width="4.5" stroke-linecap="round"/>'
      + '<rect x="5" y="34" width="90" height="44" rx="6" fill="currentColor"/>'
      + '<path class="cut-fill" d="M12 41h8v8h-8zM24 41h8v8h-8zM36 41h8v8h-8zM48 41h8v8h-8zM60 41h8v8h-8zM72 41h8v8h-8zM84 41h5v8h-5zM12 53h12v8h-12zM28 53h8v8h-8zM40 53h8v8h-8zM52 53h8v8h-8zM64 53h8v8h-8zM76 53h13v8h-13zM12 65h12v7h-12zM28 65h44v7h-44zM76 65h13v7h-13z"/>'),
    svg('<path d="M6 22 H38 L46 31 H94 V86 H6 Z" fill="currentColor"/>'
      + '<path class="cut" d="M6 40 H94" fill="none" stroke-width="3"/>'
      + '<rect class="cut-fill" x="30" y="52" width="40" height="16" rx="2"/>'
      + '<path d="M36 58 H64 M36 63 H54" stroke="currentColor" stroke-width="2.5"/>'),
  ],
  // The battery was redrawn by Valentin: keep it pixel for pixel.
  geek: [
    pixels(["....####....", "..########..", "..########..", "..####...#..", "..###...##..", "..##...###..",
      "..#.....##..", "..####...#..", "..###...##..", "..##..####..", "..#..#####..", "..########.."]),
    pixels([".#........#.", ".##......##.", ".###....###.", ".##########.", "############", "##..####..##",
      "##..####..##", "############", "#####..#####", ".##########.", "..########..", "...######..."]),
    pixels(["............", "...######...", ".##......##.", "#...####...#", "..##....##..", ".#...##...#.",
      "...##..##...", "............", ".....##.....", "....####....", ".....##.....", "............"]),
  ],
  // An original masked fighter in the three poses of the fighting-game triangle: strike, grab, block.
  arcade: [
    sprite(["......####......", ".....######.....", ".....###w#w.....", ".....######.....", "......####......",
      "....#######.....", "...###########ww", "...########...ww", "...######.......", "....####........",
      "....wwww........", "....####........", "...###..##......", "..###....##.....", ".###......##....",
      "###........##...", "##..........###."]),
    sprite(["................", "......####......", ".....######.....", ".....###w#w.....", ".....######.....",
      "......####....ww", "....##########w.", "...######.......", "...##########ww.", "....####.....w..",
      "....wwww........", "....####........", "...###.###......", "..###...###.....", ".###.....###....",
      ".##.......##....", "###.......###..."]),
    sprite(["................", "....####...ww...", "...######.wwww..", "...####w#.wwww..", "...######.####..",
      "....####..####..", "...###########..", "...#########....", "...#######......", "....####........",
      "....wwww........", "....####........", "...########.....", "..###....###....", "..##......##....",
      ".###......###...", "................"]),
  ],
};

// Shown in the ring before a move is known.
export const UNKNOWN = svg('<text x="50" y="70" text-anchor="middle" font-size="64" fill="currentColor" style="font-family: var(--slab)">?</text>');

// A theme can show something other than "?" while the chant plays: the arcade fighters stand in their guard stance.
const WAITING = {
  arcade: sprite([".....####.......", "....######......", "....###w#w......", "....######......", ".....####.......",
    "....######..ww..", "...########www..", "...#######.ww...", "...######.......", "....####........",
    "....wwww........", "....####........", "...###.###......", "...##...###.....", "..###....###....",
    "..##......##....", ".###......###..."]),
};
export const waitingFor = (theme) => WAITING[theme] ?? UNKNOWN;

export const artFor = (theme, e) => (ART[theme] ?? ART.classic)[e];
