import { D, Dec, ONE, ZERO, floor0, hasAtMost2Decimals, isWholePositive, r2 } from "./decimal";
import {
  AssetDef,
  AssetPhaseResult,
  DESK_NAMES,
  DeskCode,
  PhaseInput,
  PhaseOutput,
  Position,
  Positions,
  RejectCode,
  RuleSettings,
  Slip,
  SlipResult,
} from "./types";
import { formatINR } from "../format";

/* ------------------------------------------------------------------ */
/* Basic formulas, each one a cell formula of Round2_Model.xlsx        */
/* ------------------------------------------------------------------ */

/** Assets!J5: price per lot = ROUND(price per quote unit x units per lot, 2) */
export const lotPrice = (price: Dec, unitsPerLot: Dec): Dec => r2(price.mul(unitsPerLot));

/** Desk sheet H12: trade value = ROUND(lots x price x units per lot, 2) */
export const tradeValue = (lots: Dec, price: Dec, unitsPerLot: Dec): Dec => r2(lots.mul(price).mul(unitsPerLot));

/** Assets!L5: position limit = ROUNDDOWN(total lots held by all teams x limit %, 0) */
export function positionLimits(start: Positions, assets: AssetDef[], pct: Dec): Record<number, number> {
  const out: Record<number, number> = {};
  for (const a of assets) {
    let total = 0;
    for (const p of start.values()) total += p.lots[a.id] ?? 0;
    out[a.id] = floor0(D(total).mul(pct)).toNumber();
  }
  return out;
}

/** Phase Prices!F6: reference price = ROUND(opening x (1 + black swan impact), 2) */
export const referencePrice = (opening: Dec, impact: Dec): Dec => r2(opening.mul(ONE.add(impact)));

/** Desk sheet T12 and U12: the circuit band around a base price */
export function circuitBand(base: Dec, pct: Dec): { low: Dec; high: Dec } {
  return { low: r2(base.mul(ONE.sub(pct))), high: r2(base.mul(ONE.add(pct))) };
}

/** Phase Prices!K6: trading move = last traded / reference - 1 (0 if reference is 0) */
export const tradingMove = (lastTraded: Dec, reference: Dec): Dec =>
  reference.isZero() ? ZERO : lastTraded.div(reference).sub(ONE);

/** Phase Prices!N6: next opening = ROUND(reference x (1 + news weight x news effect + trading weight x trading move), 2) */
export function suggestedNextOpening(reference: Dec, newsEffect: Dec, move: Dec, s: Pick<RuleSettings, "newsWeight" | "tradingWeight">): Dec {
  return r2(reference.mul(ONE.add(s.newsWeight.mul(newsEffect)).add(s.tradingWeight.mul(move))));
}

/** Phase Prices!M6: price if only the news moved it */
export const newsPrice = (reference: Dec, newsEffect: Dec): Dec => r2(reference.mul(ONE.add(newsEffect)));

export function clonePositions(p: Positions): Positions {
  const out: Positions = new Map();
  for (const [k, v] of p) out.set(k, { cash: v.cash, lots: { ...v.lots } });
  return out;
}

/* ------------------------------------------------------------------ */
/* Live market state of 1 phase                                        */
/* ------------------------------------------------------------------ */

export interface AssetMarket {
  opening: Dec;
  impact: Dec;
  reference: Dec;
  running: Dec; // last traded price, reset to the reference when a black swan hits
  validTrades: number;
  lotsTraded: number;
  priceSettingTrades: number;
  priceSettingAfterSwan: number;
}

export interface MarketState {
  assets: Map<number, AssetMarket>;
  swanFired: boolean;
  swanApplied: Record<DeskCode, boolean>;
}

