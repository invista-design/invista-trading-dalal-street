import "server-only";
import { D, Dec, ZERO } from "@/lib/engine/decimal";
import { circuitBand, closePhase, deskAccepts, fairnessCheck, lotPrice, portfolioValue, rankWithTieRule } from "@/lib/engine/engine";
import { DESK_NAMES, DeskCode, Positions } from "@/lib/engine/types";
import { sql, Db } from "./db";
import {
  AssetRow,
  loadAssets,
  loadMarket,
  loadNewsEffects,
  loadPhasePositions,
  loadPositionLimits,
  loadPositions,
  loadSettings,
  loadSwan,
  Settings,
} from "./market";
import { ticketLabel } from "./trading";

const s2 = (d: Dec | null | undefined) => (d === null || d === undefined ? null : d.toFixed(2));

/* ---------------- shared market snapshot ---------------- */

export interface MarketAsset {
  id: number;
  name: string;
  code: string;
  desk: DeskCode;
  deskName: string;
  sector: string;
  quoteUnit: string;
  unitsPerLot: string;
  lotLabel: string;
  opening: string;
  reference: string;
  lastTraded: string;
  lotPrice: string;
  change: string; // vs phase opening, as a fraction
  low: string | null;
  high: string | null;
  trades: number;
  lots: number;
  hitBySwan: boolean;
  status: string;
}

async function phaseInfo(db: Db, settings: Settings) {
  const [p] = await db`select * from phases where no = ${settings.currentPhase}`;
  const [{ now }] = await db`select now() as now`;
  const ends = p.ends_at ? new Date(p.ends_at).getTime() : null;
  const nowMs = new Date(now).getTime();
  const secondsLeft = p.status === "trading_active" && ends ? Math.max(0, Math.round((ends - nowMs) / 1000)) : p.remaining_seconds ?? null;
  return {
    no: settings.currentPhase,
    status: p.status as string,
    endsAt: p.ends_at,
    secondsLeft,
    serverTime: now,
  };
}

/** Prices everyone may see. While the competition is finished, the final prices. */
export async function marketSnapshot(db: Db = sql) {
  const settings = await loadSettings(db);
  const assets = await loadAssets(db);
  const phase = await phaseInfo(db, settings);
  const market = await loadMarket(db, settings.currentPhase);
  const swan = await loadSwan(db, settings.currentPhase);
  const finished = settings.competitionStatus === "finished";
  let finalPrices: Record<number, Dec> | null = null;
  if (finished) {
    const rows = await db`select asset_id, coalesce(confirmed_next, suggested_next) as p from phase_assets where phase = 3`;
    finalPrices = Object.fromEntries(rows.map((r) => [r.asset_id, D(r.p)]));
  }
  const live: Record<number, Dec> = {};
  const out: MarketAsset[] = assets.map((a) => {
    const st = market.assets.get(a.id);
    const opening = st?.opening ?? a.phase1Opening;
    const reference = st?.reference ?? opening;
    const last = finalPrices ? finalPrices[a.id] : st?.running ?? opening;
    live[a.id] = last;
    const base = settings.rules.circuitBase === 1 ? reference : last;
    const band = finished ? null : circuitBand(base, settings.rules.circuitPct);
    const hit = swan?.status === "fired" && !(swan.impacts[a.id] ?? ZERO).isZero();
    let status = "No trades yet";
    if (finished) status = "Final";
    else if (hit) status = `Black swan ${(swan!.impacts[a.id].toNumber() * 100 > 0 ? "+" : "") + (swan!.impacts[a.id].toNumber() * 100).toFixed(2)}%`;
    else if ((st?.validTrades ?? 0) > 0) {
      status = "Trading";
      if (settings.rules.circuitBase === 1 && band) {
        if (last.gte(band.high.sub("0.005"))) status = "At upper circuit";
        else if (last.lte(band.low.add("0.005"))) status = "At lower circuit";
      }
    }
    return {
      id: a.id,
      name: a.name,
      code: a.code,
      desk: a.desk,
      deskName: deskLabel(a.desk, settings.rules.equityDesksShared),
      sector: a.sector,
      quoteUnit: a.quoteUnit,
      unitsPerLot: a.unitsPerLot.toString(),
      lotLabel: a.lotLabel,
      opening: opening.toFixed(2),
      reference: reference.toFixed(2),
      lastTraded: last.toFixed(2),
      lotPrice: lotPrice(last, a.unitsPerLot).toFixed(2),
      change: opening.isZero() ? "0" : last.div(opening).sub(1).toFixed(8),
      low: band ? band.low.toFixed(2) : null,
      high: band ? band.high.toFixed(2) : null,
      trades: st?.validTrades ?? 0,
      lots: st?.lotsTraded ?? 0,
      hitBySwan: hit,
      status,
    };
  });
  return { settings, assets, phase, swan, finished, market: out, livePrices: live };
}

function swanPublic(swan: Awaited<ReturnType<typeof loadSwan>>, assets: AssetRow[]) {
  if (!swan || swan.status !== "fired") return null;
  const hit = assets.filter((a) => !(swan.impacts[a.id] ?? ZERO).isZero());
  return {
    phase: swan.phase,
    name: swan.name,
    readAloud: swan.readAloud,
    firedAt: swan.firedAt,
    hits: hit.map((a) => ({ assetId: a.id, name: a.name, impact: swan.impacts[a.id].toFixed(6) })),
  };
}

