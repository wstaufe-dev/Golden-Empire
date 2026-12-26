# Golden Empire — Game Rules

The rules the shared math engine implements. All numeric data lives in
`math/GoldenEmpire.xlsm` (copy without macros: `math/GoldenEmpire.xlsx`). This document describes how that data is used. All
amounts are in credits (cr).

## 1. Layout and wager

- 5 reels × 3 rows, 25 fixed paylines (`Lines` table; row 0 is the top).
- Fixed bet: **80 cr** per paid spin (`Setting: Bet`).
- Denomination: **1¢** per credit (`Setting: Denomination Cents`), so the bet
  is $0.80. The engine works in credits. The game shows the jackpot meters,
  balance, bet, wins and banners in dollars; coin values stay in credits.
- There is no credits-per-line multiplier. Each winning line pays its `Pays`
  table value in credits, and scatter awards are also paid in credits.

## 2. Symbols

| Symbol | Role |
|---|---|
| M1–M4 | High pays |
| F1–F5 | Low pays |
| WW | Wild. Appears on reels 2–5 and substitutes for M1–M4 and F1–F5 only. No pay of its own. |
| SC1 | Scatter. Appears on reels 1–5, at most one visible per reel. |
| MB | Gold coin. Carries a value or a jackpot. Drives Hold & Spin. |

**Jade frames** are not reel symbols. They come from separate overlay reels
that hold only blanks (`GH`) and frames (`FRAME`), one per reel in the base
game and in free games, and one per position in Hold & Spin. A frame can sit
over any symbol. A gold coin under a jade frame is an **imperial coin**.

## 3. Base game spin

0. **MB table draw:** at the start of each base game spin, one MB table is
   drawn from `MB Table Draw`: Low 85, Mid 10, High 5. Every coin value in
   that round comes from the drawn table, including coins in Hold & Spin and
   every Encore, and in any Hold & Spin triggered during its free games.
1. A stop is chosen uniformly on each base reel, and the reel shows that stop
   plus the next 2 positions, wrapping around the end of the strip.
2. **Frame overlay:** a stop is chosen uniformly, and independently, on each
   `Frame Reel1–5` strip (70 stops, 2 frames each). The overlay shows frames
   the same way the reels show symbols. Frames do not change line wins.
3. **Line wins:** each line pays its highest left-to-right combination of
   3, 4 or 5 of a kind, with WW substituting. All line wins are added together.
4. **Scatter:** the number of SC1 symbols anywhere on screen.
   - 3 SC1: 6 free games, no credit award.
   - 4 SC1: 6 free games + 400 cr.
   - 5 SC1: 6 free games + 4000 cr.
5. **Coin values:** every coin that lands, in the base game or free games,
   gets its value at once: one draw from the round's MB table (a credit value,
   Mini, Minor or Major). The value is shown on the coin. Coins pay nothing
   unless Hold & Spin triggers.
6. **Hold & Spin trigger** (N = coins + frames on screen; a coin under a frame
   counts two):
   - N ≥ 6: triggers.
   - 1 ≤ N ≤ 5: one draw on the `HoldnSpin Trigger Draw` table for N
     (Yes weight : No weight). If it says yes (the **random trigger**), items
     are added until N = 6. Each added item is a coin or a frame, drawn from
     `HoldnSpin Top-up Draw` (Coin 50 : Frame 50), and goes on a random
     position that does not yet have one of that kind. An added coin draws its
     value from the round's MB table.
   - Frames on a spin that does not trigger Hold & Spin are for show only.
7. **Order of play** when both features trigger: Hold & Spin first, then free
   games. Base-game frames never carry into free games.
8. **Progressive contribution:** every paid spin adds 0.7% of the bet
   (0.56 cr) to the Major meter and 0.2% of the bet (0.16 cr) to the Grand
   meter.

## 4. Free games

- 6 free games, played on `FG Reel1–5`: the base reels with extra coins per
  reel (in place of low symbols), so roughly 1 in 5 free-game bonuses
  reaches Hold & Spin, with the same pays and no multiplier.
- **Frame overlay:** `FG Frame Reel1–5` (80 stops, 1 frame each), used the
  same way as in the base game.
- **Stacked M1:** every free games reel also carries stacks of 4–6 M1 in a
  row. M1 stops per reel: 25 / 15 / 20 / 28 / 26 (base reels: 10 / 3 / 5 / 8 / 4).
- **Retrigger:** 3 or more SC1 adds 6 more games and pays the same 4 SC1 and
  5 SC1 credit awards.
- Hold & Spin can trigger during free games under the same rules, random
  trigger included. Free games resume when it finishes.
- Free games add nothing to the progressive meters, because no wager is made.

## 5. Hold & Spin

Every position has two layers: a **coin layer** and a **frame layer**.

1. **Start:** the coins and frames on the triggering screen (random-trigger
   items included) carry in at the same positions. Coins keep the values they
   landed with.
2. **Open phase:** while fewer than 6 coins are held (`HnS Countdown Coins`),
   spins are unlimited.
3. **Countdown:** once 6 or more coins are held, the respin counter is 3.
   Any respin that lands a coin or a frame resets it to 3; otherwise it goes
   down by 1.
4. **Each respin:**
   - Every position without a coin spins the coin reel (`HoldnSpin Reel`,
     100 stops, 8 of them coins). One of those positions, picked uniformly,
     uses a *weighted* stop (`HoldnSpin Reel Weights`), on which a coin is
     about 1 in 11 500. The others use a uniform stop. A coin draws its value
     from the round's MB table.
   - Every position without a frame spins the frame reel of the current
     level (`HoldnSpin Frame Reel 1`, `2`, `3`, …; the last one repeats for
     deeper levels).