export function initialMarket(input: Pick<PhaseInput, "assets" | "opening">): MarketState {
  const m: MarketState = { assets: new Map(), swanFired: false, swanApplied: { A: false, B: false, C: false } };
  for (const a of input.assets) {
    const o = input.opening[a.id];
    m.assets.set(a.id, {
      opening: o,
      impact: ZERO,
      reference: o,
      running: o,
      validTrades: 0,
      lotsTraded: 0,
      priceSettingTrades: 0,
      priceSettingAfterSwan: 0,
    });
  }
  return m;
}

/**
 * Applies the black swan to the assets of 1 desk: the reference becomes the opening moved by the impact and the
 * running price of every hit asset resets to it (desk sheet AE12: row = cutoff + 1 takes the reference price).
 */
const EQUITY: DeskCode[] = ["A", "B"];
/** Whether a desk may register an asset: its own desk, or either equity desk for a stock when the equity desks are shared. */
export function deskAccepts(assetDesk: DeskCode, slipDesk: DeskCode, equityDesksShared?: boolean) {
  return assetDesk === slipDesk || (!!equityDesksShared && EQUITY.includes(assetDesk) && EQUITY.includes(slipDesk));
}

export function applyBlackSwanToDesk(m: MarketState, assets: AssetDef[], desk: DeskCode, impacts: Record<number, Dec>) {
  if (m.swanApplied[desk]) return;
  for (const a of assets) {
    if (a.desk !== desk) continue;
    const st = m.assets.get(a.id)!;
    const imp = impacts[a.id] ?? ZERO;
    st.impact = imp;
    st.reference = referencePrice(st.opening, imp);
    if (!imp.isZero()) st.running = st.reference;
  }
  m.swanApplied[desk] = true;
}

/* ------------------------------------------------------------------ */
/* Slip validation: desk sheet AB12, checked in the workbook's order   */
/* ------------------------------------------------------------------ */

export interface ValidationContext {
  assets: Map<number, AssetDef>;
  settings: RuleSettings;
  market: MarketState;
  positionLimit: Record<number, number>;
  activeTeams: Set<number>;
  teamName: (id: number) => string;
  positions: Positions; // current positions
  buyerCashForCheck: (buyerId: number, desk: DeskCode) => Dec;
  hitAfterSwan: (assetId: number) => boolean; // asset hit by a black swan already fired for this slip
}

export interface Validation {
  ok: boolean;
  code?: RejectCode;
  message: string;
  value: Dec | null;
  base: Dec | null;
  low: Dec | null;
  high: Dec | null;
}