async function tickerRows(db: Db, showTeams: boolean, limit = 30) {
  const rows = await db`
    select t.id, t.phase, t.desk, t.ticket, t.lots, t.price, t.created_at, a.name as asset, b.name as buyer, s.name as seller
    from trades t join assets a on a.id = t.asset_id join teams b on b.id = t.buyer_id join teams s on s.id = t.seller_id
    where t.status = 'executed' order by t.seq desc limit ${limit}`;
  return rows.map((r) => ({
    id: Number(r.id),
    ticket: ticketLabel(r.desk, r.phase, r.ticket),
    asset: r.asset,
    lots: r.lots,
    price: r.price,
    buyer: showTeams ? r.buyer : null,
    seller: showTeams ? r.seller : null,
    at: r.created_at,
  }));
}

/* ---------------- public market board ---------------- */

export async function boardView() {
  const snap = await marketSnapshot();
  const { settings, phase } = snap;
  return {
    version: settings.version,
    eventName: settings.eventName,
    competitionStatus: settings.competitionStatus,
    tradingLocked: settings.tradingLocked,
    circuitPct: settings.rules.circuitPct.toString(),
    circuitBase: settings.rules.circuitBase,
    phase,
    swan: swanPublic(snap.swan, snap.assets),
    assets: snap.market,
    ticker: await tickerRows(sql, settings.tickerShowsTeams),
    leaderboard: settings.leaderboardVisible || snap.finished ? publicBoard(await leaderboard(sql, snap.livePrices)) : null,
  };
}

/* ---------------- leaderboard ---------------- */

export async function leaderboard(db: Db, livePrices: Record<number, Dec>) {
  const settings = await loadSettings(db);
  const assets = await loadAssets(db);
  const teams = await db`select id, name, portfolio_no, active from teams order by portfolio_no nulls last, id`;
  const pos = await loadPositions(db);
  const start = await loadPhasePositions(db, 1, "start");
  const phaseOpen = async (ph: number) => {
    const r = await db`select asset_id, opening from phase_assets where phase = ${ph}`;
    return r.length ? (Object.fromEntries(r.map((x) => [x.asset_id, D(x.opening)])) as Record<number, Dec>) : null;
  };
  const open1 = Object.fromEntries(assets.map((a) => [a.id, a.phase1Opening])) as Record<number, Dec>;
  const [open2, open3] = [await phaseOpen(2), await phaseOpen(3)];
  const end1 = await loadPhasePositions(db, 1, "end");
  const end2 = await loadPhasePositions(db, 2, "end");
  const end3 = await loadPhasePositions(db, 3, "end");
  const finished = settings.competitionStatus === "finished";
  const cardValue = await startingValues(db, assets, open1);
  const counts = await db`
    select team, count(*)::int as n from (
      select buyer_id as team from trades where status = 'executed' union all select seller_id from trades where status = 'executed') x
    group by team`;
  const n = new Map(counts.map((c) => [c.team, c.n]));
  // tie rule: value after the previous phase, then the earlier last registered trade in the current phase
  const ph = Math.min(3, Math.max(1, Number(settings.currentPhase) || 1));
  const lastRows = await db`
    select team, (extract(epoch from max(created_at)) * 1000000)::bigint as last from (
      select buyer_id as team, created_at from trades where status = 'executed' and phase = ${ph}
      union all select seller_id, created_at from trades where status = 'executed' and phase = ${ph}) x
    group by team`;
  const lastTrade = new Map(lastRows.map((r) => [r.team as number, Number(r.last)]));
  const tieOrder = settings.tieOrder;
  const rows = teams.map((t) => {
    const p = pos.get(t.id) ?? { cash: ZERO, lots: {} };
    const live = portfolioValue(p, assets, livePrices);
    const st = start.get(t.id);
    // a team that joined after the start is measured against its card at the Phase 1 opening prices
    const startValue = st ? portfolioValue(st, assets, open1).value : (cardValue.get(t.portfolio_no) ?? settings.startingValue);
    const after = (end: Positions, prices: Record<number, Dec> | null) => {
      const e = end.get(t.id);
      return e && prices ? portfolioValue(e, assets, prices).value : null;
    };
    const after1 = open2 ? after(end1, open2) : null;
    const after2 = open3 ? after(end2, open3) : null;
    return {
      teamId: t.id as number,
      name: t.name as string,
      portfolioNo: (t.portfolio_no ?? 999) as number,
      active: t.active as boolean,
      prevValue: ph === 1 ? startValue : ph === 2 ? after1 : after2,
      lastTradeAt: lastTrade.get(t.id) ?? null,
      value: live.value,
      cash: live.cash,
      holdings: live.holdings,
      startValue,
      after1,
      after2,
      final: finished ? after(end3, livePrices) : null,
      trades: n.get(t.id) ?? 0,
    };
  });
  // only teams still in the competition are ranked; removed teams follow, without a rank
  const ranked = [...rankWithTieRule(rows.filter((r) => r.active), tieOrder), ...rows.filter((r) => !r.active).map((r) => ({ ...r, rank: 0, tied: false }))];
  return ranked.map((r) => ({
    rank: r.rank,
    tied: r.tied,
    teamId: r.teamId,
    name: r.name,
    portfolioNo: r.portfolioNo === 999 ? null : r.portfolioNo,
    active: r.active,
    value: s2(r.value)!,
    cash: s2(r.cash)!,
    holdings: s2(r.holdings)!,
    startValue: s2(r.startValue)!,
    change: r.startValue.isZero() ? "0" : r.value.div(r.startValue).sub(1).toFixed(8),
    profit: s2(r.value.sub(r.startValue))!,
    after1: s2(r.after1),
    after2: s2(r.after2),
    final: s2(r.final),
    trades: r.trades,
  }));
}

