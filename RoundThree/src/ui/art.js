// Drawings of each theme's three elements, in element order (e0 beats e1, e1 beats e2, e2 beats e0).
// Inked with currentColor; the .cut parts take the theme's paper color (--cut), so they read as carved out.
const svg = (body) => `<svg viewBox="0 0 100 100" aria-hidden="true">${body}</svg>`;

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
};

// Shown in the ring before a move is known.
export const UNKNOWN = svg('<text x="50" y="70" text-anchor="middle" font-size="64" fill="currentColor" style="font-family: var(--slab)">?</text>');

export const artFor = (theme, e) => (ART[theme] ?? ART.classic)[e];
