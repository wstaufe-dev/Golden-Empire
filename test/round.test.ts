import { describe, expect, it } from 'vitest';
import {
  breakdownTotal, cashIn, cashOut, createState, playRound, MersenneTwister, SettlementError, settleRound,
  type GameConfig, type GameEvent, type HnsRespinEvent, type RawConfig,
} from '../src/engine/index.ts';
import { customConfig, realConfig } from './helpers.ts';

const BIG = 1e12;

/** Base reels where every stop shows the given symbol on each reel (3-stop strips). */
const solidReels = (...perReel: string[]) => perReel.map((s) => [s, s, s]);
const play = (cfg: GameConfig, seed = 1, state = createState(cfg, BIG)) => {
  const result = playRound(cfg, state, new MersenneTwister(seed));
  settleRound(state, result);
  return { result, state };
};
/** Overlay strips with no frames, so a scenario's coins alone decide the trigger. */
const noFrames = (r: RawConfig) => {
  r.frameReels = r.frameReels.map(() => ['GH', 'GH', 'GH']);
  r.fgFrameReels = r.fgFrameReels.map(() => ['GH', 'GH', 'GH']);
};
const ofType = <T extends GameEvent['type']>(events: GameEvent[], t: T) =>
  events.filter((e): e is Extract<GameEvent, { type: T }> => e.type === t);

describe('wager, meters and settlement', () => {
  const cfg = realConfig();

  it('debits the bet and credits the win only on settlement', () => {
    const state = createState(cfg, 1000);
    const result = playRound(cfg, state, new MersenneTwister(3));
    expect(state.credits).toBe(1000 - cfg.bet);
    settleRound(state, result);
    expect(state.credits).toBe(1000 - cfg.bet + result.totalWin);
  });

  it('adds 0.56 cr to Major and 0.16 cr to Grand per paid spin', () => {
    const state = createState(cfg, BIG);
    const major = cfg.jackpots.findIndex((j) => j.name === 'Major');
    for (let i = 0; i < 10; i++) {
      const r = playRound(cfg, state, new MersenneTwister(100 + i));
      settleRound(state, r);
      if (r.jackpotWins.length) return; // a jackpot win resets a meter; the scenario below covers that
    }
    expect(state.meters[major]).toBe(5_000_000 + 10 * 56);
    expect(state.meters[cfg.grandJackpot]).toBe(100_000_000 + 10 * 16);
  });

  it('rejects stale, duplicate and out-of-order settlement', () => {
    const state = createState(cfg, BIG);
    const r1 = playRound(cfg, state, new MersenneTwister(1));
    expect(() => playRound(cfg, state, new MersenneTwister(2))).toThrow(SettlementError);
    settleRound(state, r1);
    expect(() => settleRound(state, r1)).toThrow(SettlementError);
    const r2 = playRound(cfg, state, new MersenneTwister(2));
    expect(() => settleRound(state, { ...r2, roundId: r1.roundId })).toThrow(SettlementError);
  });

  it('refuses to play without enough credits', () => {
    expect(() => playRound(cfg, createState(cfg, 79), new MersenneTwister(1))).toThrow(/Insufficient/);
  });

  it('is deterministic for a seed', () => {
    const a = play(cfg, 99).result;
    const b = play(cfg, 99).result;
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });
});

describe('cash in and cash out', () => {
  const cfg = realConfig();
  it('adds and removes credits between rounds only', () => {
    const state = createState(cfg, 0);
    cashIn(state, 5000);
    expect(state.credits).toBe(5000);
    const r = playRound(cfg, state, new MersenneTwister(1));
    expect(() => cashIn(state, 5000)).toThrow(/during a round/);
    expect(() => cashOut(state)).toThrow(/during a round/);
    settleRound(state, r);
    const out = cashOut(state);
    expect(out).toBe(5000 - cfg.bet + r.totalWin);
    expect(state.credits).toBe(0);
    expect(() => cashIn(state, 0)).toThrow(RangeError);
  });
});