/** Value of each portfolio card at the given prices, by portfolio number. */
async function startingValues(db: Db, assets: AssetRow[], prices: Record<number, Dec>) {
  const cards = await db`select portfolio_no, cash from portfolios`;
  const lots = await db`select portfolio_no, asset_id, lots from portfolio_lots`;
  const out = new Map<number, Dec>();
  for (const c of cards) {
    const l: Record<number, number> = {};
    for (const x of lots) if (x.portfolio_no === c.portfolio_no) l[x.asset_id] = x.lots;
    out.set(c.portfolio_no, portfolioValue({ cash: D(c.cash), lots: l }, assets, prices).value);
  }
  return out;
}

type LbRow = Awaited<ReturnType<typeof leaderboard>>[number];
/** What teams and the board may see: teams still in the competition, without cash or holdings. */
function publicBoard(rows: LbRow[]) {
  return rows.filter((r) => r.active).map(publicRow);
}
function publicRow(r: LbRow) {
  return { rank: r.rank, tied: r.tied, name: r.name, value: r.value, profit: r.profit, change: r.change };
}

/* ---------------- team dashboard ---------------- */

const GENERIC_REASON: Record<string, string> = {
  CIRCUIT: "Price was outside the circuit band",
  SELLER_LOTS: "Seller did not hold enough lots",
  BUYER_CASH: "Buyer did not have enough cash",
  POSITION_LIMIT: "Buyer would go over the position limit",
  SAME_TEAM: "Buyer and seller were the same team",
  QUANTITY: "Quantity was not a whole number above 0",
  PRICE_ZERO: "Price was not above 0",
  PRICE_DECIMALS: "Price had more than 2 decimals",
  WRONG_DESK: "Slip was taken to the wrong desk",
  CLOSED: "Trading was closed",
  LOCKED: "Transactions were locked",
  BUYER_UNKNOWN: "Buyer team was not active",
  SELLER_UNKNOWN: "Seller team was not active",
};

/** Desk shown for an asset: with shared equity desks, a stock can go to either equity desk. */
function deskLabel(desk: DeskCode, shared?: boolean) {
  return shared && (desk === "A" || desk === "B") ? `${DESK_NAMES.A} or ${DESK_NAMES.B}` : DESK_NAMES[desk];
}

/* ---------------- team: average buying price and phase results ---------------- */

type TeamTrade = { phase: number; seq: string | number; asset_id: number; buyer_id: number; lots: number; value: string; status: string };

/**
 * Average buying price per asset, weighted by cost. Lots on the starting card count at the opening price of the
 * phase the team started in. A purchase adds its value to the cost. A sale removes lots at the average cost,
 * so the average does not change; when a team sells everything the cost restarts from 0.
 */
async function averageCosts(teamId: number, assets: AssetRow[], trades: TeamTrade[]) {
  const [first] = await sql`select phase, lots from phase_positions where team_id = ${teamId} and stage = 'start' order by phase limit 1`;
  const openings: Record<number, Dec> = Object.fromEntries(assets.map((a) => [a.id, a.phase1Opening]));
  if (first && first.phase > 1) {
    for (const r of await sql`select asset_id, opening from phase_assets where phase = ${first.phase}`) if (r.opening !== null) openings[r.asset_id] = D(r.opening);
  }
  const lots: Record<number, number> = {};
  const cost: Record<number, Dec> = {};
  for (const a of assets) {
    const n = Number(first?.lots?.[a.id] ?? first?.lots?.[String(a.id)] ?? 0);
    lots[a.id] = n;
    cost[a.id] = lotPrice(openings[a.id], a.unitsPerLot).mul(n);
  }
  const ordered = trades.filter((t) => t.status === "executed" && (!first || t.phase >= first.phase)).sort((x, y) => Number(x.seq) - Number(y.seq));
  for (const t of ordered) {
    const id = t.asset_id;
    if (t.buyer_id === teamId) {
      cost[id] = cost[id].add(D(t.value));
      lots[id] += t.lots;
    } else {
      const avg = lots[id] > 0 ? cost[id].div(lots[id]) : ZERO;
      lots[id] -= t.lots;
      cost[id] = lots[id] > 0 ? avg.mul(lots[id]) : ZERO;
    }
  }
  const out: Record<number, { avgPrice: Dec | null; cost: Dec }> = {};
  for (const a of assets) {
    const n = lots[a.id];
    out[a.id] = { avgPrice: n > 0 ? cost[a.id].div(a.unitsPerLot.mul(n)) : null, cost: n > 0 ? cost[a.id] : ZERO };
  }
  return out;
}