export function validateSlip(slip: Omit<Slip, "key" | "ticket">, ctx: ValidationContext): Validation {
  const fail = (code: RejectCode, message: string, extra: Partial<Validation> = {}): Validation => ({
    ok: false,
    code,
    message,
    value: null,
    base: null,
    low: null,
    high: null,
    ...extra,
  });
  const { buyerId, sellerId, assetId, lots, price } = slip;
  if (buyerId === undefined || sellerId === undefined || assetId === undefined || lots === null || price === null) {
    return fail("INCOMPLETE", "Slip incomplete: buyer, seller, asset, quantity and price are all needed");
  }
  if (buyerId === null || !ctx.activeTeams.has(buyerId)) return fail("BUYER_UNKNOWN", "Buyer team is not on the list of active teams");
  if (sellerId === null || !ctx.activeTeams.has(sellerId)) return fail("SELLER_UNKNOWN", "Seller team is not on the list of active teams");
  if (buyerId === sellerId) return fail("SAME_TEAM", "Buyer and seller are the same team");
  const asset = assetId === null ? undefined : ctx.assets.get(assetId);
  if (!asset) return fail("ASSET_UNKNOWN", "Asset is not on the list");
  if (!deskAccepts(asset.desk, slip.desk, ctx.settings.equityDesksShared))
    return fail(
      "WRONG_DESK",
      ctx.settings.equityDesksShared && EQUITY.includes(asset.desk)
        ? `${asset.name} is traded at ${DESK_NAMES.A} or ${DESK_NAMES.B}`
        : `${asset.name} is traded at ${DESK_NAMES[asset.desk]}`,
    );

  // Band for this slip (desk sheet S12 to U12), worked out before the value so it can be shown with any rejection
  const st = ctx.market.assets.get(asset.id)!;
  const after = ctx.hitAfterSwan(asset.id);
  const base = ctx.settings.circuitBase === 1 ? (after ? st.reference : st.opening) : st.running;
  const { low, high } = circuitBand(base, ctx.settings.circuitPct);
  const band = { base, low, high };

  if (!isWholePositive(lots)) return fail("QUANTITY", "Quantity must be a whole number above 0", band);
  if (!price.gt(0)) return fail("PRICE_ZERO", "Price must be above 0", band);
  if (!hasAtMost2Decimals(price)) return fail("PRICE_DECIMALS", "Price can have at most 2 decimals", band);
  if (price.lt(low) || price.gt(high)) {
    return fail("CIRCUIT", `Price outside the circuit (${formatINR(low)} to ${formatINR(high)})`, band);
  }
  const value = tradeValue(lots, price, asset.unitsPerLot);
  const sellerLots = ctx.positions.get(sellerId)?.lots[asset.id] ?? 0;
  if (D(sellerLots).lt(lots)) {
    return fail("SELLER_LOTS", `${ctx.teamName(sellerId)} holds only ${sellerLots} lots of ${asset.name}`, { ...band, value });
  }
  const cash = ctx.buyerCashForCheck(buyerId, slip.desk);
  if (value.gt(cash)) {
    return fail("BUYER_CASH", `${ctx.teamName(buyerId)} has only ${formatINR(Decimal_max0(cash))} cash; this trade needs ${formatINR(value)}`, {
      ...band,
      value,
    });
  }
  const buyerLots = ctx.positions.get(buyerId)?.lots[asset.id] ?? 0;
  const limit = ctx.positionLimit[asset.id];
  if (D(buyerLots).add(lots).gt(limit)) {
    const room = Math.max(limit - buyerLots, 0);
    return fail(
      "POSITION_LIMIT",
      `Position limit: a team may hold at most ${limit} lots of ${asset.name}. ${ctx.teamName(buyerId)} holds ${buyerLots}, so it can buy ${room} more`,
      { ...band, value },
    );
  }
  return { ok: true, message: "OK", value, base, low, high };
}

const Decimal_max0 = (v: Dec) => (v.lt(0) ? ZERO : v);

/** Moves cash and lots for a valid trade. Mutates positions. */
export function executeTrade(positions: Positions, buyerId: number, sellerId: number, assetId: number, lots: number, value: Dec) {
  const b = positions.get(buyerId)!;
  const s = positions.get(sellerId)!;
  b.cash = b.cash.sub(value);
  s.cash = s.cash.add(value);
  b.lots[assetId] = (b.lots[assetId] ?? 0) + lots;
  s.lots[assetId] = (s.lots[assetId] ?? 0) - lots;
}

/** Desk sheet AD12 and AE12: a valid trade sets the last traded price if its value reaches the minimum */
export function recordValidTrade(m: MarketState, assetId: number, lots: number, price: Dec, value: Dec, after: boolean, s: RuleSettings): boolean {
  const st = m.assets.get(assetId)!;
  st.validTrades += 1;
  st.lotsTraded += lots;
  const sets = value.gte(s.minPriceSettingValue);
  if (sets) {
    st.running = price;
    st.priceSettingTrades += 1;
    if (after) st.priceSettingAfterSwan += 1;
  }
  return sets;
}

/* ------------------------------------------------------------------ */
/* Whole phase: replays every slip in entry order                      */
/* ------------------------------------------------------------------ */

