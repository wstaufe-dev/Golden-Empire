# Golden Empire — Handoff

Where the project stands, how to work on it, and what is still open.
Last updated 2026-12-26.

## Links

| | |
|---|---|
| Play (public) | https://wstaufe-dev.github.io/Golden-Empire/ |
| Play in claude.ai (private) | https://claude.ai/artifact/SjvhmAhLHCb74EWBBdU3df |
| Play offline | `Play Offline.html` in the repository (double-click; no setup) |
| Repository | https://github.com/wstaufe-dev/Golden-Empire (branch `main`) |
| Download as zip | https://github.com/wstaufe-dev/Golden-Empire/archive/refs/heads/main.zip |
| Rules and math | [`docs/RULES.md`](docs/RULES.md) |
| Setup, tools and commands | [`README.md`](README.md) |
| Notes for coding agents | [`AGENTS.md`](AGENTS.md) (Claude also reads [`CLAUDE.md`](CLAUDE.md)) |

## State

Playable and tuned. Built from the Golden Fortune prototype (base game,
free games, jackpots, Excel tools, simulator), with:

- **Jade frames** from overlay reels (blanks `GH` and `FRAME` only): one per
  reel in the base game and in free games, one per position in Hold & Spin,
  with its own frame reel per level (the last repeats).
- **Trigger:** 6+ coins and frames combined (a framed coin counts two), or a
  random trigger on 1–5 that tops the screen up to 6 with coins or frames
  (50 : 50). Frames from the triggering spin carry into the bonus.
- **Hold & Spin:** an unlimited open phase until 6 coins are held, then 3
  respins reset by any coin or frame. A coin under a frame is an **imperial
  coin**. Every held coin pays at the end of each level.
- **Hold & Spin Encore:** 6+ imperial coins at the end of a level keep those
  coins (as gold coins, paying again), clear everything else and play
  another level; it repeats. A blackout pays the Grand once and ends the bonus.
- **Dragon bar** in place of the bowl: in the base game and free games it
  may grow at random as coins and frames land (a tease; it never shrinks),
  fills up when the random trigger fires, and resets to 25% after each
  Hold & Spin; in Hold & Spin, six pearls light with imperial coins
  under a COLLECTED counter.
- Macro workbook `math/GoldenEmpire.xlsm` (Tools tab, Export / Import
  buttons; the macro reads and checks the new tables) and its macro-free copy
  `math/GoldenEmpire.xlsx`, with matching math.
- `Play Offline.html`, the claude.ai artifact build, and built files left out
  of GitHub's language count.

Rules and the math summary are in [`docs/RULES.md`](docs/RULES.md):
89.88% ± 0.34% RTP over 100M rounds; Hold & Spin 1 in 115 (natural 1 in 234,
random 1 in 225); Encores 49.9 / 35.8 / 9.6 / 4.7%; open phase 3.0 spins.

## Workbook tables added for this game

| Table | What it holds |
|---|---|
| `Frame Reel1–5` | base-game frame overlay strips (`GH` / `FRAME`) |
| `FG Frame Reel1–5` | free-games frame overlay strips |
| `HoldnSpin Frame Reel 1`, `2`, `3`, … | per-level frame reels (symbol, weight) |
| `HoldnSpin Top-up Draw` | Coin / Frame weights for the random trigger's added items |
| `HoldnSpin Trigger Draw` | random-trigger odds for 1–5 coins + frames (was the coin-only trigger table) |
| Settings | `HnS Auto Trigger Items`, `HnS Countdown Coins`, `Encore Imperial Count` |

## Open items

- **Low coin values:** about 90% of Low coins are 40 cr, because imperial
  coins pay again in every Encore. A richer Low ladder needs RTP from
  elsewhere (Encore depth, the base game, or the free games).
- **Base game is 37.0%**, a little over the ≈ 35% target: removing coins
  from the base reels to make room for frames added low symbols.
- **Hold & Spin is 1 in 115** against ≈ 1 in 120.
- The Excel macro's new checks were written to match `src/engine/config.ts`
  but have not been run in Excel here. The TypeScript exporter and checks
  (what `Export Math Config.bat` runs) were.
- Art is placeholder, drawn in code; the jade frame can be swapped for an
  image (`"frame"` in `web/public/assets/manifest.json`).

## Rule: original content only

The game's look and names are its own. Its frame features follow
third-party reference material; nothing from that source, its game, its
studio, its characters or its feature names goes into this repository, in
files, file names, commit messages or branch names.