/**
 * Result of every completed phase for 1 team: value at the phase opening prices against value at the next opening
 * (the final prices after Phase 3), split by asset. Profit on an asset = value held at the end - value held at the
 * start + money received from sales - money paid for purchases, so the assets add up to the total change.
 */
async function phaseResults(teamId: number, assets: AssetRow[], trades: TeamTrade[]) {
  const done = await sql`select no from phases where status = 'completed' order by no`;
  const results = [];
  for (const { no: ph } of done) {
    const start = (await loadPhasePositions(sql, ph, "start")).get(teamId);
    if (!start) continue;
    const end = (await loadPhasePositions(sql, ph, "end")).get(teamId) ?? (ph < 3 ? (await loadPhasePositions(sql, ph + 1, "start")).get(teamId) : undefined);
    if (!end) continue;
    const pa = await sql`select asset_id, opening, coalesce(confirmed_next, suggested_next) as next from phase_assets where phase = ${ph}`;
    const open: Record<number, Dec> = {};
    const next: Record<number, Dec> = {};
    for (const a of assets) {
      const r = pa.find((x) => x.asset_id === a.id);
      open[a.id] = r?.opening != null ? D(r.opening) : a.phase1Opening;
      next[a.id] = r?.next != null ? D(r.next) : open[a.id];
    }
    const swan = await loadSwan(sql, ph);
    const swanFired = swan?.status === "fired";
    const rows = assets.map((a) => {
      const s = start.lots[a.id] ?? 0;
      const e = end.lots[a.id] ?? 0;
      let bought = ZERO;
      let sold = ZERO;
      let lotsBought = 0;
      let lotsSold = 0;
      for (const t of trades) {
        if (t.phase !== ph || t.asset_id !== a.id || t.status !== "executed") continue;
        if (t.buyer_id === teamId) (bought = bought.add(D(t.value))), (lotsBought += t.lots);
        else (sold = sold.add(D(t.value))), (lotsSold += t.lots);
      }
      const startValue = lotPrice(open[a.id], a.unitsPerLot).mul(s);
      const endValue = lotPrice(next[a.id], a.unitsPerLot).mul(e);
      const profit = endValue.sub(startValue).add(sold).sub(bought);
      return {
        assetId: a.id,
        name: a.name,
        quoteUnit: a.quoteUnit,
        startLots: s,
        endLots: e,
        lotsBought,
        lotsSold,
        openPrice: open[a.id].toFixed(2),
        nextPrice: next[a.id].toFixed(2),
        priceChange: open[a.id].isZero() ? "0" : next[a.id].div(open[a.id]).sub(1).toFixed(8),
        swanImpact: swanFired ? (swan!.impacts[a.id] ?? ZERO).toFixed(6) : null,
        startValue: startValue.toFixed(2),
        endValue: endValue.toFixed(2),
        bought: bought.toFixed(2),
        sold: sold.toFixed(2),
        profit: profit.toFixed(2),
        involved: s > 0 || e > 0 || lotsBought > 0 || lotsSold > 0,
      };
    });
    const startValue = portfolioValue(start, assets, open).value;
    const endValue = portfolioValue(end, assets, next).value;
    results.push({
      phase: ph,
      final: ph === 3,
      swanName: swanFired ? swan!.name : null,
      startValue: startValue.toFixed(2),
      startCash: start.cash.toFixed(2),
      endValue: endValue.toFixed(2),
      endCash: end.cash.toFixed(2),
      change: endValue.sub(startValue).toFixed(2),
      changePct: startValue.isZero() ? "0" : endValue.div(startValue).sub(1).toFixed(8),
      assets: rows,
    });
  }
  return results.sort((a, b) => b.phase - a.phase);
}

