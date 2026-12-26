# Golden Empire — Handoff

Where the project stands, how to work on it, and what is still open.
Last updated 2026-12-26.

## Links

| | |
|---|---|
| Play (public) | https://wstaufe-dev.github.io/Golden-Empire/ |
| Play offline | `Play Offline.html` in the repository (double-click; no setup) |
| Repository | https://github.com/wstaufe-dev/Golden-Empire (branch `main`) |
| Download as zip | https://github.com/wstaufe-dev/Golden-Empire/archive/refs/heads/main.zip |
| Rules and math | [`docs/RULES.md`](docs/RULES.md) |
| Setup, tools and commands | [`README.md`](README.md) |
| Notes for coding agents | [`AGENTS.md`](AGENTS.md) (Claude also reads [`CLAUDE.md`](CLAUDE.md)) |

## State

Starting point only: a copy of the Golden Fortune prototype (base game,
free games, Hold & Spin, jackpots, Excel tools and simulator unchanged),
renamed, with the tooling added in later prototypes:

- macro workbook `math/GoldenEmpire.xlsm` (Tools tab and Export / Import
  buttons) and its macro-free copy `math/GoldenEmpire.xlsx`;
- `math/goldenempire.config.js` next to the JSON, so `Play Offline.html`
  (committed) picks up a new export without a rebuild;
- the claude.ai artifact build (`npm run build:artifact`);
- built files left out of GitHub's language count.

## Planned design (agreed so far)

Bet, lines and jackpots stay as in Golden Fortune. New:

- **Jade frames** land from overlay reels (blanks and frames only) on all
  five reels in the base game and free games, and on the individual reels in
  Hold & Spin, with their own strips for each Hold & Spin level.
- Frames on the spin that triggers Hold & Spin (base game or free games)
  carry into the bonus at the same positions. Base-game frames never carry
  into free games. On a double trigger, Hold & Spin plays before the free
  games.
- In Hold & Spin, a coin under a frame becomes an **imperial coin**. Six or
  more imperial coins at the end start **Hold & Spin Encore**: the imperial
  coins stay (and pay again at its end), everything else clears, and Encore
  can repeat. The first phase of a level has unlimited spins while fewer than
  6 coins are held.
- The Grand pays once, on the first blackout of 15 coins.
- The **dragon bar** replaces the pot: in the base game and free games it
  fills at random to tease the mystery trigger and fills up when it fires;
  in Hold & Spin, six segments light with imperial coins.
- No jackpot ceilings and no random level-odds awards in this prototype.

Still to settle: the remaining logic questions (trigger counting, free-game
details, per-level strips, blackout handling), then art, then math.

## Rule: original content only

The game's look and names are its own. Its frame features follow
third-party reference material; nothing from that source, its game, its
studio, its characters or its feature names goes into this repository, in
files, file names, commit messages or branch names.
