/**
 * Semantic events returned by the engine. The playable game animates them
 * in order; the simulator aggregates them. Neither recalculates their values.
 */
import type { MbPrize } from './config.ts';
import type { LineWin } from './evaluate.ts';

export type Mode = 'base' | 'free';
export type HnsTrigger = 'auto' | 'draw';

/** A coin held in Hold & Spin. Its prize is paid at the end of every level it is held through. */
export interface Lock {
  cell: number;
  prize: MbPrize;
}

/** A held coin's payment at the end of a level. */
export interface CoinAward {
  cell: number;
  prize: MbPrize;
  /** Credits: the coin value, or the jackpot amount paid. */
  amount: number;
  /** Framed (imperial) at the end of the level. */
  imperial: boolean;
}

/** An item a random trigger added to the triggering screen. */
export interface TopUp {
  cell: number;
  kind: 'coin' | 'frame';
  /** The coin's prize (coins only). */
  prize?: MbPrize;
}

/** An MB on the reels with the prize it carries. */
export interface MbLanding {
  cell: number;
  prize: MbPrize;
}

export interface SpinEvent {
  type: 'spin';
  mode: Mode;
  /** 1-based free game number (0 in the base game). */
  freeGame: number;
  /** MB table in effect (index into GameConfig.mbTables), drawn at the start of the base game spin. */
  mbTable: number;
  stops: number[];
  grid: number[];
  lineWins: LineWin[];
  lineTotal: number;
  scatterCount: number;
  scatterPay: number;
  freeGamesAwarded: number;
  mbCount: number;
  /** Value drawn for each MB that landed (shown on the coin; paid only if Hold & Spin triggers). */
  mbPrizes: MbLanding[];
  /** Jade frame overlay: the overlay strip stops and the cells that show a frame. */
  frameStops: number[];
  frames: number[];
  /** Coins + frames on screen (a framed coin counts two), before any top-up. */
  itemCount: number;
  /** Items a random trigger added (empty unless hnsTrigger is 'draw'). */
  topUps: TopUp[];
  /** Set when this spin starts Hold & Spin. */
  hnsTrigger: HnsTrigger | null;
}

export interface FreeGamesStartEvent { type: 'freeGamesStart'; games: number }
export interface FreeGamesEndEvent { type: 'freeGamesEnd'; gamesPlayed: number; total: number }

export interface HnsStartEvent {
  type: 'hnsStart';
  mode: Mode;
  trigger: HnsTrigger;
  mbTable: number;
  /** Coins and frames carried in from the triggering screen (top-ups included). */
  locks: Lock[];
  frames: number[];
  /** Respins left, or null while spins are unlimited (fewer coins than the countdown needs). */
  respins: number | null;
  meters: number[];
}

/** Start of Hold & Spin Encore: the held coins stay, every frame and every unframed coin clears. */
export interface EncoreStartEvent {
  type: 'encoreStart';
  /** 2 = Encore 1, 3 = Encore 2, … */
  level: number;
  kept: Lock[];
  /** Cells whose unframed coins were cleared. */
  clearedCoins: number[];
  /** Cells whose frames were cleared. */
  clearedFrames: number[];
  respins: number | null;
}

export interface HnsRespinEvent {
  type: 'hnsRespin';
  level: number;
  /** Cells whose coin reel used the weighted strip this respin. */
  weightedCells: number[];
  /** Every coin reel's result this respin (cells without a coin). */
  landed: { cell: number; stop: number; symbol: number }[];
  /** Every frame reel's result this respin (cells without a frame). */
  frameLanded: { cell: number; stop: number; frame: boolean }[];
  newLocks: Lock[];
  newFrames: number[];
  /** Respins left, or null while spins are unlimited. */
  respinsLeft: number | null;
  /** Imperial coins (coin + frame) held after this respin. */
  imperialCount: number;
}

/** End of one level (Hold & Spin or an Encore): every held coin pays. */
export interface HnsLevelEndEvent {
  type: 'hnsLevelEnd';
  level: number;
  awards: CoinAward[];
  creditTotal: number;
  jackpotTotal: number;
  imperialCount: number;
  /** All positions hold coins: the Grand is paid and the bonus ends. */
  blackout: boolean;
  grand: number;
  /** Hold & Spin Encore follows. */
  encore: boolean;
  meters: number[];
}

export interface HnsEndEvent {
  type: 'hnsEnd';
  mode: Mode;
  mbTable: number;
  /** Levels played (1 = no Encore). */
  levels: number;
  /** Coins held at the end of the last level. */
  lockedCount: number;
  creditTotal: number;
  /** Mini/Minor/Major awards over all levels. */
  jackpotTotal: number;
  /** Grand amount (0 without a blackout). */
  grand: number;
  total: number;
  /** Spins played in the unlimited first phase of the first level. */
  openSpins: number;
  meters: number[];
}

export interface RoundEndEvent { type: 'roundEnd'; totalWin: number }

export type GameEvent =
  | SpinEvent
  | FreeGamesStartEvent
  | FreeGamesEndEvent
  | HnsStartEvent
  | HnsRespinEvent
  | EncoreStartEvent
  | HnsLevelEndEvent
  | HnsEndEvent
  | RoundEndEvent;

/** Where each credit of a round's win came from. Sums to RoundResult.totalWin. */
export interface WinBreakdown {
  baseLines: number;
  baseScatter: number;
  freeLines: number;
  freeScatter: number;
  hnsCreditsBase: number;
  hnsCreditsFree: number;
  /** Jackpot awards by jackpot index (Mini, Minor, Major, Grand…). */
  jackpots: number[];
}

export interface RoundResult {
  roundId: number;
  bet: number;
  /** MB table drawn for this round. */
  mbTable: number;
  /** Meter values (centicredits) once this round's contributions are added, before any award. */
  metersAtStart: number[];
  events: GameEvent[];
  breakdown: WinBreakdown;
  totalWin: number;
  /** Meter values (centicredits) after this round's contributions and resets. */
  metersAfter: number[];
  /** Jackpot wins in this round, in award order. */
  jackpotWins: { jackpot: number; amount: number }[];
}

export function breakdownTotal(b: WinBreakdown): number {
  let t = b.baseLines + b.baseScatter + b.freeLines + b.freeScatter + b.hnsCreditsBase + b.hnsCreditsFree;
  for (const j of b.jackpots) t += j;
  return t;
}