export async function teamView(teamId: number) {
  const snap = await marketSnapshot();
  const { settings, assets, phase } = snap;
  const [team] = await sql`select id, name, portfolio_no, active from teams where id = ${teamId}`;
  const pos = (await loadPositions(sql)).get(teamId) ?? { cash: ZERO, lots: {} };
  const start = (await loadPhasePositions(sql, 1, "start")).get(teamId);
  const phaseStart = (await loadPhasePositions(sql, settings.currentPhase, "start")).get(teamId);
  const limits = await loadPositionLimits(sql, assets, settings.rules);
  const open1 = Object.fromEntries(assets.map((a) => [a.id, a.phase1Opening]));
  const live = portfolioValue(pos, assets, snap.livePrices);
  const startValue = start ? portfolioValue(start, assets, open1).value : ((await startingValues(sql, assets, open1)).get(team.portfolio_no) ?? settings.startingValue);
  const myTrades = (await sql`
    select phase, seq, asset_id, buyer_id, lots, value, status from trades where buyer_id = ${teamId} or seller_id = ${teamId}`) as unknown as TeamTrade[];
  const costs = await averageCosts(teamId, assets, myTrades);
  const results = await phaseResults(teamId, assets, myTrades);
  const holdings = assets.map((a) => {
    const lots = pos.lots[a.id] ?? 0;
    const lp = lotPrice(snap.livePrices[a.id], a.unitsPerLot);
    const c = costs[a.id];
    return {
      avgPrice: c.avgPrice ? c.avgPrice.toFixed(2) : null,
      cost: c.cost.toFixed(2),
      unrealised: lots > 0 ? lp.mul(lots).sub(c.cost).toFixed(2) : null,
      assetId: a.id,
      name: a.name,
      desk: deskLabel(a.desk, snap.settings.rules.equityDesksShared),
      quoteUnit: a.quoteUnit,
      lotLabel: a.lotLabel,
      lots,
      lotsAtPhaseStart: phaseStart?.lots[a.id] ?? lots,
      price: snap.livePrices[a.id].toFixed(2),
      lotPrice: lp.toFixed(2),
      value: lp.mul(lots).toFixed(2),
      maxLots: limits[a.id],
      room: Math.max(limits[a.id] - lots, 0),
    };
  });
  const trades = await sql`
    select t.*, a.name as asset, b.name as buyer, s.name as seller from trades t
    join assets a on a.id = t.asset_id join teams b on b.id = t.buyer_id join teams s on s.id = t.seller_id
    where t.buyer_id = ${teamId} or t.seller_id = ${teamId} order by t.seq desc`;
  const rejected = await sql`
    select r.id, r.phase, r.code, r.created_at, r.lots, r.price, a.name as asset, b.name as buyer, s.name as seller, r.buyer_id
    from rejected_slips r left join assets a on a.id = r.asset_id left join teams b on b.id = r.buyer_id left join teams s on s.id = r.seller_id
    where (r.buyer_id = ${teamId} or r.seller_id = ${teamId}) order by r.id desc limit 50`;
  const history = [
    ...trades.map((t) => {
      const buy = t.buyer_id === teamId;
      return {
        key: `t${t.id}`,
        id: ticketLabel(t.desk, t.phase, t.ticket),
        phase: t.phase,
        at: t.created_at,
        asset: t.asset,
        side: buy ? "Buy" : "Sell",
        lots: t.lots,
        price: t.price,
        value: t.value,
        counterparty: buy ? t.seller : t.buyer,
        cashAfter: buy ? t.buyer_cash_after : t.seller_cash_after,
        status: t.status === "reversed" ? "Reversed" : "Executed",
        note: t.status === "reversed" ? "Reversed by the organiser" : t.after_black_swan ? "After the black swan" : "",
      };
    }),
    ...rejected.map((r) => {
      const buy = r.buyer_id === teamId;
      return {
        key: `r${r.id}`,
        id: "",
        phase: r.phase,
        at: r.created_at,
        asset: r.asset ?? "",
        side: buy ? "Buy" : "Sell",
        lots: Number(r.lots) || 0,
        price: r.price,
        value: null,
        counterparty: (buy ? r.seller : r.buyer) ?? "Team not on the list",
        cashAfter: null,
        status: "Rejected",
        note: GENERIC_REASON[r.code] ?? "Slip did not pass the checks",
      };
    }),
  ].sort((x, y) => new Date(y.at).getTime() - new Date(x.at).getTime());

  const news = await publishedNews();
  const lb = settings.leaderboardVisible || snap.finished ? await leaderboard(sql, snap.livePrices) : null;
  const myRow = lb?.find((r) => r.teamId === teamId);
  const myRank = myRow?.rank || null;
  return {
    version: settings.version,
    eventName: settings.eventName,
    competitionStatus: settings.competitionStatus,
    tradingLocked: settings.tradingLocked,
    circuitPct: settings.rules.circuitPct.toString(),
    team: { id: team.id, name: team.name, portfolioNo: team.portfolio_no, active: team.active },
    phase,
    swan: swanPublic(snap.swan, assets),
    overview: {
      startValue: startValue.toFixed(2),
      value: live.value.toFixed(2),
      cash: live.cash.toFixed(2),
      holdings: live.holdings.toFixed(2),
      profit: live.value.sub(startValue).toFixed(2),
      change: startValue.isZero() ? "0" : live.value.div(startValue).sub(1).toFixed(8),
      rank: myRank,
      rankTied: !!myRow?.tied,
      teams: lb ? lb.filter((r) => r.active).length : null,
    },
    holdings,
    phaseResults: results,
    profiles: await profilesView(),
    market: snap.market,
    history,
    news,
    leaderboard: lb ? publicBoard(lb) : null,
  };
}

export async function publishedNews() {
  const items = await sql`
    select id, phase, number, headline, body, coalesce(published_at, publish_at) as published_at from news_items
    where status = 'published' or (status = 'scheduled' and publish_at <= now())
    order by phase desc, number asc`;
  const intros = await sql`select phase, text from news_intros`;
  const docs = await sql`select id, phase, filename, created_at from news_documents where published order by phase desc, id`;
  const phases = [...new Set([...items.map((i) => i.phase), ...docs.map((d) => d.phase)])].sort((a, b) => b - a);
  return phases.map((ph) => ({
    phase: ph,
    intro: intros.find((i) => i.phase === ph)?.text ?? "",
    items: items.filter((i) => i.phase === ph).map((i) => ({ id: i.id, number: i.number, headline: i.headline, body: i.body, publishedAt: i.published_at })),
    documents: docs.filter((d) => d.phase === ph).map((d) => ({ id: d.id, filename: d.filename })),
  }));
}

/* ---------------- broker desk ---------------- */

