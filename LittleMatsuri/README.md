# Little Matsuri

A small logic puzzle under the lanterns. The grid is split into colored districts: hang one lantern in
each district, with exactly one per row and one per column, and never two lanterns touching, not even
diagonally. Get it right and the whole district lights up. Grids go from 6×6 to 10×10, and each one is
new.

**Play:** https://sorylokan.github.io/games/LittleMatsuri/

## How to play

- Click or tap a cell: lantern, then cross, then empty. Right click puts a cross directly.
- Cells a lantern rules out (its row, column, district and neighbors) are crossed automatically.
- Lanterns that break a rule are highlighted.
- Three hints per grid, two minutes apart. A hint crosses out the cells of one row or column where no
  solution can have a lantern; a lantern you placed on one of them turns red.

## Run locally

ES modules don't load from `file://`. Serve the **repository root** (so the back-to-catalog link works)
and open `/LittleMatsuri/`:

```bash
npx serve .
```

Tests (Node 18+), from this folder: `npm test`, or a single file with `node --test tests/rules.test.js`.

## Layout

```
index.html            page: settings, size picker, grid, rules
locales/              UI text, one file per language (fr.json, en.json)
assets/               app icons
src/
  game/               pure, no DOM
    rules.js          marks, conflicts, automatic crosses, win check, solution search
    generator.js      endless grids (and a seeded daily grid, not used by the page yet)
    hints.js          sure crosses, read from the grid alone
    random.js         seeded random generator
  ui/                 page wiring, preferences (theme, keep screen on), base styles
    themes/           one module + one stylesheet per theme; index.js is the registry
  i18n.js             languages, translator, HTML translation (same module in every game)
tests/                node tests (rules, generator, languages)
```

Every grid can be solved: lanterns are placed first, districts are grown around them, then the
lanterns are taken away. Districts grown this way can allow several solutions, so the generator tries
up to 300 layouts and keeps the one with the fewest (almost always a single one on 6×6 and 7×7). Any
valid layout wins, not only the one the grid was built from. A big grid can take about a second on a
phone, so the next grid of the same size is prepared in the background while you play.

## Themes

Classic (lanterns), Vegetable garden (carrots), Flower garden (sprouts) and Fox den (foxes). A theme
changes the look and the story, never the rules. To add one:
1. `src/ui/themes/<id>.js`: its piece, and `wave` (whether a win lights the grid in a wave);
2. `src/ui/themes/<id>.css`, linked in `index.html`;
3. a line in `src/ui/themes/index.js` (order there = order in the ⚙ menu);
4. in each `locales/` file: its name under `theme.<id>`, and its own texts under `<id>.rules.*`,
   `<id>.win.text` and `<id>.ui.cellLantern`.

## Languages

English and French, through `src/i18n.js`. All texts, theme texts included, are in `locales/`;
`en.json` is the reference and missing keys fall back to it. To add a language, see
[TRANSLATING.md](../TRANSLATING.md). `tests/locales.test.js` flags any key or `{variable}` that
differs between files.