export function runPhase(input: PhaseInput): PhaseOutput {
  const assets = new Map(input.assets.map((a) => [a.id, a]));
  const positions = clonePositions(input.start);
  const market = initialMarket(input);
  const swan = input.blackSwan && input.blackSwan.fired ? input.blackSwan : null;
  if (swan) market.swanFired = true;
  // cash moved at each desk in this phase, for the workbook's desk-level cash check
  const deskFlow: Record<DeskCode, Map<number, Dec>> = { A: new Map(), B: new Map(), C: new Map() };
  const results: SlipResult[] = [];

  for (const entry of input.slips) {
    if (entry.kind === "swan") {
      if (swan) for (const d of ["A", "B", "C"] as DeskCode[]) applyBlackSwanToDesk(market, input.assets, d, swan.impacts);
      continue;
    }
    if (entry.kind === "price") {
      market.assets.get(entry.assetId)!.running = entry.price;
      continue;
    }
    const slip = entry;
    const after = !!swan && slip.ticket > swan.cutoff[slip.desk];
    if (after) {
      applyBlackSwanToDesk(market, input.assets, slip.desk, swan!.impacts);
      // with shared equity desks, a stock slip at either equity desk needs the black swan of both
      if (input.settings.equityDesksShared && EQUITY.includes(slip.desk)) for (const d of EQUITY) applyBlackSwanToDesk(market, input.assets, d, swan!.impacts);
    }

    // Desk sheet R12: a slip counts as after the black swan only for an asset the black swan hit
    const hit = (id: number | null | undefined) => !!swan && id != null && !(swan.impacts[id] ?? ZERO).isZero();
    const home = slip.assetId != null ? assets.get(slip.assetId)?.desk : undefined;
    const afterHit = after && hit(slip.assetId) && !!home && deskAccepts(home, slip.desk, input.settings.equityDesksShared);
    if (slip.cancelled) {
      results.push(blankResult(slip.key, "CANCELLED", "Cancelled", afterHit));
      continue;
    }
    const v = validateSlip(slip, {
      assets,
      settings: input.settings,
      market,
      positionLimit: input.positionLimit,
      activeTeams: input.activeTeams,
      teamName: (id) => `Team ${String(id).padStart(2, "0")}`,
      positions,
      buyerCashForCheck: (buyerId, desk) =>
        input.cashScope === "global"
          ? positions.get(buyerId)!.cash
          : input.start.get(buyerId)!.cash.add(deskFlow[desk].get(buyerId) ?? ZERO),
      hitAfterSwan: (assetId) => after && !(swan!.impacts[assetId] ?? ZERO).isZero(),
    });
    if (!v.ok) {
      results.push({
        ...blankResult(slip.key, "REJECTED", v.message, afterHit),
        code: v.code,
        value: v.value,
        circuitBase: v.base,
        low: v.low,
        high: v.high,
      });
      continue;
    }
    const lots = slip.lots!.toNumber();
    executeTrade(positions, slip.buyerId!, slip.sellerId!, slip.assetId!, lots, v.value!);
    const flow = deskFlow[slip.desk];
    flow.set(slip.buyerId!, (flow.get(slip.buyerId!) ?? ZERO).sub(v.value!));
    flow.set(slip.sellerId!, (flow.get(slip.sellerId!) ?? ZERO).add(v.value!));
    const sets = recordValidTrade(market, slip.assetId!, lots, slip.price!, v.value!, afterHit, input.settings);
    results.push({
      key: slip.key,
      status: "OK",
      message: "OK",
      value: v.value,
      afterBlackSwan: afterHit,
      circuitBase: v.base,
      low: v.low,
      high: v.high,
      setsPrice: sets,
      sellerLotsAfter: positions.get(slip.sellerId!)!.lots[slip.assetId!],
      buyerCashAfter: positions.get(slip.buyerId!)!.cash,
      sellerCashAfter: positions.get(slip.sellerId!)!.cash,
    });
  }
  // The black swan moves every desk, also a desk with no slip after it
  if (swan) for (const d of ["A", "B", "C"] as DeskCode[]) applyBlackSwanToDesk(market, input.assets, d, swan.impacts);

  return { slips: results, end: positions, assets: closePhase(market, input) };
}