export async function brokerView(desk: DeskCode | null) {
  const snap = await marketSnapshot();
  const { settings, assets, phase } = snap;
  const limits = await loadPositionLimits(sql, assets, settings.rules);
  const teams = await sql`select id, name, portfolio_no from teams where active order by portfolio_no nulls last, name`;
  const deskFilter = desk ?? null;
  const trades = await sql`
    select t.id, t.phase, t.desk, t.ticket, t.lots, t.price, t.value, t.status, t.after_black_swan, t.created_at, t.entered_by_name,
           a.name as asset, b.name as buyer, s.name as seller
    from trades t join assets a on a.id = t.asset_id join teams b on b.id = t.buyer_id join teams s on s.id = t.seller_id
    where t.phase = ${settings.currentPhase} and (${deskFilter}::char is null or t.desk = ${deskFilter})
    order by t.seq desc limit 60`;
  const rejected = await sql`
    select r.id, r.created_at, r.code, r.message, r.lots, r.price, a.name as asset, b.name as buyer, s.name as seller
    from rejected_slips r left join assets a on a.id = r.asset_id left join teams b on b.id = r.buyer_id left join teams s on s.id = r.seller_id
    where r.phase = ${settings.currentPhase} and (${deskFilter}::char is null or r.desk = ${deskFilter})
    order by r.id desc limit 30`;
  const swan = await loadSwan(sql, settings.currentPhase);
  return {
    version: settings.version,
    eventName: settings.eventName,
    competitionStatus: settings.competitionStatus,
    tradingLocked: settings.tradingLocked,
    circuitPct: settings.rules.circuitPct.toString(),
    circuitBase: settings.rules.circuitBase,
    desk,
    deskName: desk ? DESK_NAMES[desk] : "All desks",
    phase,
    swanArmed: swan?.status === "armed",
    swan: swanPublic(swan, assets),
    assets: snap.market
      .filter((a) => !desk || deskAccepts(a.desk, desk, settings.rules.equityDesksShared))
      .map((a) => ({ ...a, positionLimit: limits[a.id] })),
    teams: teams.map((t) => ({ id: t.id, name: t.name, portfolioNo: t.portfolio_no })),
    tickets: trades.map((t) => ({
      id: Number(t.id),
      ticket: ticketLabel(t.desk, t.phase, t.ticket),
      asset: t.asset,
      buyer: t.buyer,
      seller: t.seller,
      lots: t.lots,
      price: t.price,
      value: t.value,
      status: t.status,
      afterSwan: t.after_black_swan,
      at: t.created_at,
      by: t.entered_by_name,
    })),
    rejected: rejected.map((r) => ({ id: Number(r.id), at: r.created_at, message: r.message, asset: r.asset, buyer: r.buyer, seller: r.seller, lots: r.lots, price: r.price })),
  };
}

/* ---------------- organiser ---------------- */

export async function adminCore() {
  const snap = await marketSnapshot();
  const { settings, assets, phase } = snap;
  const phases = await sql`select * from phases order by no`;
  const swans = await sql`select * from black_swans order by phase`;
  const impacts = await sql`select * from black_swan_impacts order by phase, asset_id`;
  const lastTickets = await sql`select desk, max(ticket)::int as m, count(*)::int as n from trades where phase = ${settings.currentPhase} group by desk`;
  const rejectedCount = await sql`select desk, count(*)::int as n from rejected_slips where phase = ${settings.currentPhase} group by desk`;
  const phaseAssets = await sql`select * from phase_assets order by phase, asset_id`;
  const news = await loadNewsEffects(sql, settings.currentPhase);
  const market = await loadMarket(sql, settings.currentPhase);
  const proposed = market.assets.size ? closePhase(market, { assets, newsEffect: news, settings: settings.rules }) : [];
  const limits = await loadPositionLimits(sql, assets, settings.rules);
  const lb = settings.competitionStatus === "setup" ? [] : await leaderboard(sql, snap.livePrices);
  const teamsRaw = await sql`select id, name, portfolio_no, active, login_code, login_enabled, locked_until from teams order by portfolio_no nulls last, id`;
  return {
    version: settings.version,
    settings: {
      eventName: settings.eventName,
      circuitPct: settings.rules.circuitPct.toString(),
      circuitBase: settings.rules.circuitBase,
      newsWeight: settings.rules.newsWeight.toString(),
      tradingWeight: settings.rules.tradingWeight.toString(),
      minPriceSettingValue: settings.rules.minPriceSettingValue.toFixed(2),
      positionLimitPct: settings.rules.positionLimitPct.toString(),
      equityDesksShared: !!settings.rules.equityDesksShared,
      startingValue: settings.startingValue.toFixed(2),
      phaseMinutes: settings.phaseMinutes,
      currentPhase: settings.currentPhase,
      competitionStatus: settings.competitionStatus,
      tradingLocked: settings.tradingLocked,
      leaderboardVisible: settings.leaderboardVisible,
      tickerShowsTeams: settings.tickerShowsTeams,
      tieOrder: settings.tieOrder,
    },
    phase,
    phases: phases.map((p) => ({ no: p.no, status: p.status, newsReleasedAt: p.news_released_at, tradingStartedAt: p.trading_started_at, closedAt: p.closed_at, completedAt: p.completed_at })),
    swans: swans.map((b) => ({
      phase: b.phase,
      name: b.name,
      readAloud: b.read_aloud,
      realEvent: b.real_event,
      source: b.source,
      status: b.status,
      firedAt: b.fired_at,
      firedBy: b.fired_by,
      cutoff: b.status === "fired" ? { A: b.cutoff_a, B: b.cutoff_b, C: b.cutoff_c } : null,
      impacts: Object.fromEntries(impacts.filter((i) => i.phase === b.phase).map((i) => [i.asset_id, i.impact])),
    })),
    desks: (["A", "B", "C"] as DeskCode[]).map((d) => ({
      code: d,
      name: DESK_NAMES[d],
      lastTicket: lastTickets.find((r) => r.desk === d)?.m ?? 0,
      trades: lastTickets.find((r) => r.desk === d)?.n ?? 0,
      rejected: rejectedCount.find((r) => r.desk === d)?.n ?? 0,
    })),
    market: snap.market.map((m) => ({ ...m, positionLimit: limits[m.id] })),
    proposed: proposed.map((p) => ({
      assetId: p.assetId,
      opening: s2(p.opening),
      impact: p.impact.toString(),
      reference: s2(p.reference),
      lastTraded: s2(p.lastTraded),
      tradingMove: p.tradingMove.toFixed(8),
      newsEffect: p.newsEffect.toString(),
      newsPrice: s2(p.newsPrice),
      suggestedNext: s2(p.suggestedNext),
      priceSettingTrades: p.priceSettingTrades,
    })),
    phaseAssets: phaseAssets.map((r) => ({
      phase: r.phase,
      assetId: r.asset_id,
      opening: r.opening,
      reference: r.reference,
      running: r.running,
      impact: r.impact,
      validTrades: r.valid_trades,
      lotsTraded: r.lots_traded,
      suggestedNext: r.suggested_next,
      confirmedNext: r.confirmed_next,
    })),
    swan: swanPublic(snap.swan, assets),
    leaderboard: lb,
    teams: teamsRaw.map((t) => ({
      id: t.id,
      name: t.name,
      portfolioNo: t.portfolio_no,
      active: t.active,
      loginCode: t.login_code,
      loginEnabled: t.login_enabled,
      lockedUntil: t.locked_until,
    })),
  };
}

