/**
 * Hold & Spin board: 15 positions over the reel window.
 *
 * Every position has two layers. A position without a coin spins its own
 * one-row coin reel over the Hold & Spin strip (non-coin symbols heavily
 * dimmed); a position without a jade frame spins a frame reel, shown as a
 * ghost frame sliding over the coin reel. Both stop where the engine says.
 * A coin under a frame shows as an imperial coin. Held coins show the value
 * the engine assigned.
 */
import { Container, Graphics, Sprite } from 'pixi.js';
import type { CoinAward, EncoreStartEvent, GameConfig, HnsRespinEvent, Lock, MbPrize, WeightedTable } from '../../../src/engine/index.ts';
import type { SymbolArt } from '../art/symbols.ts';
import { CELL_H, CELL_W, REELS, ROWS } from '../art/theme.ts';
import { easeInOutSine, easeOutBack, easeOutCubic, linear, type Anim } from './anim.ts';
import { cosmeticLabel, prizeLabel } from './coins.ts';
import { ReelView, type ReelArt } from './ReelView.ts';

const DIM = 0.18;
/**
 * What a frame reel scrolls past: one frame in twelve stops. Display only;
 * the engine draws each frame reel from its level's weighted table and the
 * reel is stopped on a frame or a blank to match.
 */
