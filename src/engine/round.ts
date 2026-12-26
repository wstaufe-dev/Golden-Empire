/**
 * The round transaction: one paid spin and every feature it leads to.
 *
 * playRound() takes the wager, plays the base spin, Hold & Spin and free
 * games to completion, and returns the ordered events and the total win.
 * settleRound() later credits that win. Both the playable game and the
 * simulator go through these two calls only.
 */
import type { GameConfig, MbPrize } from './config.ts';
import { cellsWith, countSymbol, evaluateLines, windowFor } from './evaluate.ts';
import type { CoinAward, GameEvent, HnsTrigger, Lock, Mode, RoundResult, SpinEvent, TopUp, WinBreakdown } from './events.ts';
import { randInt, type RandomSource } from './rng.ts';
import { jackpotValue, type EngineState } from './state.ts';

export class SettlementError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SettlementError';
  }
}

/** Optional preconditions for test and demo tools. They still go through the normal rules. */
export interface RoundOptions {
  /** Base-game reel stops to use instead of drawing them. */
  forceBaseStops?: number[];
  /** MB table (index into cfg.mbTables) to use instead of drawing it. */
  forceMbTable?: number;
  /** Base-game frame overlay stops to use instead of drawing them. */
  forceFrameStops?: number[];
  /** Make the random trigger fire if the base spin shows 1..auto-1 items. */
  forceHnsDraw?: boolean;
}

interface Ctx {
  cfg: GameConfig;
  state: EngineState;
  src: RandomSource;
  events: GameEvent[];
  breakdown: WinBreakdown;
  jackpotWins: { jackpot: number; amount: number }[];
  /** MB table (index into cfg.mbTables) drawn for this round. */
  mbTable: number;
}

export function playRound(cfg: GameConfig, state: EngineState, src: RandomSource, opts: RoundOptions = {}): RoundResult {
  if (state.pendingRound !== null) throw new SettlementError(`Round ${state.pendingRound} has not been settled`);
  if (state.credits < cfg.bet) throw new SettlementError(`Insufficient credits: ${state.credits} < bet ${cfg.bet}`);

  const roundId = state.roundsStarted++;
  state.pendingRound = roundId;
  state.credits -= cfg.bet;
  cfg.jackpots.forEach((j, i) => { if (j.progressive) state.meters[i] += j.incrementCenti; });

  // The MB table is drawn at the start of the base game spin and applies to the whole round.
  let mbTable: number;
  if (opts.forceMbTable !== undefined) {
    if (!cfg.mbTables[opts.forceMbTable]) throw new RangeError(`Forced MB table ${opts.forceMbTable} does not exist`);
    mbTable = opts.forceMbTable;
  } else {
    mbTable = cfg.mbTableDraw.pick(src);
  }
  const metersAtStart = state.meters.slice();

  const ctx: Ctx = {
    cfg, state, src, events: [], jackpotWins: [], mbTable,
    breakdown: {
      baseLines: 0, baseScatter: 0, freeLines: 0, freeScatter: 0,
      hnsCreditsBase: 0, hnsCreditsFree: 0, jackpots: cfg.jackpots.map(() => 0),
    },
  };

  const base = spin(ctx, 'base', 0, opts.forceBaseStops, opts.forceFrameStops, opts.forceHnsDraw);
  ctx.breakdown.baseLines += base.lineTotal;
  ctx.breakdown.baseScatter += base.scatterPay;
  // On a double trigger Hold & Spin plays first, then the free games.
  if (base.hnsTrigger) holdAndSpin(ctx, 'base', base);
  if (base.freeGamesAwarded > 0) freeGames(ctx, base.freeGamesAwarded);

  let totalWin = 0;
  for (const e of ctx.events) {
    if (e.type === 'spin') totalWin += e.lineTotal + e.scatterPay;
    else if (e.type === 'hnsEnd') totalWin += e.total;
  }
  ctx.events.push({ type: 'roundEnd', totalWin });

  return {
    roundId,
    bet: cfg.bet,
    mbTable,
    metersAtStart,
    events: ctx.events,
    breakdown: ctx.breakdown,
    totalWin,
    metersAfter: state.meters.slice(),
    jackpotWins: ctx.jackpotWins,
  };
}