export async function adminTrades(phase: number | null) {
  const trades = await sql`
    select t.*, a.name as asset, b.name as buyer, s.name as seller from trades t
    join assets a on a.id = t.asset_id join teams b on b.id = t.buyer_id join teams s on s.id = t.seller_id
    where (${phase}::int is null or t.phase = ${phase}) order by t.seq desc`;
  const rejected = await sql`
    select r.*, a.name as asset, b.name as buyer, s.name as seller from rejected_slips r
    left join assets a on a.id = r.asset_id left join teams b on b.id = r.buyer_id left join teams s on s.id = r.seller_id
    where (${phase}::int is null or r.phase = ${phase}) order by r.id desc limit 500`;
  const corrections = await sql`select c.*, a.name as asset from price_corrections c join assets a on a.id = c.asset_id order by c.seq desc`;
  return {
    trades: trades.map((t) => ({
      id: Number(t.id),
      seq: Number(t.seq),
      ticket: ticketLabel(t.desk, t.phase, t.ticket),
      phase: t.phase,
      desk: t.desk,
      asset: t.asset,
      buyer: t.buyer,
      seller: t.seller,
      lots: t.lots,
      price: t.price,
      value: t.value,
      afterSwan: t.after_black_swan,
      setsPrice: t.sets_price,
      status: t.status,
      buyerCashAfter: t.buyer_cash_after,
      sellerCashAfter: t.seller_cash_after,
      by: t.entered_by_name,
      at: t.created_at,
      reversedAt: t.reversed_at,
      reversedBy: t.reversed_by,
      reversalReason: t.reversal_reason,
    })),
    rejected: rejected.map((r) => ({
      id: Number(r.id),
      phase: r.phase,
      desk: r.desk,
      asset: r.asset,
      buyer: r.buyer,
      seller: r.seller,
      lots: r.lots,
      price: r.price,
      code: r.code,
      message: r.message,
      by: r.entered_by_name,
      at: r.created_at,
    })),
    corrections: corrections.map((c) => ({ id: Number(c.id), phase: c.phase, asset: c.asset, oldPrice: c.old_price, newPrice: c.new_price, reason: c.reason, by: c.by_name, at: c.created_at })),
  };
}

