/**
 * Presentation adapter. Animates a RoundResult's events in order and shows
 * only values carried by those events; it never recalculates an outcome.
 */
import type { CoinAward, GameConfig, Lock, MbLanding, RoundResult } from '../../../src/engine/index.ts';
import { money } from '../art/theme.ts';
import type { Anim } from '../view/anim.ts';
import type { Background, Banner, Hud, MessageBar, Meters } from '../view/chrome.ts';
import type { DragonBar } from '../view/DragonBar.ts';
import type { GridView } from '../view/GridView.ts';
import type { HnsView } from '../view/HnsView.ts';
import type { Particles } from '../view/Particles.ts';
import { CELL_H, CELL_W, GRID_X, GRID_Y, ROWS } from '../art/theme.ts';

export interface Views {
  background: Background;
  grid: GridView;
  hns: HnsView;
  meters: Meters;
  message: MessageBar;
  banner: Banner;
  hud: Hud;
  bar: DragonBar;
  particles: Particles;
}

const cellCentre = (cell: number) => ({
  x: GRID_X + Math.floor(cell / ROWS) * CELL_W + CELL_W / 2,
  y: GRID_Y + (cell % ROWS) * CELL_H + CELL_H / 2,
});

export class Presenter {
  turbo = false;

  /**
   * @param waitForSpin Resolves when the player presses SPIN. Hold & Spin waits
   *   for it before every respin; `prompt` is shown under the reels meanwhile.
   */
  constructor(
    private readonly cfg: GameConfig,
    private readonly v: Views,
    private readonly anim: Anim,
    private readonly waitForSpin: (prompt: string) => Promise<void>,
  ) {}

  private get t() {
    return this.turbo || this.anim.skipping;
  }

