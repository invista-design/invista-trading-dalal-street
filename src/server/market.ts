import "server-only";
import { D, Dec, ZERO } from "@/lib/engine/decimal";
import { MarketState, positionLimits, runPhase } from "@/lib/engine/engine";
import type { AssetDef, DeskCode, LedgerEntry, PhaseOutput, Positions, RuleSettings } from "@/lib/engine/types";
import type { Db, Tx } from "./db";
import type { Actor } from "./auth";

export class UserError extends Error {
  constructor(message: string, public code = "BAD_REQUEST", public status = 400, public details?: unknown) {
    super(message);
  }
}

export interface Settings {
  eventName: string;
  rules: RuleSettings;
  startingValue: Dec;
  phaseMinutes: number;
  currentPhase: number;
  competitionStatus: "setup" | "live" | "finished";
  tradingLocked: boolean;
  leaderboardVisible: boolean;
  tickerShowsTeams: boolean;
  tieOrder: number[];
  version: number;
}

export async function loadSettings(db: Db): Promise<Settings> {
  const [s] = await db`select * from app_settings where id = 1`;
  return {
    eventName: s.event_name,
    rules: {
      circuitPct: D(s.circuit_pct),
      circuitBase: s.circuit_base,
      newsWeight: D(s.news_weight),
      tradingWeight: D(s.trading_weight),
      minPriceSettingValue: D(s.min_price_setting_value),
      positionLimitPct: D(s.position_limit_pct),
      equityDesksShared: s.equity_desks_shared !== false,
    },
    startingValue: D(s.starting_value),
    phaseMinutes: s.phase_minutes,
    currentPhase: s.current_phase,
    competitionStatus: s.competition_status,
    tradingLocked: s.trading_locked,
    leaderboardVisible: s.leaderboard_visible,
    tickerShowsTeams: s.ticker_shows_teams,
    tieOrder: Array.isArray(s.tie_order) ? s.tie_order.map(Number) : [],
    version: Number(s.version),
  };
}

export interface AssetRow extends AssetDef {
  fullName: string;
  code: string;
  deskPosition: number;
  sector: string;
  quoteUnit: string;
  lotLabel: string;
  phase1Opening: Dec;
  limitOverride: number | null;
}

export async function loadAssets(db: Db): Promise<AssetRow[]> {
  const rows = await db`select * from assets order by id`;
  return rows.map((a) => ({
    id: a.id,
    name: a.name,
    desk: a.desk as DeskCode,
    unitsPerLot: D(a.units_per_lot),
    fullName: a.full_name,
    code: a.code,
    deskPosition: a.desk_position,
    sector: a.sector,
    quoteUnit: a.quote_unit,
    lotLabel: a.lot_label,
    phase1Opening: D(a.phase1_opening),
    limitOverride: a.position_limit_override,
  }));
}

export interface TeamRow {
  id: number;
  name: string;
  portfolioNo: number | null;
  active: boolean;
  cash: Dec;
}

export async function loadTeams(db: Db): Promise<TeamRow[]> {
  const rows = await db`select id, name, portfolio_no, active, cash from teams order by portfolio_no nulls last, id`;
  return rows.map((t) => ({ id: t.id, name: t.name, portfolioNo: t.portfolio_no, active: t.active, cash: D(t.cash) }));
}

export async function loadPositions(db: Db): Promise<Positions> {
  const teams = await db`select id, cash from teams`;
  const hold = await db`select team_id, asset_id, lots from holdings`;
  const out: Positions = new Map();
  for (const t of teams) out.set(t.id, { cash: D(t.cash), lots: {} });
  for (const h of hold) {
    const p = out.get(h.team_id);
    if (p) p.lots[h.asset_id] = h.lots;
  }
  return out;
}

export async function loadPhasePositions(db: Db, phase: number, stage: "start" | "end"): Promise<Positions> {
  const rows = await db`select team_id, cash, lots from phase_positions where phase = ${phase} and stage = ${stage}`;
  const out: Positions = new Map();
  for (const r of rows) {
    const lots: Record<number, number> = {};
    for (const [k, v] of Object.entries(r.lots as Record<string, number>)) lots[Number(k)] = v;
    out.set(r.team_id, { cash: D(r.cash), lots });
  }
  return out;
}