export async function adminSetup() {
  const settings = await loadSettings(sql);
  const assets = await loadAssets(sql);
  const portfolios = await sql`select * from portfolios order by portfolio_no`;
  const plots = await sql`select * from portfolio_lots`;
  const effects = await sql`select * from news_effects order by phase, asset_id`;
  const items = await sql`select * from news_items order by phase, number`;
  const intros = await sql`select * from news_intros order by phase`;
  const docs = await sql`select id, phase, filename, published, created_at, length(data) as bytes from news_documents order by phase, id`;
  const staff = await sql`select id, username, display_name, role, desk, active from users order by role desc, username`;
  const open1 = Object.fromEntries(assets.map((a) => [a.id, a.phase1Opening]));
  const limits = await loadPositionLimits(sql, assets, settings.rules);
  // Fairness Check sheet, with the news effects and black swans as they stand now
  const startPos: Positions = new Map();
  for (const p of portfolios) {
    const lots: Record<number, number> = {};
    for (const l of plots.filter((x) => x.portfolio_no === p.portfolio_no)) lots[l.asset_id] = l.lots;
    startPos.set(p.portfolio_no, { cash: D(p.cash), lots });
  }
  const imp = await sql`select * from black_swan_impacts`;
  const impacts: Record<number, Record<number, Dec>> = { 1: {}, 2: {}, 3: {} };
  for (const i of imp) impacts[i.phase][i.asset_id] = D(i.impact);
  const news: Record<number, Record<number, Dec>> = { 1: {}, 2: {}, 3: {} };
  for (const e of effects) news[e.phase][e.asset_id] = D(e.effect);
  const fair = fairnessCheck({ assets, phase1Opening: open1, impacts, news, newsWeight: settings.rules.newsWeight, start: startPos, baseValue: settings.startingValue });
  return {
    assets: assets.map((a) => ({
      id: a.id,
      name: a.name,
      fullName: a.fullName,
      code: a.code,
      desk: a.desk,
      deskName: deskLabel(a.desk, settings.rules.equityDesksShared),
      sector: a.sector,
      quoteUnit: a.quoteUnit,
      unitsPerLot: a.unitsPerLot.toString(),
      lotLabel: a.lotLabel,
      phase1Opening: a.phase1Opening.toFixed(2),
      lotPrice: lotPrice(a.phase1Opening, a.unitsPerLot).toFixed(2),
      positionLimit: limits[a.id],
      limitOverride: a.limitOverride,
    })),
    portfolios: portfolios.map((p) => {
      const pos = startPos.get(p.portfolio_no)!;
      const v = portfolioValue(pos, assets, open1);
      return { portfolioNo: p.portfolio_no, cash: p.cash, lots: pos.lots, holdings: v.holdings.toFixed(2), value: v.value.toFixed(2) };
    }),
    newsEffects: effects.map((e) => ({
      phase: e.phase,
      assetId: e.asset_id,
      effect: e.effect,
      storyNo: e.story_no,
      headline: e.headline,
      realEvent: e.real_event,
      explanation: e.explanation,
      realMove: e.real_move,
      source: e.source,
    })),
    newsItems: items.map((i) => ({ id: i.id, phase: i.phase, number: i.number, headline: i.headline, body: i.body, status: i.status, publishAt: i.publish_at, publishedAt: i.published_at })),
    intros: intros.map((i) => ({ phase: i.phase, text: i.text })),
    documents: docs.map((d) => ({ id: d.id, phase: d.phase, filename: d.filename, published: d.published, bytes: d.bytes, at: d.created_at })),
    staff: staff.map((u) => ({ id: u.id, username: u.username, displayName: u.display_name, role: u.role, desk: u.desk, active: u.active })),
    fairness: {
      gaps: fair.gaps.map((g) => ({ gap: g.gap.toFixed(2), pct: g.pct.toFixed(8) })),
      worstPct: fair.worstPct.toFixed(8),
      prices: fair.prices.map((p) => Object.fromEntries(Object.entries(p).map(([k, v]) => [k, v.toFixed(2)]))),
      teams: fair.teams.map((t) => ({ portfolioNo: t.teamId, values: t.values.map((v) => v.toFixed(2)) })),
    },
  };
}

export async function adminAudit(limit = 300) {
  const rows = await sql`select id, at, actor_kind, actor_name, action, entity, entity_id, before, after, note from audit_log order by id desc limit ${limit}`;
  return rows.map((r) => ({
    id: Number(r.id),
    at: r.at,
    actor: `${r.actor_name} (${r.actor_kind})`,
    action: r.action,
    entity: r.entity,
    entityId: r.entity_id,
    before: r.action === "competition.reset" ? "(archive of the run before the reset)" : r.before,
    after: r.after,
    note: r.note,
  }));
}

/* ---------------- rulebook and profiles ---------------- */

export async function rulebookView() {
  const [p] = await sql`select title, body, updated_at from site_pages where slug = 'rulebook'`;
  const [s] = await sql`select event_name from app_settings where id = 1`;
  return { eventName: s?.event_name ?? "Market Mayhem", title: p?.title ?? "Rulebook", body: p?.body ?? "", updatedAt: p?.updated_at ?? null };
}

export async function profilesView() {
  const rows = await sql`select p.asset_id, p.what, p.money_label, p.money, p.moves, p.updated_at, p.updated_by
                         from asset_profiles p join assets a on a.id = p.asset_id order by a.id`;
  return rows.map((r) => ({
    assetId: Number(r.asset_id),
    what: r.what as string,
    moneyLabel: r.money_label as string,
    money: (r.money ?? []) as string[],
    moves: (r.moves ?? []) as string[],
    updatedAt: r.updated_at,
    updatedBy: r.updated_by as string | null,
  }));
}

export async function adminContent() {
  const [p] = await sql`select title, body, updated_at, updated_by from site_pages where slug = 'rulebook'`;
  const assets = await sql`select id, name, desk from assets order by id`;
  return {
    rulebook: p ? { title: p.title as string, body: p.body as string, updatedAt: p.updated_at, updatedBy: p.updated_by as string | null } : null,
    assets: assets.map((a) => ({ id: Number(a.id), name: a.name as string, desk: a.desk as string })),
    profiles: await profilesView(),
  };
}
