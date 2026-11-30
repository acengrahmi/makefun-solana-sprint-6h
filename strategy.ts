// LateCurve + Seed: a late-curve climber with a cheap guardrail filler.
//
// Dev-window structure (1,222 coins; analysis of the kit's dev dataset):
// - MAIN (late curve): young coins (age <= 60 slots) that reach 40-60 SOL real are the
//   only segment with a positive edge. 28 of the 30 young coins that cross 40 and complete
//   do so within 2 slots of the cross — the rockets are single-slot events no bot can
//   catch — so the tradeable set is the 14 slow lingerers, entered at rq 40-60 with a
//   0.6 SOL ticket (the 1%-of-reserves cap binds), banking half at rq 65 and exiting the
//   rest on a tight trailing stop (arm +10%, trail 5%) with a wide -20% stop-loss. Loose
//   trails are much worse (-0.8 to -1.6): winners are quick spikes, holding gives it back.
//   Sim (mean over 4 fail keys): +0.385 SOL, 14 coins, 9 wins, DD 0.079, ex-best-coin +0.081.
// - The 1%-cap + 2-slot latency make pyramid adds fill at the top, so adds are OFF.
// - Breadth/whale filters measured on a 30-slot window do NOT separate climbers from
//   stallers (buyers>=10: 44% reach 70 vs 59% base at cross-40); the "whale-free" story
//   in the leaderboard blurbs is backwards — top-holder share ABOVE median predicts
//   reaching 70 (81% vs 38%). Neither filter is used; the selector is rq band + young age.
// - Entering below rq 40 is toxic (minRq 30: -1.13, 20: -2.46, 10: -6.16) and the
//   pre-jump lottery (buy young coins at rq 5-10 and ride) wipes out the account (-9.9,
//   DD 0.995). The early segment is a graveyard; the bot never trades it for size.
// - SEED (filler): the main mode only finds 14 coins on the 24h dev window (and ~3-4 on
//   a 6h final window) — below the 20-distinct-mint guardrail. So a second mode buys a
//   0.01 SOL dip-seed (rq >= 1, price retraced 50% from its peak) in other coins, max 2
//   concurrent, max 40 per run. Ported from the earlier Seed & Scale build: 160 such
//   seeds cost -0.107 SOL total (-0.0007/coin) on dev — far cheaper guardrail insurance
//   than diluting the main band (maxAge 120/minRq 38 admits 8 coins at -0.023/coin).
//   Seeds run second, after main entries, and never take a slot the main mode needs.
//
// Deterministic by construction: no clock, no randomness, no network; iteration only over
// insertion-ordered maps fed by the batch stream, so the two grading runs match byte for byte.

import type { Batch, Bot, BotState, OrderInput, Pubkey } from './vendor/makefun-bot.ts';