describe('MB values', () => {
  const cfg = realConfig();
  it('draws a value for every landed MB and locks those same values when Hold & Spin starts', () => {
    const state = createState(cfg, BIG);
    const src = new MersenneTwister(8);
    let checked = 0;
    for (let i = 0; i < 20_000; i++) {
      const r = playRound(cfg, state, src);
      settleRound(state, r);
      let last: Extract<GameEvent, { type: 'spin' }> | null = null;
      for (const e of r.events) {
        if (e.type === 'spin') {
          last = e;
          expect(e.mbPrizes.map((m) => m.cell)).toEqual(e.grid.flatMap((s, c) => (s === cfg.money ? [c] : [])));
        } else if (e.type === 'hnsStart') {
          const topCoins = last!.topUps.filter((t) => t.kind === 'coin').map((t) => ({ cell: t.cell, prize: t.prize }));
          const expected = [...last!.mbPrizes, ...topCoins].sort((a, b) => a.cell - b.cell);
          expect(e.locks.map((l) => ({ cell: l.cell, prize: l.prize }))).toEqual(expected);
          const topFrames = last!.topUps.filter((t) => t.kind === 'frame').map((t) => t.cell);
          expect(e.frames).toEqual([...last!.frames, ...topFrames].sort((a, b) => a - b));
          checked++;
        }
      }
    }
    expect(checked).toBeGreaterThan(100);
  });
});

