/**
 * The 5 × 3 reel window: reels, the jade frame overlay reels on top of them,
 * win highlights and anticipation glow.
 */
import { Container, Graphics, Sprite, type Texture } from 'pixi.js';
import type { GameConfig, LineWin, MbLanding, MbPrize, TopUp, WeightedTable } from '../../../src/engine/index.ts';
import type { SymbolArt } from '../art/symbols.ts';
import { C, CELL_H, CELL_W, GRID_H, GRID_W, REELS, ROWS } from '../art/theme.ts';
import { easeInOutSine, type Anim } from './anim.ts';
import { cosmeticLabel, prizeLabel } from './coins.ts';
import { ReelView, type CoinLabel, type ReelArt } from './ReelView.ts';

export class GridView extends Container {
  readonly reels: ReelView[] = [];
  /** Jade frame overlay: one see-through reel per column, stopping with the symbol reel under it. */
  readonly frameReels: ReelView[] = [];
  private readonly frameLayer = new Container();
  /** Items a random trigger adds, shown over the cells until Hold & Spin takes over. */
  private readonly extras = new Container();
  private frameStops: number[];
  private frameMode: 'base' | 'free' = 'base';
  private readonly back = new Graphics();
  private readonly glow = new Graphics();
  private readonly lineLayer = new Graphics();
  private stops: number[];
  /** MB table used for cosmetic values on coins that scroll past. */
  private prizeTable: WeightedTable<MbPrize>;

  constructor(private readonly cfg: GameConfig, private readonly art: SymbolArt, private readonly anim: Anim) {
    super();
    this.stops = cfg.baseReels.map(() => 0);
    this.frameStops = cfg.frameReels.map(() => 0);
    this.drawBack(false);
    this.addChild(this.back, this.glow);
    this.prizeTable = cfg.mbTables[0].prizes;
    const reelArt: ReelArt = {
      symbol: (s) => art.symbol(cfg.symbols[s]),
      isMoney: (s) => s === cfg.money,
      coin: (l) => art.coinFor(l),
      randomLabel: () => cosmeticLabel(cfg, this.prizeTable),
    };
    for (let r = 0; r < REELS; r++) {
      const reel = new ReelView(cfg.baseReels[r], reelArt, anim);
      reel.x = r * CELL_W;
      const mask = new Graphics().rect(r * CELL_W, 0, CELL_W, GRID_H).fill(0xffffff);
      reel.mask = mask;
      this.addChild(mask, reel);
      this.reels.push(reel);
    }
    const frameArt: ReelArt = {
      symbol: (s) => (s ? art.frame : art.blank),
      isMoney: () => false,
      coin: (l) => art.coinFor(l),
      randomLabel: () => ({ credits: 0 }),
    };
    for (let r = 0; r < REELS; r++) {
      const fr = new ReelView(toStrip(cfg.frameReels[r]), frameArt, anim);
      fr.x = r * CELL_W;
      const mask = new Graphics().rect(r * CELL_W, 0, CELL_W, GRID_H).fill(0xffffff);
      fr.mask = mask;
      this.frameLayer.addChild(mask, fr);
      this.frameReels.push(fr);
    }
    this.addChild(this.frameLayer, this.extras, this.lineLayer);
  }

  private frameStrips(mode = this.frameMode) {
    return (mode === 'base' ? this.cfg.frameReels : this.cfg.fgFrameReels).map(toStrip);
  }

  /** Shows `texture` over a cell (a random trigger's added coin or frame). */
  async addExtra(cell: number, texture: Texture, ms: number) {
    const sp = new Sprite(texture);
    sp.anchor.set(0.5);
    sp.position.set(Math.floor(cell / ROWS) * CELL_W + CELL_W / 2, (cell % ROWS) * CELL_H + CELL_H / 2);
    this.extras.addChild(sp);
    await this.anim.tween(ms, (t) => sp.scale.set(0.3 + 0.7 * t), easeInOutSine);
  }

