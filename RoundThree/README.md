# Round Three

Rock-paper-scissors as a duel or a tournament of 3 to 12 players, online (peer to peer) or against the computer.
Plain JavaScript modules, no build step.

## Run

Serve the folder (ES modules don't load from `file://`), e.g. `npx serve .` or VS Code Live Server.
Tests: `node --test` (Node 20+).

## Layout

- `src/game/`: pure rules, no DOM or network. `rules.js` (three elements in a loop, a duel), `tournament.js` (single elimination, byes in the first round only). A duel is a two-player tournament.
- `src/networking/`: the host's browser is the referee (`host-authority.js`). Moves are sealed (`seal.js`: a hash first, the move once both are locked in), so the host can't peek either.
- `src/ui/`: the page. Themes are trios of elements; their names and sentences are in `locales/` (`theme.<id>.*`).
- `locales/`: one file per language, English is the reference.

## Add a language

See [TRANSLATING.md](../TRANSLATING.md): copy `locales/en.json` to `locales/<code>.json`, translate it, and add one line to `LANGS` in `src/i18n.js`.