/** Credits a played round's win. Rejects results that are stale or already settled. */
export function settleRound(state: EngineState, result: RoundResult): void {
  if (state.pendingRound !== result.roundId)
    throw new SettlementError(`Round ${result.roundId} is not awaiting settlement (pending: ${state.pendingRound})`);
  state.credits += result.totalWin;
  state.pendingRound = null;
}

function drawStops(strips: unknown[][], src: RandomSource, forced: number[] | undefined, label: string): number[] {
  if (!forced) return strips.map((s) => randInt(src, s.length));
  if (forced.length !== strips.length || forced.some((s, r) => !Number.isInteger(s) || s < 0 || s >= strips[r].length))
    throw new RangeError(`Forced ${label} stops ${JSON.stringify(forced)} are out of range`);
  return forced.slice();
}

function spin(ctx: Ctx, mode: Mode, freeGame: number, forcedStops?: number[], forcedFrameStops?: number[], forceDraw = false): SpinEvent {
  const { cfg, src } = ctx;
  const strips = mode === 'base' ? cfg.baseReels : cfg.fgReels;
  const stops = drawStops(strips, src, forcedStops, 'reel');
  const grid = windowFor(cfg, strips, stops);

  const lineWins = evaluateLines(cfg, grid);
  let lineTotal = 0;
  for (const w of lineWins) lineTotal += w.pay;

  const scatterCount = countSymbol(grid, cfg.scatter);
  const scatterPay = cfg.scatterPay[scatterCount];
  const freeGamesAwarded = scatterCount >= cfg.fgTriggerCount ? (mode === 'base' ? cfg.fgAward : cfg.fgRetriggerAward) : 0;

  // Every MB that lands gets its value now, from the round's MB table, so it can be shown on the coin.
  // It is paid only if Hold & Spin triggers (and then locks with this same value).
  const prizeTable = cfg.mbTables[ctx.mbTable].prizes;
  const mbPrizes = cellsWith(grid, cfg.money).map((cell) => ({ cell, prize: prizeTable.pick(src) }));
  const mbCount = mbPrizes.length;

  // Jade frame overlay: its own strip per reel, stopped independently of the symbol reels.
  const frameStrips = mode === 'base' ? cfg.frameReels : cfg.fgFrameReels;
  const frameStops = drawStops(frameStrips, src, forcedFrameStops, 'frame');
  const frames: number[] = [];
  for (let r = 0; r < cfg.reels; r++) {
    const s = frameStrips[r];
    for (let row = 0; row < cfg.rows; row++) if (s[(frameStops[r] + row) % s.length]) frames.push(r * cfg.rows + row);
  }

  // Coins and frames both count; a framed coin counts two.
  const itemCount = mbCount + frames.length;
  let hnsTrigger: HnsTrigger | null = null;
  const topUps: TopUp[] = [];
  if (itemCount >= cfg.hnsAutoTrigger) hnsTrigger = 'auto';
  else if (itemCount > 0 && (forceDraw || randInt(src, cfg.hnsTriggerTotal[itemCount]) < cfg.hnsTriggerYes[itemCount])) {
    hnsTrigger = 'draw';
    // Top up to the trigger count: each item is a coin or a frame, on a random position without one.
    const cells = cfg.reels * cfg.rows;
    const hasCoin = new Array<boolean>(cells).fill(false);
    const hasFrame = new Array<boolean>(cells).fill(false);
    for (const m of mbPrizes) hasCoin[m.cell] = true;
    for (const c of frames) hasFrame[c] = true;
    for (let n = itemCount; n < cfg.hnsAutoTrigger; n++) {
      let coin = cfg.topUpCoin.pick(src);
      let free: number[] = [];
      for (let c = 0; c < cells; c++) if (!(coin ? hasCoin : hasFrame)[c]) free.push(c);
      if (free.length === 0) { // that layer is full: add the other kind
        coin = !coin;
        free = [];
        for (let c = 0; c < cells; c++) if (!(coin ? hasCoin : hasFrame)[c]) free.push(c);
      }
      const cell = free[randInt(src, free.length)];
      if (coin) {
        hasCoin[cell] = true;
        topUps.push({ cell, kind: 'coin', prize: prizeTable.pick(src) });
      } else {
        hasFrame[cell] = true;
        topUps.push({ cell, kind: 'frame' });
      }
    }
  }

  const event: SpinEvent = {
    type: 'spin', mode, freeGame, mbTable: ctx.mbTable, stops, grid, lineWins, lineTotal,
    scatterCount, scatterPay, freeGamesAwarded, mbCount, mbPrizes, frameStops, frames, itemCount, topUps, hnsTrigger,
  };
  ctx.events.push(event);
  return event;
}

