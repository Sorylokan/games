# 4dots

Four in a row, in the browser, with no server. Drop your tokens into a 7×6 grid and line up 4 before
the other player: across, up or diagonally. Play online against a friend, or against the computer
(easy, medium, hard). A coin flip decides who starts, then the first player alternates each game.

**Play:** https://sorylokan.github.io/games/4Dots/

## How online play works

Games are peer-to-peer (WebRTC through [Trystero](https://github.com/dmotz/trystero), loaded from a CDN).
The host creates a room and shares the code or the invite link (`#salle=ABCD-1234`); the room code is
hidden by default, for streamers. The host's browser runs the rules and sends the whole state to the guest
(nothing is hidden in this game). A guest who drops out can reload and take their seat back; the other
player sees a banner while they wait.

## Run locally

ES modules don't load from `file://`. Serve the **repository root** (so the back-to-catalog link works)
and open `/4Dots/`:

```bash
npx serve .
```

Tests (Node 20+), from this folder: `node --test`, or a single file with `node --test tests/bot.test.js`.

## Layout

```
index.html            page: home, room, table
locales/              UI text, one file per language (fr.json, en.json)
assets/               app icons
src/
  game/               rules, match score and the computer opponent: pure, no DOM, no network
  networking/         Trystero transport, rooms, host authority, sessions
  ui/                 screens, preferences, synthesized sounds and music, styles
    themes/           one stylesheet per visual theme
tests/                node tests (rules, bot, match, host authority, languages)
```

The rules never mutate their input: `play(game, player, col)` returns `{ ok: true, game }` or
`{ ok: false, reason }`. The computer uses minimax with alpha-beta pruning; the hard level deepens its
search until a time budget runs out.

## Languages

English and French, through `src/i18n.js` (the same module in every game of this repo). To add one:
copy `locales/en.json` to `locales/xx.json`, translate the values (not the keys), and add
`xx: "Language name"` to `LANGS` in `src/i18n.js`. Missing keys fall back to English, and
`tests/locales.test.js` flags any key or `{variable}` that differs between files.
Full guide: [TRANSLATING.md](../TRANSLATING.md).

## Themes

Three themes: Acid (melting dots and rings), Poster and Risograph. A theme is a stylesheet in
`src/ui/themes/` (`[data-theme="…"]`), a line in `THEMES` (`src/ui/themes/index.js`), its name
`theme.<id>` in each `locales/` file, and a music style in `src/ui/sound.js`.