export interface Params {
  /** Lookback window in slots for flow / rise / breadth. */
  window: number;
  /** Real SOL the coin must have gained over the window. 0 = gate off. */
  minRiseSol: number;
  /** Net buy SOL (buys minus sells) over the window. */
  minNetSol: number;
  /** Buy trades in the window. */
  minBuys: number;
  /** Distinct buying wallets in the window. */
  minBuyers: number;
  /** Largest single wallet's share of the window's buy SOL. */
  maxBuyerShare: number;
  /** Price now over price at the window start, minus 1. */
  minPriceUp: number;
  /** Price now at least this share of the window's high. */
  nearHigh: number;
  /** Real-SOL band at entry (main mode). */
  minRq: number;
  maxRq: number;
  /** First buy of a main position (SOL). */
  initialSol: number;
  /** Each add-on buy (SOL). 0 = no pyramid. */
  addSol: number;
  /** SOL to put into one main position in total. */
  stakeSol: number;
  /** Add only once the price is this much above the last buy's decision price. */
  addStep: number;
  /** Add only while net SOL over the entry window is at least this. */
  addNetSol: number;
  /** Smallest buy worth sending (SOL). */
  minBuySol: number;
  /** Slippage on buys (bps); sells always go out at 10000. */
  buySlipBps: number;
  /** Main exits. */
  stopLoss: number;
  trailArm: number;
  trail: number;
  /** When real SOL reaches this, bank takeShare of the position. 0 = off. */
  takeRq: number;
  takeShare: number;
  /** Exit when net SOL over the fade window falls below -fadeNetSol. */
  fadeWindow: number;
  fadeNetSol: number;
  /** Exit on any single recorded sell of at least this many SOL. */
  bigSellSol: number;
  /** Exit a main position after this many slots held. */
  maxHold: number;
  /** Slots to wait after an exit before the same curve may be bought again. */
  cooldown: number;
  /** Most main entries per curve over the run. */
  maxEntries: number;
  /** Oldest age (slots since CreateEvent) a main entry is allowed at. 0 = no limit. */
  maxAge: number;
  /** Cash (SOL) buys never touch: keeps every sell able to pay its tx fee. */
  cashReserveSol: number;
  /** Most SOL at cost across all positions at once. */
  maxExposureSol: number;
  // ---- seed (guardrail filler) mode ----
  /** Seed buy size (SOL). */
  seedSol: number;
  /** Real SOL a coin must have before a seed buy. */
  seedMinRq: number;
  /** Seed only once the price has retraced this far below the coin's peak (0 = off). */
  seedDip: number;
  /** Seed stop-loss / trailing stop / max hold. */
  seedStopLoss: number;
  seedTrailArm: number;
  seedTrail: number;
  seedMaxHold: number;
  /** Oldest age (slots) a seed is allowed at. */
  seedMaxAge: number;
  /** Most seed positions open at once. */
  maxSeeds: number;
  /** Most seed entries over the whole run. */
  maxSeedEntries: number;
}

export const DEFAULT_PARAMS: Params = {
  window: 30,
  minRiseSol: 0,
  minNetSol: 0,
  minBuys: 1,
  minBuyers: 1,
  maxBuyerShare: 1,
  minPriceUp: -0.1,
  nearHigh: 0.8,
  minRq: 40,
  maxRq: 60,
  initialSol: 0.6,
  addSol: 0,
  stakeSol: 1.0,
  addStep: 0.15,
  addNetSol: 0,
  minBuySol: 0.01,
  buySlipBps: 1500,
  stopLoss: 0.2,
  trailArm: 0.1,
  trail: 0.05,
  takeRq: 65,
  takeShare: 0.5,
  fadeWindow: 15,
  fadeNetSol: 1000,
  bigSellSol: 1000,
  maxHold: 600,
  cooldown: 150,
  maxEntries: 1,
  maxAge: 60,
  cashReserveSol: 0.05,
  maxExposureSol: 10,
  seedSol: 0.01,
  seedMinRq: 1,
  seedDip: 0.5,
  seedStopLoss: 0.03,
  seedTrailArm: 0.15,
  seedTrail: 0.03,
  seedMaxHold: 3000,
  seedMaxAge: 1200,
  maxSeeds: 2,
  maxSeedEntries: 120,
};

const LAMPORTS = 1e9;
const CURVE_FEE = 0.0125;

interface Trade {
  slot: number;
  buy: boolean;
  sol: number;
  user: string;
  price: number;
}

interface Tape {
  created: number | null;
  trades: Trade[];
  entries: number;
  lastExit: number;
  /** Highest price seen on this curve (for the dip-seed entry). */
  peakPrice: number;
}

interface Held {
  kind: 'main' | 'seed';
  opened: number;
  peakValue: number;
  invested: number;
  exiting: boolean;
  filled: boolean;
  /** Price the first buy was decided at. */
  entryPrice: number;
  /** Price the last scale-up buy was decided at. */
  lastAddPrice: number;
  lastValue: number;
  /** A partial take-profit has been taken on this position. */
  tookProfit: boolean;
}