function blankResult(key: string, status: SlipResult["status"], message: string, after: boolean): SlipResult {
  return {
    key,
    status,
    message,
    value: null,
    afterBlackSwan: after,
    circuitBase: null,
    low: null,
    high: null,
    setsPrice: false,
    sellerLotsAfter: null,
    buyerCashAfter: null,
    sellerCashAfter: null,
  };
}

/** Phase Prices rows 6 to 15: close of a phase and the suggested next opening */
export function closePhase(market: MarketState, input: Pick<PhaseInput, "assets" | "newsEffect" | "settings">): AssetPhaseResult[] {
  return input.assets.map((a) => {
    const st = market.assets.get(a.id)!;
    const news = input.newsEffect[a.id] ?? ZERO;
    const move = tradingMove(st.running, st.reference);
    const hit = !st.impact.isZero();
    return {
      assetId: a.id,
      opening: st.opening,
      impact: st.impact,
      reference: st.reference,
      validTrades: st.validTrades,
      lotsTraded: st.lotsTraded,
      priceSettingTrades: hit ? st.priceSettingAfterSwan : st.priceSettingTrades,
      priceSettingAll: st.priceSettingTrades,
      priceSettingAfterSwan: st.priceSettingAfterSwan,
      lastTraded: st.running,
      tradingMove: move,
      newsEffect: news,
      newsPrice: newsPrice(st.reference, news),
      suggestedNext: suggestedNextOpening(st.reference, news, move, input.settings),
    };
  });
}

/* ------------------------------------------------------------------ */
/* Valuation and ranking: Leaderboard sheet                            */
/* ------------------------------------------------------------------ */

export function portfolioValue(pos: Position, assets: AssetDef[], pricePerQuote: Record<number, Dec>): { cash: Dec; holdings: Dec; value: Dec } {
  let holdings = ZERO;
  for (const a of assets) {
    const lots = pos.lots[a.id] ?? 0;
    if (lots) holdings = holdings.add(D(lots).mul(lotPrice(pricePerQuote[a.id], a.unitsPerLot)));
  }
  return { cash: pos.cash, holdings, value: pos.cash.add(holdings) };
}

/** Leaderboard!X8 of the workbook: rank by value rounded to 2 decimals, a tie goes to the lower portfolio number. Kept for the workbook test; the website ranks with rankWithTieRule. */
export function rankTeams<T extends { portfolioNo: number; value: Dec }>(rows: T[]): (T & { rank: number })[] {
  return [...rows]
    .sort((x, y) => {
      const c = r2(y.value).cmp(r2(x.value));
      return c !== 0 ? c : x.portfolioNo - y.portfolioNo;
    })
    .map((r, i) => ({ ...r, rank: i + 1 }));
}

/**
 * Round 2 tie rule. Teams are ranked by value. Teams with exactly the same value (to the paisa) are ordered by:
 * 1. the higher value after the previous phase (prevValue);
 * 2. if still equal, the earlier last registered trade in the current phase (lastTradeAt, in milliseconds);
 * 3. if still equal, or if any team in the group made no trade in the current phase, the organisers decide:
 *    their recorded order (tieOrder, team ids, first ranks highest) is used when it covers the whole group,
 *    otherwise the group shares 1 rank and is marked tied.
 * Ranks are shared in the usual way (1, 1, 3).
 */
