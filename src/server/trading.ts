import "server-only";
import { D, Dec, ZERO } from "@/lib/engine/decimal";
import { executeTrade, recordValidTrade, validateSlip, Validation } from "@/lib/engine/engine";
import { DESK_NAMES, DeskCode } from "@/lib/engine/types";
import { formatINR } from "@/lib/format";
import type { Actor } from "./auth";
import { sql, Tx } from "./db";
import {
  UserError,
  audit,
  bumpVersion,
  loadAssets,
  loadMarket,
  loadPositionLimits,
  loadPositions,
  loadSettings,
  loadSwan,
  lockMarket,
  replayPhase,
  writeReplay,
} from "./market";
import { pushChange } from "./realtime";

export interface SlipInput {
  buyerId: number;
  sellerId: number;
  assetId: number;
  lots: string;
  price: string;
  idempotencyKey: string;
  confirmDuplicate?: boolean;
}

export interface TradeResult {
  ok: boolean;
  code: string;
  message: string;
  ticket?: string;
  tradeId?: number;
  value?: string;
  low?: string | null;
  high?: string | null;
  replayed?: boolean;
}

const PHASE_STATUS_TEXT: Record<string, string> = {
  not_started: "has not started",
  news_released: "has its news out but trading has not started",
  trading_paused: "is paused",
  black_swan_triggered: "is stopped for the black swan",
  trading_closed: "is closed",
  prices_computed: "is closed",
  completed: "is over",
};

export const ticketLabel = (desk: DeskCode, phase: number, ticket: number) => `${desk}${phase}-${String(ticket).padStart(3, "0")}`;

function parseNum(v: string): Dec | null {
  const t = String(v ?? "").trim().replace(/,/g, "");
  if (!/^\d+(\.\d+)?$/.test(t)) return null;
  return D(t);
}

/** Checks a slip against the live state. Used for the broker's review screen and inside submitTrade. */
async function check(db: Tx | typeof sql, actor: Actor, input: SlipInput) {
  if (actor.kind !== "broker" && actor.kind !== "organiser") throw new UserError("Only brokers and organisers can enter trades", "FORBIDDEN", 403);
  const settings = await loadSettings(db);
  const assets = await loadAssets(db);
  const asset = assets.find((a) => a.id === Number(input.assetId));
  // a broker enters slips for the assets of their own desk; an organiser can enter at any desk
  const desk: DeskCode = actor.kind === "broker" ? actor.desk : (asset?.desk ?? "A");
  const phase = settings.currentPhase;
  const [ph] = await db`select status from phases where no = ${phase}`;
  let gate: { code: string; message: string } | null = null;
  if (settings.competitionStatus !== "live") gate = { code: "CLOSED", message: settings.competitionStatus === "finished" ? "The competition is over" : "The competition has not started" };
  else if (settings.tradingLocked) gate = { code: "LOCKED", message: "All transactions are locked by the organiser" };
  else if (ph.status !== "trading_active") gate = { code: "CLOSED", message: `Trading phase is closed: Phase ${phase} ${PHASE_STATUS_TEXT[ph.status] ?? ph.status}` };

  const teams = await db`select id, name, active from teams`;
  const names = new Map(teams.map((t) => [t.id as number, t.name as string]));
  const active = new Set(teams.filter((t) => t.active).map((t) => t.id as number));
  const positions = await loadPositions(db);
  const market = await loadMarket(db, phase);
  const swan = await loadSwan(db, phase);
  const limits = await loadPositionLimits(db, assets, settings.rules);
  const lots = parseNum(input.lots);
  const price = parseNum(input.price);
  let v: Validation;
  if (asset && !market.assets.has(asset.id))
    v = { ok: false, code: "INCOMPLETE", message: gate?.message ?? "No prices yet for this phase", value: null, base: null, low: null, high: null };
  else if (lots === null) v = { ok: false, code: "QUANTITY", message: "Quantity must be a whole number above 0", value: null, base: null, low: null, high: null };
  else if (price === null) v = { ok: false, code: "PRICE_ZERO", message: "Price must be a number above 0", value: null, base: null, low: null, high: null };
  else
    v = validateSlip(
      {
        desk,
        buyerId: names.has(Number(input.buyerId)) ? Number(input.buyerId) : null,
        sellerId: names.has(Number(input.sellerId)) ? Number(input.sellerId) : null,
        assetId: asset ? asset.id : null,
        lots,
        price,
      },
      {
        assets: new Map(assets.map((a) => [a.id, a])),
        settings: settings.rules,
        market,
        positionLimit: limits,
        activeTeams: active,
        teamName: (id) => names.get(id) ?? `Team ${id}`,
        positions,
        buyerCashForCheck: (id) => positions.get(id)?.cash ?? ZERO,
        hitAfterSwan: (id) => swan?.status === "fired" && !(swan.impacts[id] ?? ZERO).isZero(),
      },
    );
  return { settings, assets, asset, desk, phase, gate, v, lots, price, positions, market, swan, names };
}