  /** Shows a random trigger's added coin or frame on its cell. */
  addTopUp(t: TopUp, ms: number) {
    return this.addExtra(t.cell, t.kind === 'coin' ? this.art.coinFor(prizeLabel(this.cfg, t.prize!)) : this.art.frame, ms);
  }

  clearExtras() {
    this.extras.removeChildren().forEach((c) => c.destroy());
  }

  /** The cell's frame overlay sprite (valid when stopped). */
  frameSpriteAt(cell: number): Container {
    return this.frameReels[Math.floor(cell / ROWS)].spriteAt(cell % ROWS);
  }

  drawBack(free: boolean) {
    const g = this.back.clear();
    g.roundRect(-14, -14, GRID_W + 28, GRID_H + 28, 18).fill(C.goldDark)
      .roundRect(-10, -10, GRID_W + 20, GRID_H + 20, 16).fill(free ? C.cellBgFree : C.cellBg)
      .roundRect(-14, -14, GRID_W + 28, GRID_H + 28, 18).stroke({ width: 3, color: C.gold });
    for (let r = 1; r < REELS; r++) g.moveTo(r * CELL_W, 0).lineTo(r * CELL_W, GRID_H).stroke({ width: 1, color: C.goldDark, alpha: 0.5 });
  }

  /** Which MB table the current round uses (for cosmetic coin values). */
  setMbTable(index: number) {
    this.prizeTable = this.cfg.mbTables[index].prizes;
  }

  private toLabel(p: MbPrize): CoinLabel {
    return prizeLabel(this.cfg, p);
  }

  /** Coin labels for each reel's three visible rows (null where there is no MB). */
  private landedLabels(mbPrizes: MbLanding[]): (CoinLabel | null)[][] {
    const out = this.reels.map(() => new Array<CoinLabel | null>(ROWS).fill(null));
    for (const m of mbPrizes) out[Math.floor(m.cell / ROWS)][m.cell % ROWS] = this.toLabel(m.prize);
    return out;
  }


  setMode(mode: 'base' | 'free', stops = this.stops, mbPrizes: MbLanding[] = [], frameStops = this.frameStops) {
    const strips = mode === 'base' ? this.cfg.baseReels : this.cfg.fgReels;
    const labels = this.landedLabels(mbPrizes);
    this.reels.forEach((reel, r) => reel.setStrip(strips[r], stops[r] % strips[r].length, labels[r]));
    this.stops = stops.slice();
    this.frameMode = mode;
    const fs = this.frameStrips(mode);
    this.frameReels.forEach((fr, r) => fr.setStrip(fs[r], frameStops[r] % fs[r].length));
    this.frameStops = frameStops.slice();
    this.drawBack(mode === 'free');
  }

  spriteAt(cell: number): Container {
    return this.reels[Math.floor(cell / ROWS)].spriteAt(cell % ROWS);
  }

  /** Spin all reels to `stops`. Adds anticipation when the scatter could still trigger. */
  async spin(stops: number[], grid: number[], mbPrizes: MbLanding[], turbo: boolean, frameStops: number[], onReelStop?: (reel: number) => void) {
    this.clearWins();
    this.clearExtras();
    const labels = this.landedLabels(mbPrizes);
    const need = this.cfg.fgTriggerCount;
    const scatterBefore = (reel: number) => {
      let n = 0;
      for (let r = 0; r < reel; r++) for (let row = 0; row < ROWS; row++) if (grid[r * ROWS + row] === this.cfg.scatter) n++;
      return n;
    };
    let extra = 0;
    const spins = this.reels.map((reel, r) => {
      const anticipate = !turbo && scatterBefore(r) >= need - 1;
      if (anticipate) extra += 22;
      const distance = (turbo ? 6 : 12) + r * (turbo ? 2 : 5) + extra;
      const fr = this.frameReels[r];
      // The frame overlay spins as a ghost over its reel and stops with it, then shows solid.
      fr.alpha = 0.45;
      const frameSpin = fr.spinTo(frameStops[r], [null, null, null], r * (turbo ? 20 : 70), distance);
      return Promise.all([reel.spinTo(stops[r], labels[r], r * (turbo ? 20 : 70), distance, anticipate ? () => this.showGlow(r) : undefined), frameSpin])
        .then(() => { fr.alpha = 1; onReelStop?.(r); });
    });
    await Promise.all(spins);
    this.glow.clear();
    this.stops = stops.slice();
    this.frameStops = frameStops.slice();
  }