function freeGames(ctx: Ctx, awarded: number): void {
  ctx.events.push({ type: 'freeGamesStart', games: awarded });
  let remaining = awarded;
  let played = 0;
  let total = 0;
  while (remaining > 0) {
    remaining--;
    played++;
    const fs = spin(ctx, 'free', played);
    ctx.breakdown.freeLines += fs.lineTotal;
    ctx.breakdown.freeScatter += fs.scatterPay;
    total += fs.lineTotal + fs.scatterPay;
    remaining += fs.freeGamesAwarded;
    if (fs.hnsTrigger) total += holdAndSpin(ctx, 'free', fs);
  }
  ctx.events.push({ type: 'freeGamesEnd', gamesPlayed: played, total });
}

/**
 * Plays Hold & Spin, with any Encores, to completion. Returns its total award.
 *
 * Every position has a coin layer and a frame layer. A position missing a
 * coin spins the coin reel, one missing a frame spins that level's frame
 * reel. While fewer than hnsCountdownCoins coins are held, spins are
 * unlimited; from then on hnsRespins respins count down, reset by any coin
 * or frame that lands. At the end of a level every held coin pays. With
 * encoreImperialCount or more framed (imperial) coins, Encore follows: the
 * imperial coins stay as plain coins, all frames and other coins clear.
 * A blackout (grandMbCount coins) pays the Grand and ends the bonus.
 */