export async function previewTrade(actor: Actor, input: SlipInput): Promise<TradeResult> {
  const c = await check(sql, actor, input);
  if (c.gate) return { ok: false, code: c.gate.code, message: c.gate.message, low: c.v.low?.toFixed(2) ?? null, high: c.v.high?.toFixed(2) ?? null };
  return {
    ok: c.v.ok,
    code: c.v.ok ? "OK" : c.v.code!,
    message: c.v.ok ? "All checks pass. Confirm to register the trade." : c.v.message,
    value: c.v.value?.toFixed(2),
    low: c.v.low?.toFixed(2) ?? null,
    high: c.v.high?.toFixed(2) ?? null,
  };
}

export async function submitTrade(actor: Actor, input: SlipInput): Promise<TradeResult> {
  if (!input.idempotencyKey || input.idempotencyKey.length < 8) throw new UserError("Missing submission key");
  let version = 0;
  const result = await sql.begin(async (tx) => {
    await lockMarket(tx);
    // the same submission sent twice (double click or network retry) returns the first result
    const [prev] = await tx`select * from trades where idempotency_key = ${input.idempotencyKey}`;
    if (prev) {
      return {
        ok: true,
        code: "OK",
        replayed: true,
        message: "This slip was already registered",
        ticket: ticketLabel(prev.desk, prev.phase, prev.ticket),
        tradeId: Number(prev.id),
        value: prev.value,
      } satisfies TradeResult;
    }
    const c = await check(tx, actor, input);
    const actorId = actor.kind === "team" ? null : actor.userId;
    const reject = async (code: string, message: string) => {
      await tx`
        insert into rejected_slips (phase, desk, buyer_id, seller_id, asset_id, lots, price, code, message, entered_by, entered_by_name)
        values (${c.phase}, ${c.desk}, ${Number(input.buyerId) || null}, ${Number(input.sellerId) || null}, ${Number(input.assetId) || null},
                ${String(input.lots)}, ${String(input.price)}, ${code}, ${message}, ${actorId}, ${actor.name})`;
      await audit(tx, actor, "trade.rejected", "slip", null, null, { ...input, desk: c.desk, phase: c.phase }, `${code}: ${message}`);
      version = await bumpVersion(tx);
      return { ok: false, code, message, low: c.v.low?.toFixed(2) ?? null, high: c.v.high?.toFixed(2) ?? null, value: c.v.value?.toFixed(2) } satisfies TradeResult;
    };
    if (c.gate) return reject(c.gate.code, c.gate.message);
    if (!c.v.ok) return reject(c.v.code!, c.v.message);

    // a slip with the same teams, asset, lots and price in the last 2 minutes is usually typed twice by mistake
    if (!input.confirmDuplicate) {
      const [dup] = await tx`
        select desk, phase, ticket from trades
        where phase = ${c.phase} and status = 'executed' and buyer_id = ${input.buyerId} and seller_id = ${input.sellerId}
          and asset_id = ${input.assetId} and lots = ${c.lots!.toNumber()} and price = ${c.price!.toFixed(2)}
          and created_at > now() - interval '2 minutes'`;
      if (dup) {
        return {
          ok: false,
          code: "DUPLICATE_SUSPECT",
          message: `The same trade was registered as ticket ${ticketLabel(dup.desk, dup.phase, dup.ticket)} in the last 2 minutes. If this is a second, separate slip, confirm to register it.`,
        } satisfies TradeResult;
      }
    }

    const lots = c.lots!.toNumber();
    const value = c.v.value!;
    const [{ next }] = await tx`select coalesce(max(ticket), 0) + 1 as next from trades where phase = ${c.phase} and desk = ${c.desk}`;
    const afterSwan = c.swan?.status === "fired" && !(c.swan.impacts[c.asset!.id] ?? ZERO).isZero();
    executeTrade(c.positions, input.buyerId, input.sellerId, c.asset!.id, lots, value);
    const sets = recordValidTrade(c.market, c.asset!.id, lots, c.price!, value, afterSwan, c.settings.rules);
    const buyer = c.positions.get(input.buyerId)!;
    const seller = c.positions.get(input.sellerId)!;
    const [t] = await tx`
      insert into trades (phase, desk, ticket, buyer_id, seller_id, asset_id, lots, price, value, after_black_swan, sets_price,
                          buyer_cash_after, seller_cash_after, idempotency_key, entered_by, entered_by_name)
      values (${c.phase}, ${c.desk}, ${next}, ${input.buyerId}, ${input.sellerId}, ${c.asset!.id}, ${lots}, ${c.price!.toFixed(2)},
              ${value.toFixed(2)}, ${afterSwan}, ${sets}, ${buyer.cash.toFixed(2)}, ${seller.cash.toFixed(2)},
              ${input.idempotencyKey}, ${actorId}, ${actor.name})
      returning id`;
    await tx`update teams set cash = ${buyer.cash.toFixed(2)} where id = ${input.buyerId}`;
    await tx`update teams set cash = ${seller.cash.toFixed(2)} where id = ${input.sellerId}`;
    for (const [team, l] of [
      [input.buyerId, buyer.lots[c.asset!.id]],
      [input.sellerId, seller.lots[c.asset!.id]],
    ]) {
      await tx`
        insert into holdings (team_id, asset_id, lots) values (${team}, ${c.asset!.id}, ${l})
        on conflict (team_id, asset_id) do update set lots = excluded.lots`;
    }
    const st = c.market.assets.get(c.asset!.id)!;
    await tx`
      update phase_assets set running = ${st.running.toFixed(2)}, valid_trades = ${st.validTrades}, lots_traded = ${st.lotsTraded},
        price_setting_trades = ${st.priceSettingTrades}, price_setting_after_swan = ${st.priceSettingAfterSwan}
      where phase = ${c.phase} and asset_id = ${c.asset!.id}`;
    const ticket = ticketLabel(c.desk, c.phase, next);
    await audit(tx, actor, "trade.executed", "trade", t.id, null, {
      ticket,
      buyer: c.names.get(input.buyerId),
      seller: c.names.get(input.sellerId),
      asset: c.asset!.name,
      lots,
      price: c.price!.toFixed(2),
      value: value.toFixed(2),
    });
    version = await bumpVersion(tx);
    return {
      ok: true,
      code: "OK",
      message: `Trade registered: ${c.names.get(input.buyerId)} bought ${lots} lots of ${c.asset!.name} from ${c.names.get(input.sellerId)} at ${formatINR(c.price!)}. Write ticket ${ticket} on both slips.`,
      ticket,
      tradeId: Number(t.id),
      value: value.toFixed(2),
    } satisfies TradeResult;
  });
  if (version) await pushChange(version, "trade");
  return result;
}