export function rankWithTieRule<T extends { teamId: number; portfolioNo: number; value: Dec; prevValue: Dec | null; lastTradeAt: number | null }>(
  rows: T[],
  tieOrder: number[] = [],
): (T & { rank: number; tied: boolean })[] {
  const pv = (r: T) => (r.prevValue === null ? null : r2(r.prevValue));
  const sorted = [...rows].sort((x, y) => {
    const c = r2(y.value).cmp(r2(x.value));
    if (c !== 0) return c;
    const a = pv(x), b = pv(y);
    if (a !== null && b !== null && !a.eq(b)) return b.cmp(a);
    if (a === null && b !== null) return 1;
    if (a !== null && b === null) return -1;
    return x.portfolioNo - y.portfolioNo;
  });
  // groups with the same value and the same previous-phase value
  const out: (T & { rank: number; tied: boolean })[] = [];
  let i = 0;
  while (i < sorted.length) {
    let j = i + 1;
    const same = (a: T, b: T) => r2(a.value).eq(r2(b.value)) && ((pv(a) === null && pv(b) === null) || (pv(a) !== null && pv(b) !== null && pv(a)!.eq(pv(b)!)));
    while (j < sorted.length && same(sorted[i], sorted[j])) j++;
    const group = sorted.slice(i, j);
    const start = i + 1;
    // the organisers' recorded order settles a group that the rule cannot; without it the group shares 1 rank
    const settle = (g: T[], first: number) => {
      if (g.length === 1) return void out.push({ ...g[0], rank: first, tied: false });
      if (g.every((x) => tieOrder.includes(x.teamId))) {
        [...g].sort((a, b) => tieOrder.indexOf(a.teamId) - tieOrder.indexOf(b.teamId)).forEach((x, k) => out.push({ ...x, rank: first + k, tied: false }));
      } else {
        g.forEach((x) => out.push({ ...x, rank: first, tied: true }));
      }
    };
    if (group.length === 1 || group.some((g) => g.lastTradeAt === null)) {
      settle(group, start);
    } else {
      group.sort((a, b) => a.lastTradeAt! - b.lastTradeAt! || a.portfolioNo - b.portfolioNo);
      let k = 0;
      while (k < group.length) {
        let m = k + 1;
        while (m < group.length && group[m].lastTradeAt === group[k].lastTradeAt) m++;
        settle(group.slice(k, m), start + k);
        k = m;
      }
    }
    i = j;
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Fairness Check sheet                                                */
/* ------------------------------------------------------------------ */

export function fairnessCheck(args: {
  assets: AssetDef[];
  phase1Opening: Record<number, Dec>;
  impacts: Record<number, Record<number, Dec>>; // phase to asset to impact
  news: Record<number, Record<number, Dec>>; // phase to asset to effect
  newsWeight: Dec;
  start: Positions;
  baseValue: Dec; // 10,00,000
}) {
  const prices: Record<number, Dec>[] = [args.phase1Opening];
  for (const ph of [1, 2, 3]) {
    const prev = prices[ph - 1];
    const next: Record<number, Dec> = {};
    for (const a of args.assets) {
      const ref = r2(prev[a.id].mul(ONE.add(args.impacts[ph]?.[a.id] ?? ZERO)));
      next[a.id] = r2(ref.mul(ONE.add(args.newsWeight.mul(args.news[ph]?.[a.id] ?? ZERO))));
    }
    prices.push(next);
  }
  const teams = [...args.start.entries()].map(([id, pos]) => ({
    teamId: id,
    values: prices.map((p) => portfolioValue(pos, args.assets, p).value),
  }));
  const gaps = [0, 1, 2, 3].map((i) => {
    const vals = teams.map((t) => t.values[i]);
    const max = Decimal_maxOf(vals);
    const min = Decimal_minOf(vals);
    return { gap: max.sub(min), pct: max.sub(min).div(args.baseValue) };
  });
  const worst = Decimal_maxOf(gaps.slice(1).map((g) => g.pct));
  return { prices, teams, gaps, worstPct: worst };
}

const Decimal_maxOf = (v: Dec[]) => v.reduce((a, b) => (b.gt(a) ? b : a));
const Decimal_minOf = (v: Dec[]) => v.reduce((a, b) => (b.lt(a) ? b : a));