  async present(result: RoundResult): Promise<void> {
    const { v, cfg } = this;
    v.meters.show(result.metersAtStart);
    v.hud.setWin(0);
    v.message.set('');

    let shown = 0;
    let fgTotal = 0;
    let baseStops: number[] = [];
    let baseFrameStops: number[] = [];
    let baseMb: MbLanding[] = [];
    v.grid.setMbTable(result.mbTable);
    let coins = 0;
    let respinsLeft: number | null = 0;
    let hnsRunning = 0;
    const addWin = (n: number) => { shown += n; v.hud.setWin(shown); };

    for (const e of result.events) {
      switch (e.type) {
        case 'spin': {
          if (e.mode === 'base') { baseStops = e.stops; baseFrameStops = e.frameStops; baseMb = e.mbPrizes; }
          else {
            // A slam only speeds up the free game in progress, never the rest of the session.
            this.anim.skipping = false;
            v.message.set(`FREE GAME ${e.freeGame} OF ${fgTotal}`);
          }
          // Each coin and frame that lands sends sparks into the dragon bar as its reel stops.
          const flights: Promise<void>[] = [];
          const items = [...e.mbPrizes.map((m) => m.cell), ...e.frames];
          const onReelStop = items.length
            ? (reel: number) => {
              for (const cell of items) {
                if (Math.floor(cell / ROWS) !== reel) continue;
                // A framed coin is in `items` twice and sends a burst for each layer.
                void v.grid.pulse([cell], 350);
                flights.push(v.particles.burst(cellCentre(cell), v.bar.target, () => v.bar.absorb(), { turbo: this.t, count: 10 }));
              }
            }
            : undefined;
          await v.grid.spin(e.stops, e.grid, e.mbPrizes, this.t, e.frameStops, onReelStop);
          await Promise.all(flights);
          if (e.lineWins.length) {
            addWin(e.lineTotal);
            if (e.mode === 'base') v.message.set(`WIN ${money(e.lineTotal)}`);
            else v.message.set(`FREE GAME ${e.freeGame} OF ${fgTotal} · WIN ${money(e.lineTotal)}`);
            await v.grid.showLineWins(e.lineWins, this.t ? 400 : 1100);
            // Free games play on their own, so give each winning line a moment before the next spin.
            if (e.mode === 'free' && !this.t) await v.grid.cycleLines(e.lineWins, 650);
          }
          if (e.scatterCount >= cfg.fgTriggerCount) {
            addWin(e.scatterPay);
            await v.grid.pulse(cellsOf(e.grid, cfg.scatter), this.t ? 400 : 1000);
            if (e.mode === 'free' && e.freeGamesAwarded) {
              fgTotal += e.freeGamesAwarded;
              await v.banner.show(`+${e.freeGamesAwarded} FREE GAMES`, e.scatterPay ? `+${money(e.scatterPay)}` : '', this.t ? 400 : 1100);
            }
          }
          if (e.hnsTrigger === 'draw') {
            // The random trigger: the bar fills to the top and the dragon adds coins and frames up to six.
            v.message.set('THE DRAGON AWAKENS');
            await v.bar.fillUp(this.t);
            for (const tu of e.topUps) {
              await v.particles.burst(v.bar.mouth, cellCentre(tu.cell), () => {}, { turbo: true, count: 8 });
              await v.grid.addTopUp(tu, this.t ? 120 : 260);
            }
          } else if (!e.hnsTrigger) {
            v.bar.settle();
          }
          if (e.hnsTrigger) {
            const cells = [...new Set([...e.mbPrizes.map((m) => m.cell), ...e.frames, ...e.topUps.map((tu) => tu.cell)])];
            await v.grid.pulse(cells, this.t ? 400 : 1000);
          }
          v.grid.clearWins();
          // A short pause after a free game with no win, so the spins don't run together.
          if (e.mode === 'free' && !e.lineWins.length && !e.scatterPay && !e.hnsTrigger) await this.anim.wait(this.t ? 150 : 550);
          break;
        }

        case 'freeGamesStart':
          this.anim.skipping = false;
          fgTotal = e.games;
          await v.banner.show('FREE GAMES', `${e.games} FREE GAMES`, this.t ? 500 : 1400);
          v.background.draw(true);
          v.grid.setMode('free', baseStops, baseMb, cfg.fgFrameReels.map(() => 0));
          break;

        case 'freeGamesEnd':
          this.anim.skipping = false;
          await v.banner.countUp('FREE GAMES WIN', e.total, this.t ? 400 : 1500);
          v.background.draw(false);
          v.grid.setMode('base', baseStops, baseMb, baseFrameStops);
          v.message.set('');
          break;

        case 'hnsStart':
          await v.banner.show('HOLD & SPIN', e.respins === null ? `COLLECT ${cfg.hnsCountdownCoins} COINS` : `${e.respins} RESPINS`, this.t ? 500 : 1300);
          v.hns.reset(e.mbTable);
          v.hns.visible = true;
          v.bar.setHoldMode(true);
          v.grid.dimExcept(new Set(), 0);
          v.grid.clearExtras();
          await v.hns.place(e.locks, e.frames, this.t ? 30 : 110);
          coins = e.locks.length;
          hnsRunning = 0;
          v.bar.setCollected(coins);
          v.bar.setPearls(e.locks.filter((l) => e.frames.includes(l.cell)).length);
          this.flashJackpots(e.locks);
          respinsLeft = e.respins;
          break;

        case 'hnsRespin': {
          // The player starts every respin.
          await this.waitForSpin(respinsLeft === null
            ? `PRESS SPIN · ${coins} OF ${cfg.hnsCountdownCoins} COINS · SPINS UNLIMITED`
            : `PRESS SPIN · ${respinsLeft} RESPIN${respinsLeft === 1 ? '' : 'S'} LEFT`);
          v.message.set('');
          await v.hns.respin(e, this.t);
          coins += e.newLocks.length;
          v.bar.setCollected(coins);
          v.bar.setPearls(e.imperialCount);
          this.flashJackpots(e.newLocks);
          if (respinsLeft === null && e.respinsLeft !== null) {
            await v.banner.show(`${coins} COINS`, `${e.respinsLeft} RESPINS`, this.t ? 400 : 1000);
          }
          respinsLeft = e.respinsLeft;
          break;
        }

        case 'hnsLevelEnd': {
          const title = e.level === 1 ? 'HOLD & SPIN' : `ENCORE ${e.level - 1}`;
          v.message.set(`${title} · TOTAL ${money(hnsRunning)}`);
          await v.hns.collect(e.awards, (a) => {
            // Every held coin pays at the end of each level: it rolls into the win meter as it is counted.
            hnsRunning += a.amount;
            addWin(a.amount);
            v.message.set(`${title} · TOTAL ${money(hnsRunning)}`);
          }, this.t);
          await this.jackpotAwards(e.awards, e.meters);
          if (e.grand > 0) {
            hnsRunning += e.grand;
            addWin(e.grand);
            v.meters.show(e.meters);
            await v.banner.countUp('GRAND JACKPOT', e.grand, this.t ? 600 : 3000);
            v.message.set(`${title} · TOTAL ${money(hnsRunning)}`);
          }
          if (e.encore) {
            const levelWin = e.creditTotal + e.jackpotTotal;
            await v.banner.countUp(`${title} WIN`, levelWin, this.t ? 400 : 1200);
            await v.bar.flashPearls(this.t);
            await v.banner.show('HOLD & SPIN ENCORE', `${e.imperialCount} IMPERIAL COINS STAY`, this.t ? 500 : 1600);
          }
          break;
        }

        case 'encoreStart':
          await v.hns.encore(e, this.t);
          coins = e.kept.length;
          v.bar.setPearls(0, true);
          v.bar.setCollected(coins);
          respinsLeft = e.respins;
          break;

        case 'hnsEnd': {
          if (hnsRunning !== e.total) console.error(`Hold & Spin showed ${hnsRunning} but paid ${e.total}`);
          await v.banner.countUp('HOLD & SPIN WIN', e.total, this.t ? 400 : 1600);
          // Already in the win meter: each level's coins (and any Grand) were added as they were counted.
          v.meters.show(e.meters);
          v.hns.visible = false;
          v.bar.setHoldMode(false);
          v.grid.dimExcept(new Set(Array.from({ length: 15 }, (_, i) => i)), 1);
          v.message.set('');
          break;
        }

        case 'roundEnd':
          if (shown !== e.totalWin) console.error(`Presentation showed ${shown} but the round paid ${e.totalWin}`);
          v.hud.setWin(e.totalWin);
          if (e.totalWin >= cfg.bet * 20 && !this.t) await v.banner.countUp(bigWinTitle(e.totalWin / cfg.bet), e.totalWin, 2200);
          v.message.set(e.totalWin > 0 ? `WIN ${money(e.totalWin)}` : '');
          break;
      }
    }
  }

  /** A jackpot coin that lands flashes its meter; it pays at the end of the level. */
  private flashJackpots(locks: Lock[]) {
    for (const l of locks) if (l.prize.kind === 'jackpot') void this.v.meters.flash(l.prize.jackpot);
  }

  private async jackpotAwards(awards: CoinAward[], meters: number[]) {
    for (const a of awards) {
      if (a.prize.kind !== 'jackpot') continue;
      const name = this.cfg.jackpots[a.prize.jackpot].name;
      void this.v.meters.flash(a.prize.jackpot);
      await this.v.banner.show(`${name.toUpperCase()} JACKPOT`, money(a.amount), this.t ? 400 : 1300);
    }
    this.v.meters.show(meters);
  }
}

function cellsOf(grid: number[], symbol: number): number[] {
  return grid.flatMap((s, i) => (s === symbol ? [i] : []));
}

function bigWinTitle(x: number): string {
  return x >= 100 ? 'MEGA WIN' : x >= 50 ? 'SUPER WIN' : 'BIG WIN';
}