function holdAndSpin(ctx: Ctx, mode: Mode, trigger: SpinEvent): number {
  const { cfg, src } = ctx;
  const cells = cfg.reels * cfg.rows;
  const coin = new Array<Lock | null>(cells).fill(null);
  const frame = new Array<boolean>(cells).fill(false);
  const prizes = cfg.mbTables[ctx.mbTable].prizes;
  let creditTotal = 0;
  let jackpotTotal = 0;
  let grand = 0;
  let openSpins = 0;

  const coinCount = () => coin.reduce((n, c) => n + (c ? 1 : 0), 0);
  const imperialCount = () => coin.reduce((n, c, i) => n + (c && frame[i] ? 1 : 0), 0);
  const startRespins = () => (coinCount() >= cfg.hnsCountdownCoins ? cfg.hnsRespins : null);

  const placed = (cell: number, prize: MbPrize) => { const l: Lock = { cell, prize }; coin[cell] = l; return l; };
  for (const m of trigger.mbPrizes) placed(m.cell, m.prize);
  for (const f of trigger.frames) frame[f] = true;
  for (const t of trigger.topUps) {
    if (t.kind === 'coin') placed(t.cell, t.prize!);
    else frame[t.cell] = true;
  }
  let respins = startRespins();
  ctx.events.push({
    type: 'hnsStart', mode, trigger: trigger.hnsTrigger!, mbTable: ctx.mbTable,
    locks: coin.filter((c): c is Lock => c !== null), frames: frame.flatMap((f, i) => (f ? [i] : [])),
    respins, meters: ctx.state.meters.slice(),
  });

  let level = 1;
  while (true) {
    const frameReel = cfg.hnsFrameReels[Math.min(level, cfg.hnsFrameReels.length) - 1];
    // A level ends when its countdown runs out or every position holds a coin.
    while ((respins === null || respins > 0) && coinCount() < cfg.grandMbCount) {
      const needCoin: number[] = [];
      for (let c = 0; c < cells; c++) if (!coin[c]) needCoin.push(c);

      // Choose which coin reels use the weighted strip: partial Fisher–Yates over `needCoin`.
      const k = Math.min(cfg.hnsWeightedPositions, needCoin.length);
      const order = needCoin.slice();
      for (let i = 0; i < k; i++) {
        const j = i + randInt(src, order.length - i);
        [order[i], order[j]] = [order[j], order[i]];
      }
      const weighted = new Set(order.slice(0, k));

      const landed: { cell: number; stop: number; symbol: number }[] = [];
      const frameLanded: { cell: number; stop: number; frame: boolean }[] = [];
      const newLocks: Lock[] = [];
      const newFrames: number[] = [];
      for (const cell of needCoin) {
        const stop = weighted.has(cell) ? cfg.hnsReelWeights.pickIndex(src) : randInt(src, cfg.hnsReel.length);
        const symbol = cfg.hnsReel[stop];
        landed.push({ cell, stop, symbol });
        if (symbol === cfg.money) newLocks.push(placed(cell, prizes.pick(src)));
      }
      for (let cell = 0; cell < cells; cell++) {
        if (frame[cell]) continue;
        const stop = frameReel.pickIndex(src);
        const f = frameReel.items[stop];
        frameLanded.push({ cell, stop, frame: f });
        if (f) { frame[cell] = true; newFrames.push(cell); }
      }
      if (respins === null) {
        openSpins += level === 1 ? 1 : 0;
        respins = startRespins();
      } else {
        respins = newLocks.length + newFrames.length > 0 ? cfg.hnsRespins : respins - 1;
      }
      ctx.events.push({
        type: 'hnsRespin', level, weightedCells: [...weighted].sort((a, b) => a - b), landed, frameLanded,
        newLocks, newFrames, respinsLeft: respins, imperialCount: imperialCount(),
      });
    }

    // Every held coin pays at the end of the level.
    const awards: CoinAward[] = [];
    let levelCredits = 0;
    let levelJackpots = 0;
    for (const c of coin) {
      if (!c) continue;
      const amount = c.prize.kind === 'credits' ? c.prize.credits : awardJackpot(ctx, c.prize.jackpot);
      if (c.prize.kind === 'credits') levelCredits += amount;
      else levelJackpots += amount;
      awards.push({ cell: c.cell, prize: c.prize, amount, imperial: frame[c.cell] });
    }
    creditTotal += levelCredits;
    jackpotTotal += levelJackpots;
    const imperial = imperialCount();
    const blackout = coinCount() >= cfg.grandMbCount;
    const levelGrand = blackout ? awardJackpot(ctx, cfg.grandJackpot) : 0;
    grand += levelGrand;
    const encore = !blackout && imperial >= cfg.encoreImperialCount;
    ctx.events.push({
      type: 'hnsLevelEnd', level, awards, creditTotal: levelCredits, jackpotTotal: levelJackpots,
      imperialCount: imperial, blackout, grand: levelGrand, encore, meters: ctx.state.meters.slice(),
    });
    if (!encore) break;

    // Encore: imperial coins stay as plain coins; all frames and the other coins clear.
    level++;
    const clearedCoins: number[] = [];
    const clearedFrames: number[] = [];
    for (let c = 0; c < cells; c++) {
      if (coin[c] && !frame[c]) { coin[c] = null; clearedCoins.push(c); }
      if (frame[c]) { frame[c] = false; clearedFrames.push(c); }
    }
    respins = startRespins();
    ctx.events.push({ type: 'encoreStart', level, kept: coin.filter((c): c is Lock => c !== null), clearedCoins, clearedFrames, respins });
  }

  const total = creditTotal + jackpotTotal + grand;
  if (mode === 'base') ctx.breakdown.hnsCreditsBase += creditTotal;
  else ctx.breakdown.hnsCreditsFree += creditTotal;
  ctx.events.push({
    type: 'hnsEnd', mode, mbTable: ctx.mbTable, levels: level, lockedCount: coinCount(), creditTotal, jackpotTotal,
    grand, total, openSpins, meters: ctx.state.meters.slice(),
  });
  return total;
}

/** Pays a jackpot at its current value and resets its meter. */
function awardJackpot(ctx: Ctx, jackpot: number): number {
  const j = ctx.cfg.jackpots[jackpot];
  const amount = jackpotValue(ctx.state, jackpot);
  if (j.progressive) ctx.state.meters[jackpot] = j.resetCenti;
  ctx.breakdown.jackpots[jackpot] += amount;
  ctx.jackpotWins.push({ jackpot, amount });
  return amount;
}