  snapTo(stops: number[], mbPrizes?: MbLanding[], frameStops?: number[]) {
    const labels = mbPrizes ? this.landedLabels(mbPrizes) : null;
    this.reels.forEach((reel, r) => reel.snap(stops[r], labels?.[r]));
    this.stops = stops.slice();
    if (frameStops) {
      this.frameReels.forEach((fr, r) => fr.snap(frameStops[r]));
      this.frameStops = frameStops.slice();
    }
    this.glow.clear();
  }

  private showGlow(reel: number) {
    this.glow.clear().roundRect(reel * CELL_W + 2, -6, CELL_W - 4, GRID_H + 12, 12).fill({ color: C.gold, alpha: 0.18 })
      .roundRect(reel * CELL_W + 2, -6, CELL_W - 4, GRID_H + 12, 12).stroke({ width: 4, color: C.goldLight, alpha: 0.9 });
  }

  /** Draws the winning lines and pulses their symbols. */
  async showLineWins(wins: LineWin[], ms: number) {
    const g = this.lineLayer.clear();
    const cells = new Set<number>();
    for (const w of wins) {
      const rows = this.cfg.lines[w.line];
      const pts = rows.map((row, r) => [r * CELL_W + CELL_W / 2, row * CELL_H + CELL_H / 2] as const);
      g.moveTo(pts[0][0] - CELL_W / 2, pts[0][1]);
      for (const [x, y] of pts) g.lineTo(x, y);
      g.lineTo(pts[4][0] + CELL_W / 2, pts[4][1]);
      g.stroke({ width: 5, color: lineColor(w.line), alpha: 0.9, join: 'round', cap: 'round' });
      for (let r = 0; r < w.count; r++) cells.add(r * ROWS + rows[r]);
    }
    await this.pulse([...cells], ms);
  }

  /** Shows each winning line on its own, one after another. */
  async cycleLines(wins: LineWin[], perLineMs: number) {
    for (const w of wins) await this.showLineWins([w], perLineMs);
    this.clearWins();
  }

  async pulse(cells: number[], ms: number) {
    const sprites = cells.map((c) => this.spriteAt(c));
    await this.anim.tween(ms, (t) => {
      const s = 1 + 0.12 * Math.sin(t * Math.PI * 3) ** 2;
      for (const sp of sprites) sp.scale.set(s);
    }, easeInOutSine);
    for (const sp of sprites) sp.scale.set(1);
  }

  clearWins() {
    this.lineLayer.clear();
  }

  /** Dims every cell except `keep` (used when entering Hold & Spin). */
  dimExcept(keep: Set<number>, alpha: number) {
    for (let c = 0; c < REELS * ROWS; c++) this.spriteAt(c).alpha = keep.has(c) ? 1 : alpha;
    this.frameLayer.visible = alpha > 0;
    this.extras.visible = alpha > 0;
  }
}

const LINE_COLORS = [0xffe066, 0xff6b6b, 0x6bffb0, 0x6bc5ff, 0xd27bff, 0xffa94d, 0xffffff];
const lineColor = (i: number) => LINE_COLORS[i % LINE_COLORS.length];

/** A frame overlay strip as reel symbols: 1 = frame, 0 = blank. */
const toStrip = (s: boolean[]) => s.map((f) => (f ? 1 : 0));