/** Organiser correction of the last traded price of an asset in the phase in play. */
export async function correctPrice(actor: Actor, assetId: number, newPrice: string, reason: string) {
  if (actor.kind !== "organiser") throw new UserError("Only organisers can correct prices", "FORBIDDEN", 403);
  const p = parseNum(newPrice);
  if (!p || !p.gt(0) || !p.mul(100).isInteger()) throw new UserError("Price must be above 0 with at most 2 decimals");
  if (!reason?.trim()) throw new UserError("Give a reason for the correction");
  let version = 0;
  const res = await sql.begin(async (tx) => {
    await lockMarket(tx);
    const settings = await loadSettings(tx);
    if (settings.competitionStatus !== "live") throw new UserError("The competition is not running");
    const phase = settings.currentPhase;
    const [ph] = await tx`select status from phases where no = ${phase}`;
    if (["not_started", "completed", "prices_computed"].includes(ph.status))
      throw new UserError("The last traded price can be corrected while a phase is open or closed but before its prices are computed");
    const [pa] = await tx`select running from phase_assets where phase = ${phase} and asset_id = ${assetId}`;
    if (!pa) throw new UserError("Asset not found");
    await tx`insert into price_corrections (phase, asset_id, old_price, new_price, reason, by_name) values (${phase}, ${assetId}, ${pa.running}, ${p.toFixed(2)}, ${reason.trim()}, ${actor.name})`;
    await tx`update phase_assets set running = ${p.toFixed(2)} where phase = ${phase} and asset_id = ${assetId}`;
    await audit(tx, actor, "price.corrected", "asset", assetId, { lastTraded: pa.running }, { lastTraded: p.toFixed(2) }, reason.trim());
    version = await bumpVersion(tx);
    return { ok: true, message: `Last traded price set to ${formatINR(p)}` };
  });
  await pushChange(version, "price");
  return res;
}

export { DESK_NAMES };