const FRAME_STRIP = [1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
const blankStop = () => 1 + Math.floor(Math.random() * (FRAME_STRIP.length - 1));

class Slot extends Container {
  readonly bg: Sprite;
  readonly reel: ReelView;
  readonly frameReel: ReelView;
  readonly coin = new Sprite();
  readonly frame = new Sprite();
  readonly marker = new Graphics();
  readonly glint = new Graphics();
  lock: Lock | null = null;
  framed = false;

  constructor(art: SymbolArt, reelArt: ReelArt, frameArt: ReelArt, strip: number[], anim: Anim) {
    super();
    this.bg = new Sprite(art.emptyCell);
    this.reel = new ReelView(strip, reelArt, anim, { rows: 1, nonMoneyAlpha: DIM });
    this.reel.mask = new Graphics().rect(0, 0, CELL_W, CELL_H).fill(0xffffff);
    this.frameReel = new ReelView(FRAME_STRIP, frameArt, anim, { rows: 1 });
    this.frameReel.mask = new Graphics().rect(0, 0, CELL_W, CELL_H).fill(0xffffff);
    for (const s of [this.coin, this.frame]) {
      s.anchor.set(0.5);
      s.position.set(CELL_W / 2, CELL_H / 2);
      s.visible = false;
    }
    this.frame.texture = art.frame;
    this.glint.position.set(CELL_W / 2, CELL_H / 2);
    this.addChild(this.bg, this.reel.mask, this.reel, this.coin, this.frameReel.mask, this.frameReel, this.frame, this.glint, this.marker);
  }
}

export class HnsView extends Container {
  private readonly slots: Slot[] = [];
  private prizeTable: WeightedTable<MbPrize>;
  /** Show which position used the weighted strip (debug). */
  showWeighted = false;

  constructor(private readonly cfg: GameConfig, private readonly art: SymbolArt, private readonly anim: Anim) {
    super();
    this.prizeTable = cfg.mbTables[0].prizes;
    const reelArt: ReelArt = {
      symbol: (s) => art.symbol(cfg.symbols[s]),
      isMoney: (s) => s === cfg.money,
      coin: (l) => art.coinFor(l),
      randomLabel: () => cosmeticLabel(cfg, this.prizeTable),
    };
    const frameArt: ReelArt = {
      symbol: (s) => (s ? art.frame : art.blank),
      isMoney: () => false,
      coin: (l) => art.coinFor(l),
      randomLabel: () => ({ credits: 0 }),
    };
    for (let c = 0; c < REELS * ROWS; c++) {
      const s = new Slot(art, reelArt, frameArt, cfg.hnsReel, anim);
      s.position.set(Math.floor(c / ROWS) * CELL_W, (c % ROWS) * CELL_H);
      this.slots.push(s);
      this.addChild(s);
    }
    this.visible = false;
  }

  /** Clears the board for a new Hold & Spin using MB table `mbTable`. */
  reset(mbTable: number) {
    this.prizeTable = this.cfg.mbTables[mbTable].prizes;
    for (const s of this.slots) {
      s.lock = null;
      s.framed = false;
      s.coin.visible = false;
      s.frame.visible = false;
      s.coin.scale.set(1);
      s.frame.scale.set(1);
      s.coin.alpha = 1;
      s.frame.alpha = 1;
      s.marker.clear();
      s.glint.clear();
      s.alpha = 1;
      this.openCoinReel(s);
      s.frameReel.visible = true;
      s.frameReel.snap(blankStop());
    }
  }

  /** Open coin positions start on a non-coin stop: a coin there would look like one that has landed. */
  private openCoinReel(s: Slot) {
    const blanks = this.cfg.hnsReel.flatMap((sym, i) => (sym === this.cfg.money ? [] : [i]));
    s.reel.visible = true;
    s.reel.alpha = 1;
    // Display-only starting position; each respin lands where the engine says.
    s.reel.setStrip(this.cfg.hnsReel, blanks[Math.floor(Math.random() * blanks.length)]);
  }

  private dressCoin(s: Slot) {
    if (!s.lock) return;
    const label = prizeLabel(this.cfg, s.lock.prize);
    s.coin.texture = s.framed ? this.art.imperialFor(label) : this.art.coinFor(label);
    s.coin.visible = true;
    s.reel.visible = false;
  }

  /** Coins and frames the bonus starts with (from the triggering screen). */
  async place(locks: Lock[], frames: number[], stagger: number) {
    for (const f of frames) { this.slots[f].framed = true; }
    await Promise.all([
      ...locks.map(async (l, i) => {
        await this.anim.wait(i * stagger);
        const s = this.slots[l.cell];
        s.lock = l;
        this.dressCoin(s);
        await this.anim.tween(380, (t) => s.coin.scale.set(0.3 + 0.7 * t), easeOutBack);
      }),
      ...frames.map(async (f, i) => {
        await this.anim.wait(i * stagger);
        await this.showFrame(this.slots[f]);
      }),
    ]);
    await this.glints(locks.filter((l) => frames.includes(l.cell)).map((l) => l.cell));
  }

  private async showFrame(s: Slot) {
    s.framed = true;
    s.frameReel.visible = false;
    s.frame.visible = true;
    if (s.lock) this.dressCoin(s);
    await this.anim.tween(320, (t) => s.frame.scale.set(1.25 - 0.25 * t), easeOutBack);
  }

  /** A short glint over coins that have just become imperial. */
  private async glints(cells: number[]) {
    if (!cells.length) return;
    await this.anim.tween(450, (t) => {
      for (const c of cells) {
        const g = this.slots[c].glint.clear();
        const a = Math.sin(t * Math.PI);
        g.circle(0, 0, 46 + 14 * t).stroke({ width: 4, color: 0x7ff0c8, alpha: 0.8 * a });
        g.moveTo(-40 + 80 * t, -40).lineTo(-60 + 80 * t, 40).stroke({ width: 6, color: 0xffffff, alpha: 0.5 * a });
      }
    }, linear);
    for (const c of cells) this.slots[c].glint.clear();
  }

  /**
   * Spins every open coin reel and frame reel and stops each on the engine's
   * result. Landed coins show their engine value; landed frames lock.
   */
  async respin(e: HnsRespinEvent, turbo: boolean) {
    const lockAt = new Map(e.newLocks.map((l) => [l.cell, l]));
    const coinSpins = e.landed.map(({ cell, stop }, i) => {
      const s = this.slots[cell];
      s.marker.clear();
      if (this.showWeighted && e.weightedCells.includes(cell)) {
        s.marker.roundRect(8, 8, CELL_W - 16, CELL_H - 16, 10).stroke({ width: 3, color: 0xff4d4d });
      }
      const l = lockAt.get(cell);
      const label = l ? prizeLabel(this.cfg, l.prize) : null;
      const reel = Math.floor(cell / ROWS);
      return s.reel.spinTo(stop, [label], (turbo ? 15 : 45) * reel + (turbo ? 0 : (i % 3) * 20), turbo ? 4 : 8 + reel * 2);
    });
    const frameSpins = e.frameLanded.map(({ cell, frame }) => {
      const s = this.slots[cell];
      const reel = Math.floor(cell / ROWS);
      // A ghost frame slides over the coin reel, so the two read apart.
      s.frameReel.alpha = 0.5;
      return s.frameReel.spinTo(frame ? 0 : blankStop(), [null], (turbo ? 15 : 45) * reel + (turbo ? 10 : 60), turbo ? 3 : 6 + reel * 2)
        .then(() => { s.frameReel.alpha = 1; });
    });
    await Promise.all([...coinSpins, ...frameSpins]);
    // Hold what landed: coins pop in, frames snap on.
    const newImperial: number[] = [];
    await Promise.all([
      ...e.newLocks.map(async (l, i) => {
        await this.anim.wait(i * (turbo ? 20 : 90));
        const s = this.slots[l.cell];
        s.lock = l;
        this.dressCoin(s);
        await this.anim.tween(380, (t) => s.coin.scale.set(0.3 + 0.7 * t), easeOutBack);
      }),
      ...e.newFrames.map(async (c, i) => {
        await this.anim.wait(i * (turbo ? 20 : 90));
        await this.showFrame(this.slots[c]);
      }),
    ]);
    for (const c of new Set([...e.newLocks.map((l) => l.cell), ...e.newFrames])) {
      const s = this.slots[c];
      if (s.lock && s.framed) newImperial.push(c);
    }
    await this.glints(newImperial);
  }

  /** Counts each held coin into the total in reading order, calling onAdd with each amount. */
  async collect(awards: CoinAward[], onAdd: (award: CoinAward) => void, turbo: boolean) {
    for (const s of this.slots) { if (!s.lock) s.reel.alpha = 0.4; s.frameReel.visible = false; }
    const order = awards.slice().sort((a, b) => (a.cell % ROWS) - (b.cell % ROWS) || a.cell - b.cell);
    for (const a of order) {
      const s = this.slots[a.cell];
      await this.anim.tween(turbo ? 70 : 200, (t) => s.coin.scale.set(1 + 0.25 * Math.sin(t * Math.PI)), linear);
      onAdd(a);
      s.coin.alpha = 0.55;
    }
    await this.anim.tween(200, () => {}, easeOutCubic);
    for (const s of this.slots) { s.reel.alpha = 1; s.coin.alpha = 1; }
  }

  /**
   * Encore: the coins that were imperial stay as gold coins; every frame and
   * every other coin fades off, and their positions open again.
   */
  async encore(e: EncoreStartEvent, turbo: boolean) {
    const fadeCoins = e.clearedCoins.map((c) => this.slots[c]);
    const fadeFrames = e.clearedFrames.map((c) => this.slots[c]);
    await this.anim.tween(turbo ? 250 : 700, (t) => {
      for (const s of fadeCoins) s.coin.alpha = 1 - t;
      for (const s of fadeFrames) s.frame.alpha = 1 - t;
    }, easeInOutSine);
    for (const s of fadeCoins) {
      s.lock = null;
      s.coin.visible = false;
      s.coin.alpha = 1;
      this.openCoinReel(s);
    }
    for (const s of fadeFrames) {
      s.framed = false;
      s.frame.visible = false;
      s.frame.alpha = 1;
      s.frameReel.visible = true;
      s.frameReel.snap(blankStop());
      this.dressCoin(s); // a kept coin goes back to gold
    }
    for (const s of this.slots) {
      if (!s.lock) s.reel.visible = true;
      if (!s.framed) s.frameReel.visible = true;
    }
  }
}