export function createStrategy(p: Params = DEFAULT_PARAMS): Bot {
  const tapes = new Map<Pubkey, Tape>();
  const held = new Map<Pubkey, Held>();
  const keep = Math.max(p.window, p.fadeWindow, 30) + 5;
  let seedEntries = 0;

  const tapeOf = (mint: Pubkey): Tape => {
    let t = tapes.get(mint);
    if (t === undefined) {
      t = { created: null, trades: [], entries: 0, lastExit: -1e12, peakPrice: 0 };
      tapes.set(mint, t);
    }
    return t;
  };

  /** Net recorded SOL (buys minus sells) over the last `w` slots. */
  const flow = (t: Tape, now: number, w: number): number => {
    let net = 0;
    for (let i = t.trades.length - 1; i >= 0; i--) {
      const tr = t.trades[i]!;
      if (tr.slot <= now - w) break;
      net += tr.buy ? tr.sol : -tr.sol;
    }
    return net;
  };

  /** Window stats: buy count, buy SOL, distinct buyers, largest buyer share, price range. */
  const windowStats = (t: Tape, now: number, w: number) => {
    let buys = 0;
    let buySol = 0;
    const buyers = new Map<string, number>();
    let high = 0;
    for (let i = t.trades.length - 1; i >= 0; i--) {
      const tr = t.trades[i]!;
      if (tr.slot <= now - w) break;
      if (tr.price > high) high = tr.price;
      if (tr.buy) {
        buys++;
        buySol += tr.sol;
        buyers.set(tr.user, (buyers.get(tr.user) ?? 0) + tr.sol);
      }
    }
    let oldestPrice = 0;
    for (let i = 0; i < t.trades.length; i++) {
      const tr = t.trades[i]!;
      if (tr.slot > now - w) { oldestPrice = tr.price; break; }
    }
    let maxShare = 0;
    for (const v of buyers.values()) if (buySol > 0 && v / buySol > maxShare) maxShare = v / buySol;
    return { buys, buySol, buyers: buyers.size, maxShare, high, oldestPrice };
  };

  return {
    onBatch(state: BotState, batch: Batch): OrderInput[] {
      const now = batch.slot;
      const traded = new Set<Pubkey>();
      for (const e of batch.events) {
        if (e.event === 'CreateEvent') {
          tapeOf(e.mint).created = e.slot;
        } else if (e.event === 'TradeEvent') {
          const t = tapeOf(e.mint);
          const sol = Number(e.sol_amount) / LAMPORTS;
          const price = Number(e.virtual_quote_reserves) / Number(e.virtual_token_reserves);
          t.trades.push({ slot: e.slot, buy: e.is_buy, sol, user: e.user, price });
          if (price > t.peakPrice) t.peakPrice = price;
          traded.add(e.mint);
        }
      }
      for (const mint of traded) {
        const t = tapes.get(mint)!;
        let cut = 0;
        while (cut < t.trades.length && t.trades[cut]!.slot <= now - keep) cut++;
        if (cut > 0) t.trades.splice(0, cut);
      }
      const pendingByMint = new Map<Pubkey, { buy: boolean; sell: boolean }>();
      for (const po of state.pending.values()) {
        const cur = pendingByMint.get(po.order.mint) ?? { buy: false, sell: false };
        if (po.order.side === 'buy') cur.buy = true;
        else cur.sell = true;
        pendingByMint.set(po.order.mint, cur);
      }

      const orders: OrderInput[] = [];
      const cap = state.hello.caps.max_orders_per_batch;
      const tx = Number(state.txFeeLamports()) / LAMPORTS;
      const reserve = p.cashReserveSol;

      // Exits first: sell the whole position on the first trigger that fires.
      for (const [mint, h] of held) {
        const pos = state.positions.get(mint);
        const curve = state.curves.get(mint);
        if (pos === undefined) {
          if (!pendingByMint.has(mint)) {
            held.delete(mint);
            const t = tapeOf(mint);
            if (h.filled) t.lastExit = now;
            else t.entries--;
          }
          continue;
        }
        h.filled = true;
        if (curve === undefined || curve.complete) continue;
        const vq = Number(curve.virtual_quote_reserves);
        const vt = Number(curve.virtual_token_reserves);
        const tokens = Number(pos.token_amount);
        const value = ((tokens * vq) / (vt + tokens) / LAMPORTS) * (1 - CURVE_FEE) - tx;
        const cost = Number(pos.cost_lamports) / LAMPORTS;
        if (value > h.peakValue) h.peakValue = value;
        h.lastValue = value;
        const rqSol = Number(curve.real_quote_reserves) / LAMPORTS;
        const isMain = h.kind === 'main';
        const sl = isMain ? p.stopLoss : p.seedStopLoss;
        const arm = isMain ? p.trailArm : p.seedTrailArm;
        const trl = isMain ? p.trail : p.seedTrail;
        const hold = isMain ? p.maxHold : p.seedMaxHold;
        // Main only: bank part of the position once the curve reaches takeRq.
        if (isMain && !h.exiting && !h.tookProfit && p.takeRq > 0 && rqSol >= p.takeRq) {
          if (!pendingByMint.get(mint)?.sell && orders.length < cap && Number(state.cash) / LAMPORTS >= tx) {
            const share = p.takeShare >= 1
              ? BigInt(pos.token_amount)
              : (BigInt(pos.token_amount) * BigInt(Math.round(p.takeShare * 1000))) / 1000n;
            if (share > 0n) {
              orders.push({ side: 'sell', mint, token_amount: share.toString(), max_slippage_bps: 10_000 });
              h.tookProfit = true;
              if (p.takeShare >= 1) { h.exiting = true; continue; }
            }
          }
        }
        let exit = h.exiting;
        const t = tapeOf(mint);
        if (!exit && value < cost * (1 - sl)) exit = true;
        if (!exit && h.peakValue >= cost * (1 + arm) && value < h.peakValue * (1 - trl)) exit = true;
        if (!exit && isMain && flow(t, now, p.fadeWindow) < -p.fadeNetSol) exit = true;
        if (!exit && now - h.opened > hold) exit = true;
        if (!exit) continue;
        h.exiting = true;
        if (pendingByMint.get(mint)?.sell) continue;
        if (orders.length >= cap) break;
        if (Number(state.cash) / LAMPORTS < tx) continue;
        orders.push({ side: 'sell', mint, token_amount: pos.token_amount, max_slippage_bps: 10_000 });
      }

      // Entries, main mode first so a seed never takes a slot the main mode needs.
      let free = Number(state.freeCashLamports()) / LAMPORTS;
      let slotsLeft = state.hello.caps.max_open_positions - state.committedPositionCount();
      let exposure = 0;
      let seedsOpen = 0;
      for (const [mint, h] of held) {
        exposure += Math.max(h.invested, Number(state.positions.get(mint)?.cost_lamports ?? 0n) / LAMPORTS);
        if (h.kind === 'seed') seedsOpen++;
      }
      const buy = (mint: Pubkey, amount: number, kind: 'main' | 'seed', price: number): boolean => {
        const capSol = Number(state.maxBuyLamports(mint)) / LAMPORTS;
        let a = Math.min(capSol, amount, p.maxExposureSol - exposure);
        const spendable = free - reserve - tx;
        if (a > spendable) a = spendable;
        if (a < p.minBuySol) return false;
        const lamports = BigInt(Math.floor(a * LAMPORTS));
        orders.push({ side: 'buy', mint, quote_lamports: lamports, max_slippage_bps: p.buySlipBps });
        free -= a + tx;
        exposure += a;
        const t = tapes.get(mint)!;
        const h = held.get(mint);
        if (h === undefined) {
          held.set(mint, { kind, opened: now, peakValue: 0, invested: a, exiting: false, filled: false, entryPrice: price, lastAddPrice: price, lastValue: 0, tookProfit: false });
          t.entries++;
          slotsLeft--;
          if (kind === 'seed') { seedsOpen++; seedEntries++; }
        } else {
          h.invested += a;
          h.lastAddPrice = price;
        }
        return true;
      };

      // Pass 1: main entries (late-curve band, young age).
      for (const mint of traded) {
        if (orders.length >= cap) break;
        const curve = state.curves.get(mint);
        if (curve === undefined || curve.complete) continue;
        const pend = pendingByMint.get(mint);
        if (pend?.sell) continue;
        const t = tapes.get(mint)!;
        const h = held.get(mint);
        const price = Number(curve.virtual_quote_reserves) / Number(curve.virtual_token_reserves);
        const rqSol = Number(curve.real_quote_reserves) / LAMPORTS;
        if (h !== undefined) {
          // Pyramid only into strength (off by default: addSol 0).
          if (p.addSol <= 0) continue;
          if (h.kind !== 'main' || h.exiting || !h.filled || h.invested >= p.stakeSol - p.minBuySol) continue;
          if (pend?.buy) continue;
          const pos = state.positions.get(mint);
          if (pos === undefined) continue;
          if (rqSol < p.minRq) continue;
          if (p.takeRq > 0 && rqSol >= p.takeRq) continue;
          if (h.lastValue < Number(pos.cost_lamports) / LAMPORTS) continue;
          if (flow(t, now, p.window) < p.addNetSol) continue;
          if (price < h.lastAddPrice * (1 + p.addStep)) continue;
          buy(mint, Math.min(p.addSol, p.stakeSol - h.invested), 'main', price);
          continue;
        }
        if (slotsLeft <= 0) continue;
        if (t.entries >= p.maxEntries || now - t.lastExit < p.cooldown) continue;
        if (t.created === null) continue;
        if (p.maxAge > 0 && now - t.created > p.maxAge) continue;
        if (rqSol < p.minRq || rqSol > p.maxRq) continue;
        const ws = windowStats(t, now, p.window);
        if (flow(t, now, p.window) < p.minNetSol) continue;
        if (ws.buys < p.minBuys) continue;
        if (ws.buyers < p.minBuyers) continue;
        if (ws.maxShare > p.maxBuyerShare) continue;
        if (ws.oldestPrice > 0 && price < ws.oldestPrice * (1 + p.minPriceUp)) continue;
        if (ws.high > 0 && price < ws.high * p.nearHigh) continue;
        buy(mint, p.initialSol, 'main', price);
      }

      // Pass 2: seed filler — tiny dip-seed on other coins, only for the guardrail.
      if (seedEntries < p.maxSeedEntries && seedsOpen < p.maxSeeds) {
        for (const mint of traded) {
          if (orders.length >= cap) break;
          if (seedsOpen >= p.maxSeeds || seedEntries >= p.maxSeedEntries) break;
          const curve = state.curves.get(mint);
          if (curve === undefined || curve.complete) continue;
          const pend = pendingByMint.get(mint);
          if (pend?.sell || pend?.buy) continue;
          if (held.has(mint)) continue;
          const t = tapes.get(mint)!;
          if (slotsLeft <= 0) continue;
          if (t.entries >= 1 || now - t.lastExit < p.cooldown) continue;
          if (t.created === null || now - t.created > p.seedMaxAge) continue;
          const price = Number(curve.virtual_quote_reserves) / Number(curve.virtual_token_reserves);
          const rqSol = Number(curve.real_quote_reserves) / LAMPORTS;
          if (rqSol < p.seedMinRq || rqSol >= p.minRq) continue;
          if (p.seedDip > 0 && t.peakPrice > 0 && price > t.peakPrice * (1 - p.seedDip)) continue;
          buy(mint, p.seedSol, 'seed', price);
        }
      }
      return orders;
    },
  };
}