describe('triggers', () => {
  it('awards 6 free games and 4000 cr for 5 SC1, on FG reels without scatters', () => {
    const cfg = customConfig((r) => {
      r.baseReels = [['SC1', 'F1', 'F2'], ['SC1', 'F3', 'F4'], ['SC1', 'F3', 'F4'], ['SC1', 'F3', 'F4'], ['SC1', 'F3', 'F4']];
      r.fgReels = solidReels('F1', 'F2', 'F3', 'F4', 'F5');
    });
    const state = createState(cfg, BIG);
    const result = playRound(cfg, state, new MersenneTwister(1), { forceBaseStops: [0, 0, 0, 0, 0] });
    const [base, ...free] = ofType(result.events, 'spin');
    expect(base).toMatchObject({ scatterCount: 5, scatterPay: 4000, freeGamesAwarded: 6 });
    expect(free).toHaveLength(6);
    expect(free.map((f) => f.freeGame)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(ofType(result.events, 'freeGamesEnd')[0]).toMatchObject({ gamesPlayed: 6, total: 0 });
  });

  it('retriggers 6 more free games on 3+ SC1 during free games', () => {
    let n = 0;
    const cfg = customConfig((r) => {
      r.baseReels = [['SC1', 'F1', 'F2'], ['SC1', 'F1', 'F2'], ['SC1', 'F1', 'F2'], ['F3', 'F4', 'F5'], ['F3', 'F4', 'F5']];
      // FG reel 1 has one scatter stop out of 50, so retriggers are possible but finite.
      r.fgReels = [Array.from({ length: 50 }, (_, i) => (i === 0 ? 'SC1' : 'F1')), ['SC1', 'F2', 'F3'], ['SC1', 'F2', 'F3'], ['F4', 'F5', 'F4'], ['F4', 'F5', 'F4']];
    });
    for (let seed = 1; seed < 200; seed++) {
      const state = createState(cfg, BIG);
      const result = playRound(cfg, state, new MersenneTwister(seed), { forceBaseStops: [0, 0, 0, 0, 0] });
      const free = ofType(result.events, 'spin').filter((s) => s.mode === 'free');
      const retriggers = free.filter((s) => s.freeGamesAwarded > 0).length;
      expect(free.length).toBe(6 + 6 * retriggers);
      if (retriggers) n++;
    }
    expect(n).toBeGreaterThan(0);
  });

  it.each([
    [1, 0, null],
    [0, 1, 'never'],
  ])('uses the 1–5 item draw table (yes %i, no %i)', (yes, no, never) => {
    const cfg = customConfig((r) => {
      noFrames(r);
      r.hnsTrigger = r.hnsTrigger.map((t) => ({ ...t, yes, no }));
      r.baseReels = [['MB', 'F1', 'F2'], ['F3', 'F4', 'F5'], ['F3', 'F4', 'F5'], ['F1', 'F2', 'F3'], ['F1', 'F2', 'F3']];
    });
    const result = playRound(cfg, createState(cfg, BIG), new MersenneTwister(5), { forceBaseStops: [0, 0, 0, 0, 0] });
    const base = ofType(result.events, 'spin')[0];
    expect(base.mbCount).toBe(1);
    expect(base.hnsTrigger).toBe(never ? null : 'draw');
    expect(ofType(result.events, 'hnsStart')).toHaveLength(never ? 0 : 1);
    if (!never) {
      // The random trigger tops the screen up to 6 items, each a coin or a frame on a free position.
      expect(base.topUps).toHaveLength(5);
      const start = ofType(result.events, 'hnsStart')[0];
      expect(start.locks.length + start.frames.length).toBe(6);
    }
  });

  it('counts frames toward the trigger, a framed coin as two', () => {
    const cfg = customConfig((r) => {
      noFrames(r);
      r.hnsTrigger = r.hnsTrigger.map((t) => ({ ...t, yes: 0, no: 1 }));
      r.baseReels = [['MB', 'MB', 'MB'], ['F3', 'F4', 'F5'], ['F3', 'F4', 'F5'], ['F1', 'F2', 'F3'], ['F1', 'F2', 'F3']];
      r.frameReels[0] = ['FRAME', 'FRAME', 'FRAME']; // framed coins on reel 1: 3 coins + 3 frames = 6
    });
    const result = playRound(cfg, createState(cfg, BIG), new MersenneTwister(5));
    const base = ofType(result.events, 'spin')[0];
    expect([base.mbCount, base.frames.length, base.itemCount]).toEqual([3, 3, 6]);
    const start = ofType(result.events, 'hnsStart')[0];
    expect(start).toMatchObject({ trigger: 'auto', respins: null, frames: [0, 1, 2] }); // 3 coins: unlimited spins
  });

  it('auto-triggers on 6 MB', () => {
    const cfg = customConfig((r) => {
      noFrames(r);
      r.hnsTrigger = r.hnsTrigger.map((t) => ({ ...t, yes: 0, no: 1 }));
      r.baseReels = [['MB', 'MB', 'MB'], ['MB', 'MB', 'MB'], ['F3', 'F4', 'F5'], ['F1', 'F2', 'F3'], ['F1', 'F2', 'F3']];
    });
    const result = playRound(cfg, createState(cfg, BIG), new MersenneTwister(5));
    const start = ofType(result.events, 'hnsStart')[0];
    expect(start).toMatchObject({ trigger: 'auto', respins: 3 });
    expect(start.locks.map((l) => l.cell)).toEqual([0, 1, 2, 3, 4, 5]);
  });
});

describe('MB table draw', () => {
  const cfg = realConfig();

  it('draws Low/Mid/High about 85/10/5 per round', () => {
    const state = createState(cfg, BIG);
    const src = new MersenneTwister(11);
    const counts = [0, 0, 0];
    const N = 100_000;
    for (let i = 0; i < N; i++) {
      const r = playRound(cfg, state, src);
      settleRound(state, r);
      counts[r.mbTable]++;
      for (const e of r.events) if ('mbTable' in e) expect(e.mbTable).toBe(r.mbTable);
    }
    [0.85, 0.1, 0.05].forEach((p, i) => expect(Math.abs(counts[i] - N * p)).toBeLessThan(4 * Math.sqrt(N * p * (1 - p))));
  });

  it('values every MB in the round from the drawn table, including in free games', () => {
    // Equal draw weights so every table gets exercised.
    const evenDraw = customConfig((r) => { r.mbTableDraw = r.mbTableDraw.map((d) => ({ ...d, weight: 1 })); });
    const state = createState(evenDraw, BIG);
    const src = new MersenneTwister(3);
    const allowed = evenDraw.mbTables.map((t) => new Set(t.prizes.items.filter((p) => p.kind === 'credits').map((p) => (p as { credits: number }).credits)));
    let checked = 0;
    for (let i = 0; i < 20_000; i++) {
      const r = playRound(evenDraw, state, src);
      settleRound(state, r);
      for (const e of r.events) {
        const locks = e.type === 'hnsStart' ? e.locks : e.type === 'hnsRespin' ? e.newLocks : [];
        for (const l of locks) if (l.prize.kind === 'credits') { expect(allowed[r.mbTable].has(l.prize.credits)).toBe(true); checked++; }
      }
    }
    expect(checked).toBeGreaterThan(1000);
  });
});

describe('Grand jackpot', () => {
  it('pays the Grand immediately when the trigger spin shows 15 MB', () => {
    const cfg = customConfig((r) => { noFrames(r); r.baseReels = solidReels('MB', 'MB', 'MB', 'MB', 'MB'); });
    const state = createState(cfg, BIG);
    const result = playRound(cfg, state, new MersenneTwister(1));
    expect(ofType(result.events, 'hnsRespin')).toHaveLength(0);
    const end = ofType(result.events, 'hnsEnd')[0];
    expect(end.lockedCount).toBe(15);
    expect(end.grand).toBe(1_000_000); // reset 100,000,000 centi + 16 centi → floor to 1,000,000 cr
    expect(state.meters[cfg.grandJackpot]).toBe(100_000_000); // reset after paying
  });

  it('pays the Grand when Hold & Spin fills the screen', () => {
    // HnS reel of nothing but MB: the first respin fills every unweighted position, and the weighted one too.
    const cfg = customConfig((r) => {
      noFrames(r);
      r.baseReels = [['MB', 'MB', 'MB'], ['MB', 'MB', 'MB'], ['F3', 'F4', 'F5'], ['F1', 'F2', 'F3'], ['F1', 'F2', 'F3']];
      r.hnsReel = [{ symbol: 'MB', weight: 1 }];
      r.hnsFrameReels = r.hnsFrameReels.map(() => [{ symbol: 'FRAME', weight: 1 }]); // all imperial: still no Encore
    });
    const result = playRound(cfg, createState(cfg, BIG), new MersenneTwister(1));
    const end = ofType(result.events, 'hnsEnd')[0];
    expect(ofType(result.events, 'hnsRespin')).toHaveLength(1);
    expect(end.lockedCount).toBe(15);
    expect(end.grand).toBe(1_000_000);
    expect(end.levels).toBe(1); // a blackout ends the bonus, Encore or not
    expect(ofType(result.events, 'hnsLevelEnd')[0]).toMatchObject({ blackout: true, encore: false, imperialCount: 15 });
  });
});

describe('Hold & Spin Encore', () => {
  it('keeps the imperial coins, clears every frame and other coin, and pays the kept coins again', () => {
    // 6 coins on reels 1–2, framed; no coins land later, a frame lands everywhere on the first level only.
    const cfg = customConfig((r) => {
      noFrames(r);
      r.baseReels = [['MB', 'MB', 'MB'], ['MB', 'MB', 'MB'], ['F3', 'F4', 'F5'], ['F1', 'F2', 'F3'], ['F1', 'F2', 'F3']];
      // Coins all but never land (1 stop in 100,000, seeded).
      r.hnsReel = [{ symbol: 'MB', weight: 1 }, ...Array.from({ length: 99_999 }, () => ({ symbol: 'F1', weight: 1000 }))];
      r.hnsFrameReels = [[{ symbol: 'FRAME', weight: 1 }], [{ symbol: 'GH', weight: 1000000 }, { symbol: 'FRAME', weight: 1 }]];
    });
    const result = playRound(cfg, createState(cfg, BIG), new MersenneTwister(4));
    const levelEnds = ofType(result.events, 'hnsLevelEnd');
    expect(levelEnds.map((e) => [e.level, e.imperialCount, e.encore])).toEqual([[1, 6, true], [2, 0, false]]);
    const encore = ofType(result.events, 'encoreStart')[0];
    expect(encore.kept.map((l) => l.cell)).toEqual([0, 1, 2, 3, 4, 5]);
    expect(encore.clearedCoins).toEqual([]);
    expect(encore.clearedFrames).toEqual([...Array(15).keys()]);
    expect(encore.respins).toBe(3);
    // Each level pays the same six coins.
    expect(levelEnds[1].awards.map((a) => a.prize)).toEqual(levelEnds[0].awards.map((a) => a.prize));
    const end = ofType(result.events, 'hnsEnd')[0];
    expect(end.levels).toBe(2);
    expect(end.total).toBe(levelEnds[0].creditTotal + levelEnds[0].jackpotTotal + levelEnds[1].creditTotal + levelEnds[1].jackpotTotal);
  });
});

describe('Hold & Spin and round invariants over many seeded rounds', () => {
  const cfg = realConfig();
  const state = createState(cfg, BIG);
  const src = new MersenneTwister(2024);
  let hnsSeen = 0;
  let fgSeen = 0;

  it('holds for 150,000 rounds', () => {
    for (let i = 0; i < 150_000; i++) {
      const r = playRound(cfg, state, src);
      settleRound(state, r);
      expect(breakdownTotal(r.breakdown)).toBe(r.totalWin);
      if (r.events.some((e) => e.type === 'freeGamesStart')) fgSeen++;

      let coins = new Set<number>();
      let frames = new Set<number>();
      let respinsLeft: number | null = 0;
      let level = 1;
      let levelPaid = 0;
      for (const e of r.events) {
        if (e.type === 'spin') {
          expect(e.itemCount).toBe(e.mbCount + e.frames.length);
          if (e.hnsTrigger === 'auto') expect(e.itemCount).toBeGreaterThanOrEqual(cfg.hnsAutoTrigger);
          if (e.hnsTrigger === 'draw') expect(e.itemCount + e.topUps.length).toBe(cfg.hnsAutoTrigger);
          if (e.hnsTrigger !== 'draw') expect(e.topUps).toEqual([]);
        } else if (e.type === 'hnsStart') {
          hnsSeen++;
          coins = new Set(e.locks.map((l) => l.cell));
          frames = new Set(e.frames);
          respinsLeft = e.respins;
          level = 1;
          levelPaid = 0;
          expect(e.locks.length + e.frames.length).toBeGreaterThanOrEqual(cfg.hnsAutoTrigger);
          expect(respinsLeft).toBe(coins.size >= cfg.hnsCountdownCoins ? cfg.hnsRespins : null);
        } else if (e.type === 'hnsRespin') {
          expect(e.level).toBe(level);
          checkRespin(cfg, e, coins, frames, respinsLeft);
          for (const l of e.newLocks) coins.add(l.cell);
          for (const f of e.newFrames) frames.add(f);
          respinsLeft = e.respinsLeft;
          expect(e.imperialCount).toBe([...coins].filter((c) => frames.has(c)).length);
        } else if (e.type === 'hnsLevelEnd') {
          expect(e.level).toBe(level);
          expect(e.awards.map((a) => a.cell)).toEqual([...coins].sort((a, b) => a - b));
          expect(respinsLeft === 0 || coins.size === 15).toBe(true);
          expect(e.blackout).toBe(coins.size >= cfg.grandMbCount);
          expect(e.grand > 0).toBe(e.blackout);
          expect(e.encore).toBe(!e.blackout && e.imperialCount >= cfg.encoreImperialCount);
          levelPaid += e.creditTotal + e.jackpotTotal + e.grand;
        } else if (e.type === 'encoreStart') {
          level++;
          expect(e.level).toBe(level);
          expect(e.kept.map((l) => l.cell)).toEqual([...coins].filter((c) => frames.has(c)).sort((a, b) => a - b));
          coins = new Set(e.kept.map((l) => l.cell));
          frames = new Set();
          respinsLeft = e.respins;
        } else if (e.type === 'hnsEnd') {
          expect(e.levels).toBe(level);
          expect(e.lockedCount).toBe(coins.size);
          expect(e.total).toBe(e.creditTotal + e.jackpotTotal + e.grand);
          expect(e.total).toBe(levelPaid);
        }
      }
    }
    expect(hnsSeen).toBeGreaterThan(1000);
    expect(fgSeen).toBeGreaterThan(100);
  });
});

function checkRespin(cfg: GameConfig, e: HnsRespinEvent, coins: Set<number>, frames: Set<number>, before: number | null) {
  const cells = [...Array(15).keys()];
  const noCoin = cells.filter((c) => !coins.has(c));
  expect(e.landed.map((l) => l.cell)).toEqual(noCoin);
  expect(e.frameLanded.map((l) => l.cell)).toEqual(cells.filter((c) => !frames.has(c)));
  expect(e.weightedCells).toHaveLength(Math.min(cfg.hnsWeightedPositions, noCoin.length));
  for (const c of e.weightedCells) expect(noCoin).toContain(c);
  const mbLanded = e.landed.filter((l) => l.symbol === cfg.money).map((l) => l.cell);
  expect(e.newLocks.map((l) => l.cell)).toEqual(mbLanded);
  expect(e.newFrames).toEqual(e.frameLanded.filter((l) => l.frame).map((l) => l.cell));
  const held = coins.size + e.newLocks.length;
  if (before === null) expect(e.respinsLeft).toBe(held >= cfg.hnsCountdownCoins ? cfg.hnsRespins : null);
  else expect(e.respinsLeft).toBe(e.newLocks.length + e.newFrames.length ? cfg.hnsRespins : before - 1);
  for (const l of e.landed) expect(cfg.hnsReel[l.stop]).toBe(l.symbol);
}