/** Position limits: 35% of all the lots of an asset at the start of the competition, unless the organiser set a limit. */
export async function loadPositionLimits(db: Db, assets: AssetRow[], rules: RuleSettings): Promise<Record<number, number>> {
  // Assets!L5: ROUNDDOWN(limit % x lots held by all teams, 0). Once the competition starts the totals are frozen,
  // so a team added or deleted later does not move the limits.
  const frozen = await db`select id, start_total_lots from assets where start_total_lots is not null`;
  let lim: Record<number, number>;
  if (frozen.length) {
    const total = new Map(frozen.map((r) => [r.id as number, r.start_total_lots as number]));
    lim = Object.fromEntries(assets.map((a) => [a.id, D(total.get(a.id) ?? 0).mul(rules.positionLimitPct).toDecimalPlaces(0, 1).toNumber()]));
  } else {
    // before the start: the portfolio cards of the teams in the competition
    const rows = await db`select l.portfolio_no, l.asset_id, l.lots from portfolio_lots l join teams t on t.portfolio_no = l.portfolio_no where t.active`;
    const start: Positions = new Map();
    for (const r of rows) {
      const p = start.get(r.portfolio_no) ?? { cash: ZERO, lots: {} };
      p.lots[r.asset_id] = r.lots;
      start.set(r.portfolio_no, p);
    }
    lim = positionLimits(start, assets, rules.positionLimitPct);
  }
  for (const a of assets) if (a.limitOverride !== null) lim[a.id] = a.limitOverride;
  return lim;
}

export interface SwanRow {
  phase: number;
  name: string;
  readAloud: string;
  status: "not_fired" | "armed" | "fired";
  firedAt: string | null;
  cutoff: Record<DeskCode, number> | null;
  fireSeq: number | null;
  impacts: Record<number, Dec>;
}

export async function loadSwan(db: Db, phase: number): Promise<SwanRow | null> {
  const [b] = await db`select * from black_swans where phase = ${phase}`;
  if (!b) return null;
  const imp = await db`select asset_id, impact from black_swan_impacts where phase = ${phase}`;
  return {
    phase,
    name: b.name,
    readAloud: b.read_aloud,
    status: b.status,
    firedAt: b.fired_at,
    cutoff: b.status === "fired" ? { A: b.cutoff_a, B: b.cutoff_b, C: b.cutoff_c } : null,
    fireSeq: b.fire_seq === null ? null : Number(b.fire_seq),
    impacts: Object.fromEntries(imp.map((i) => [i.asset_id, D(i.impact)])),
  };
}

export async function loadMarket(db: Db, phase: number): Promise<MarketState> {
  const rows = await db`select * from phase_assets where phase = ${phase}`;
  const swan = await loadSwan(db, phase);
  const fired = swan?.status === "fired";
  const m: MarketState = { assets: new Map(), swanFired: fired, swanApplied: { A: fired, B: fired, C: fired } };
  for (const r of rows) {
    m.assets.set(r.asset_id, {
      opening: D(r.opening),
      impact: D(r.impact),
      reference: D(r.reference),
      running: D(r.running),
      validTrades: r.valid_trades,
      lotsTraded: r.lots_traded,
      priceSettingTrades: r.price_setting_trades,
      priceSettingAfterSwan: r.price_setting_after_swan,
    });
  }
  return m;
}

export async function loadNewsEffects(db: Db, phase: number): Promise<Record<number, Dec>> {
  const rows = await db`select asset_id, effect from news_effects where phase = ${phase}`;
  return Object.fromEntries(rows.map((r) => [r.asset_id, D(r.effect)]));
}