5. **End of a level:** the counter reaches 0, or all 15 positions hold coins
   (a **blackout**). Every held coin then pays: its credit value, or the
   current value of its Mini, Minor or Major.
6. **Blackout:** pays the Grand and ends the bonus, whatever the level. So
   the Grand pays at most once per bonus.
7. **Hold & Spin Encore:** if the level ends with 6 or more imperial coins
   (`Encore Imperial Count`), Encore follows. The imperial coins stay, as
   plain gold coins with their values. Every frame and every other coin
   clears. The next level then plays from step 3, with the next frame reel,
   and its kept coins pay again at its end. Encore repeats for as long as a
   level ends with 6 or more imperial coins.
8. **Award:** the sum of every level's coin payments, plus the Grand.

| Hold & Spin frame reel | Frame chance per position per respin |
|---|---|
| Level 1 (Hold & Spin) | 39 / 1000 = 3.9% |
| Level 2 (Encore 1) | 34 / 1000 = 3.4% |
| Level 3 and on (Encore 2+) | 36 / 1000 = 3.6% |

Encore levels start with 6 or more coins already held, so their frame reels
are tighter than the first level's.

### MB tables

Low and Mid share the credit values 40 – 4 000. High uses a wider ladder,
160 – 8 000, weighted towards the smaller values.

| Credits | Low | Mid | High |
|---|---|---|---|
| 40 | 5 047 | 4 464 | – |
| 80 | 232 | 285 | – |
| 160 | 62 | 80 | 3 619 |
| 240 | 22 | 30 | 275 |
| 320 | 23 | 34 | 267 |
| 400 | 77 | 117 | 260 |
| 800 | 37 | 73 | 227 |
| 1 200 | 2 | 5 | 197 |
| 1 600 | 3 | 10 | 172 |
| 2 000 | – | – | 151 |
| 2 400 | – | – | 132 |
| 3 200 | – | – | 100 |
| 4 000 | 28 | 435 | 76 |
| 6 000 | – | – | 38 |
| 8 000 | – | – | 19 |
| Mini / Minor / Major | 26 / 8 / 1 | 26 / 8 / 1 | 26 / 8 / 1 |
| **Average credit value** | **76.4 cr** | **379 cr (5.0×)** | **569 cr (7.5×)** |
| **Draw weight** | **85** | **10** | **5** |

Every table's credit weights total 5 533, and each has Mini 26, Minor 8 and
Major 1, so the jackpot odds per coin are the same in all three.

## 6. Jackpots

| Jackpot | Value | Won by |
|---|---|---|
| Mini | 1 000 cr, static | a coin, paid at the end of each level it is held through |
| Minor | 2 500 cr, static | a coin, paid at the end of each level it is held through |
| Major | 50 000 cr reset + 0.7% of each bet | a coin, paid at the end of each level it is held through |
| Grand | 1 000 000 cr reset + 0.2% of each bet | a blackout: 15 coins held in Hold & Spin or an Encore |

- **Paying a progressive:** a progressive pays its current meter value, and
  the meter then resets.
- **Grand on the triggering spin:** with 15 coins on the triggering screen,
  Hold & Spin has no coin positions left to spin. It ends at once and pays
  its coin values plus the Grand.
- **A Major held into an Encore** pays again at the end of that level, at
  the meter's value then (its reset value, if it paid the level before).
- **Meter precision:** meters are kept in hundredths of a credit so that
  increments stay exact integers. Awards are paid in whole credits, rounded down.

## 7. Math summary

Measured over 100 million simulated rounds (seed 20261226), at a bet of
80 cr.

| | Target | Result |
|---|---|---|
| Total RTP | 90% | 89.88% ± 0.34% simulated |
| Base game (lines + scatter pays) | ≈ 35% | 37.0% (exact) |
| Free games trigger | ≈ 1 in 120 | 1 in 121 (exact) |
| Hold & Spin trigger (base game) | ≈ 1 in 120 | 1 in 115 (exact) |
| Natural : random trigger | 50 : 50 | 1 in 234 : 1 in 225 (exact), 49 : 51 |
| Free-game bonuses that reach Hold & Spin | ≈ 1 in 6 | 1 in 5.3 |
| Spins in the unlimited open phase | 3 – 5 | 3.0 on average (in the 78% of bonuses that have one) |
| Encores reached: none / 1 / 2 / 3+ | 50% / 35% / 10% / 5% | 49.9% / 35.8% / 9.6% / 4.7% |

### Where the return comes from

| Source | Return |
|---|---|
| Base game lines + scatter | 37.0% |
| Free games lines + scatter | 14.6% |
| Hold & Spin coin credits (base / in FG) | 27.2% / 4.8% |
| Mini / Minor / Major / Grand | 1.1% / 0.9% / 3.0% / 1.4% |

- Hold & Spin from the base game returns 32.5%, and free games (with their
  Hold & Spin) 20.4%.
- Average Hold & Spin award 37× bet; by table: Low 24×, Mid 96×, High 140×.
- Each level pays about 21× bet on average, so every Encore reached is worth
  about as much again as the first level.
- Jackpots: Mini 1 in 1 100 rounds, Minor 1 in 3 600, Major 1 in 28 000,
  Grand (a blackout) about 1 in 1 million. The Grand hit 97 times in 100M
  rounds, so its share is only approximate.
- Standard deviation per round is about 17× bet; the largest round paid
  20 800× bet.
- Coin values: the Low table pays 40 cr (½× bet) on about 90% of its coins,
  because imperial coins pay again in every Encore.