/** Rebuilds a phase from its starting positions and every ledger entry, exactly as the workbook would. */
export async function replayPhase(
  db: Db,
  phase: number,
  opts: { cancelTradeIds?: number[]; ignoreSwan?: boolean } = {},
): Promise<{ out: PhaseOutput; tradeIds: Map<string, { id: number; ticket: number; desk: DeskCode; status: string }> }> {
  const settings = await loadSettings(db);
  const assets = await loadAssets(db);
  const limits = await loadPositionLimits(db, assets, settings.rules);
  const start = await loadPhasePositions(db, phase, "start");
  const openingRows = await db`select asset_id, opening from phase_assets where phase = ${phase}`;
  const opening = Object.fromEntries(openingRows.map((r) => [r.asset_id, D(r.opening)]));
  const news = await loadNewsEffects(db, phase);
  const swan = await loadSwan(db, phase);
  const fired = !opts.ignoreSwan && swan?.status === "fired";
  const trades = await db`select * from trades where phase = ${phase}`;
  const corrections = await db`select * from price_corrections where phase = ${phase}`;
  const cancel = new Set(opts.cancelTradeIds ?? []);
  const items: { seq: number; e: LedgerEntry }[] = [];
  const tradeIds = new Map<string, { id: number; ticket: number; desk: DeskCode; status: string }>();
  for (const t of trades) {
    const key = `t${t.id}`;
    tradeIds.set(key, { id: Number(t.id), ticket: t.ticket, desk: t.desk, status: t.status });
    items.push({
      seq: Number(t.seq),
      e: {
        key,
        desk: t.desk,
        ticket: t.ticket,
        buyerId: t.buyer_id,
        sellerId: t.seller_id,
        assetId: t.asset_id,
        lots: D(t.lots),
        price: D(t.price),
        cancelled: t.status === "reversed" || cancel.has(Number(t.id)),
      },
    });
  }
  for (const c of corrections) items.push({ seq: Number(c.seq), e: { kind: "price", key: `c${c.id}`, assetId: c.asset_id, price: D(c.new_price) } });
  if (fired && swan!.fireSeq !== null) items.push({ seq: swan!.fireSeq, e: { kind: "swan", key: "swan" } });
  items.sort((a, b) => a.seq - b.seq);
  const allTeams = await db`select id from teams`;
  const out = runPhase({
    phase,
    assets,
    settings: settings.rules,
    opening,
    newsEffect: news,
    blackSwan: fired ? { fired: true, impacts: swan!.impacts, cutoff: swan!.cutoff! } : null,
    positionLimit: limits,
    activeTeams: new Set(allTeams.map((t) => t.id)), // a team switched off later keeps its earlier trades
    start,
    slips: items.map((i) => i.e),
    cashScope: "global",
  });
  return { out, tradeIds };
}

/** Writes the result of a replay into the live tables. */
export async function writeReplay(tx: Tx, phase: number, out: PhaseOutput) {
  for (const [teamId, p] of out.end) {
    await tx`update teams set cash = ${p.cash.toFixed(2)} where id = ${teamId}`;
    for (const [assetId, lots] of Object.entries(p.lots)) {
      await tx`
        insert into holdings (team_id, asset_id, lots) values (${teamId}, ${Number(assetId)}, ${lots})
        on conflict (team_id, asset_id) do update set lots = excluded.lots`;
    }
  }
  for (const a of out.assets) {
    await tx`
      update phase_assets set impact = ${a.impact.toFixed(6)}, reference = ${a.reference.toFixed(2)},
        running = ${a.lastTraded.toFixed(2)}, valid_trades = ${a.validTrades}, lots_traded = ${a.lotsTraded},
        price_setting_trades = ${a.priceSettingAll}, price_setting_after_swan = ${a.priceSettingAfterSwan}
      where phase = ${phase} and asset_id = ${a.assetId}`;
  }
  for (const s of out.slips) {
    if (!s.key.startsWith("t") || s.status !== "OK") continue;
    await tx`
      update trades set after_black_swan = ${s.afterBlackSwan}, sets_price = ${s.setsPrice},
        buyer_cash_after = ${s.buyerCashAfter!.toFixed(2)}, seller_cash_after = ${s.sellerCashAfter!.toFixed(2)}
      where id = ${Number(s.key.slice(1))}`;
  }
}

export async function lockMarket(tx: Tx) {
  await tx`select pg_advisory_xact_lock(742001)`;
}

export async function bumpVersion(tx: Tx): Promise<number> {
  const [r] = await tx`update app_settings set version = version + 1, updated_at = now() where id = 1 returning version`;
  return Number(r.version);
}

export async function audit(
  db: Db,
  actor: Actor | { kind: "system"; name: string },
  action: string,
  entity: string | null,
  entityId: string | number | null,
  before: unknown,
  after: unknown,
  note?: string,
) {
  await db`
    insert into audit_log (actor_kind, actor_name, action, entity, entity_id, before, after, note)
    values (${actor.kind}, ${actor.name}, ${action}, ${entity}, ${entityId === null ? null : String(entityId)},
            ${before === null || before === undefined ? null : db.json(JSON.parse(JSON.stringify(before)))},
            ${after === null || after === undefined ? null : db.json(JSON.parse(JSON.stringify(after)))}, ${note ?? null})`;
}

export function requireOrganiser(actor: Actor | null): asserts actor is Extract<Actor, { kind: "organiser" }> {
  if (!actor || actor.kind !== "organiser") throw new UserError("Organiser login needed", "FORBIDDEN", 403);
}

export function deskOfAsset(assets: AssetRow[], assetId: number): DeskCode | null {
  return assets.find((a) => a.id === assetId)?.desk ?? null;
}

export { ZERO };
