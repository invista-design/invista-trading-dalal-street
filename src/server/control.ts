import "server-only";
import { D, r2, ZERO } from "@/lib/engine/decimal";
import { closePhase, referencePrice } from "@/lib/engine/engine";
import type { DeskCode } from "@/lib/engine/types";
import { formatINR } from "@/lib/format";
import type { Actor } from "./auth";
import { TEAM_CODE_RE, hashPassword, normaliseCode, normaliseName, randomTeamCode } from "./auth";
import { sql, Tx } from "./db";
import {
  UserError,
  audit,
  bumpVersion,
  loadAssets,
  loadMarket,
  loadNewsEffects,
  loadPositions,
  loadSettings,
  loadSwan,
  lockMarket,
  replayPhase,
  requireOrganiser,
  writeReplay,
} from "./market";
import { pushChange } from "./realtime";
import { applyNewsPreset, restoreBlackSwans, restoreDefaultRules, seedPagesAndProfiles, upgradeContent } from "./seed";

type Org = Extract<Actor, { kind: "organiser" }>;

/** Runs an organiser action under the market lock, logs nothing by itself, and pushes the change after commit. */
async function act<T>(actor: Actor | null, scope: string, fn: (tx: Tx, actor: Org) => Promise<T>): Promise<T> {
  requireOrganiser(actor);
  let version = 0;
  const res = await sql.begin(async (tx) => {
    await lockMarket(tx);
    const r = await fn(tx, actor);
    version = await bumpVersion(tx);
    return r;
  });
  await pushChange(version, scope);
  return res as T;
}

async function phaseRow(tx: Tx, no: number) {
  const [p] = await tx`select * from phases where no = ${no}`;
  return p;
}

function need(status: string, allowed: string[], what: string) {
  if (!allowed.includes(status)) throw new UserError(`${what} is not possible now (phase status: ${status.replace(/_/g, " ")})`);
}

async function snapshotPositions(tx: Tx, phase: number, stage: "start" | "end") {
  const pos = await loadPositions(tx);
  await tx`delete from phase_positions where phase = ${phase} and stage = ${stage}`;
  for (const [teamId, p] of pos) {
    await tx`insert into phase_positions (phase, stage, team_id, cash, lots) values (${phase}, ${stage}, ${teamId}, ${p.cash.toFixed(2)}, ${tx.json(p.lots)})`;
  }
}

/* ================================================================== */
/* Competition                                                        */
/* ================================================================== */

export function startCompetition(actor: Actor | null) {
  return act(actor, "competition", async (tx, a) => {
    const s = await loadSettings(tx);
    if (s.competitionStatus !== "setup") throw new UserError("The competition has already started");
    const teams = await tx`select * from teams where active order by portfolio_no`;
    if (teams.length === 0) throw new UserError("Add the teams first");
    const missing = teams.filter((t) => t.portfolio_no === null);
    if (missing.length) throw new UserError(`Assign a portfolio to: ${missing.map((t) => t.name).join(", ")}`);
    const assets = await loadAssets(tx);
    // every team, active or not, starts from its portfolio card; a team without a portfolio starts empty
    const all = await tx`select * from teams`;
    for (const t of all) {
      const [pf] = t.portfolio_no ? await tx`select cash from portfolios where portfolio_no = ${t.portfolio_no}` : [{ cash: "0" }];
      await tx`update teams set cash = ${pf.cash} where id = ${t.id}`;
      await tx`delete from holdings where team_id = ${t.id}`;
      for (const asset of assets) {
        const [pl] = t.portfolio_no ? await tx`select lots from portfolio_lots where portfolio_no = ${t.portfolio_no} and asset_id = ${asset.id}` : [];
        await tx`insert into holdings (team_id, asset_id, lots) values (${t.id}, ${asset.id}, ${pl?.lots ?? 0})`;
      }
    }
    await snapshotPositions(tx, 1, "start");
    await tx`update assets set start_total_lots = (select coalesce(sum(h.lots), 0) from holdings h where h.asset_id = assets.id)`;
    await tx`delete from phase_assets where phase = 1`;
    for (const asset of assets) {
      const o = asset.phase1Opening.toFixed(2);
      await tx`insert into phase_assets (phase, asset_id, opening, reference, running) values (1, ${asset.id}, ${o}, ${o}, ${o})`;
    }
    await tx`update app_settings set competition_status = 'live', current_phase = 1 where id = 1`;
    await tx`update phases set status = 'not_started' where no = 1`;
    await audit(tx, a, "competition.started", "competition", null, null, { teams: teams.length });
    return { ok: true, message: "Competition started. Phase 1 is ready: release its news, then start trading." };
  });
}

/** Clears every trade and price and returns all teams to their portfolio cards. The full record is kept in the audit log. */
export interface ResetOptions {
  newPasswords?: boolean; // every team gets a new random password, so test-run logins stop working
  restoreOriginal?: boolean; // News Pack, black swan cards and the agreed rules are put back
}

export function resetCompetition(actor: Actor | null, confirmText: string, opts: ResetOptions = {}) {
  return act(actor, "competition", async (tx, a) => {
    if (confirmText !== "RESET") throw new UserError('Type RESET to confirm');
    const archive = {
      trades: await tx`select * from trades order by seq`,
      rejected: await tx`select * from rejected_slips order by id`,
      corrections: await tx`select * from price_corrections order by seq`,
      phaseAssets: await tx`select * from phase_assets`,
      positions: await tx`select * from phase_positions`,
      swans: await tx`select * from black_swans`,
    };
    await tx`delete from trades`;
    await tx`delete from rejected_slips`;
    await tx`delete from price_corrections`;
    await tx`delete from phase_positions`;
    await tx`delete from phase_assets`;
    await tx`delete from holdings`;
    await tx`update teams set cash = 0`;
    await tx`update phases set status = 'not_started', news_released_at = null, trading_started_at = null, ends_at = null,
               remaining_seconds = null, closed_at = null, computed_at = null, completed_at = null`;
    await tx`update black_swans set status = 'not_fired', armed_at = null, fired_at = null, fired_by = null, cutoff_a = null, cutoff_b = null, cutoff_c = null, fire_seq = null`;
    await tx`update news_items set status = 'draft', published_at = null where status in ('published', 'scheduled')`;
    await tx`update news_documents set published = false`;
    await tx`update app_settings set competition_status = 'setup', current_phase = 1, trading_locked = false, tie_order = '[]'::jsonb where id = 1`;
    await tx`update assets set start_total_lots = null`;
    // a clean start for every team: signed out, no login locks, no failed attempts on record
    await tx`delete from sessions where team_id is not null`;
    await tx`update teams set failed_logins = 0, locked_until = null`;
    await tx`delete from login_attempts`;
    if (opts.newPasswords) {
      const old = new Set((await tx`select login_code from teams`).map((r) => r.login_code as string));
      await tx`update teams set login_code = '#' || id`; // frees every old code before new ones are given
      const taken = new Set<string>(old); // a new code never repeats a test-run code
      for (const t of await tx`select id from teams order by id`) {
        const code = randomTeamCode(taken);
        taken.add(code);
        await tx`update teams set login_code = ${code} where id = ${t.id}`;
      }
    }
    if (opts.restoreOriginal) {
      await applyNewsPreset(tx, "news_pack");
      await tx`delete from news_documents`;
      await restoreBlackSwans(tx);
      await restoreDefaultRules(tx);
    }
    await upgradeContent(tx); // a database still on older content gets the current names and news once it is back in set-up
    await audit(tx, a, "competition.reset", "competition", null, archive, { newPasswords: !!opts.newPasswords, restoreOriginal: !!opts.restoreOriginal }, "Everything before the reset is stored in this entry");
    const kept = opts.restoreOriginal ? "Teams, portfolios and staff accounts are kept; news, black swans and rules are back to the original set-up." : "Teams, portfolios, news, black swans and rules are kept.";
    return { ok: true, message: `Competition reset. ${kept}${opts.newPasswords ? " Every team has a new password: see Teams and portfolios." : ""}` };
  });
}

export function setTradingLocked(actor: Actor | null, locked: boolean) {
  return act(actor, "competition", async (tx, a) => {
    await tx`update app_settings set trading_locked = ${locked} where id = 1`;
    await audit(tx, a, locked ? "transactions.locked" : "transactions.unlocked", "competition", null, null, { locked });
    return { ok: true, message: locked ? "All transactions are locked" : "Transactions are unlocked" };
  });
}

/* ================================================================== */
/* Phases                                                             */
/* ================================================================== */

async function currentPhase(tx: Tx) {
  const s = await loadSettings(tx);
  if (s.competitionStatus === "setup") throw new UserError("Start the competition first");
  if (s.competitionStatus === "finished") throw new UserError("The competition is finished");
  return { s, phase: s.currentPhase, row: await phaseRow(tx, s.currentPhase) };
}

export function releaseNews(actor: Actor | null) {
  return act(actor, "news", async (tx, a) => {
    const { phase, row } = await currentPhase(tx);
    need(row.status, ["not_started", "news_released"], "Releasing the news");
    const n = await tx`update news_items set status = 'published', published_at = now() where phase = ${phase} and status in ('draft', 'scheduled') returning id`;
    await tx`update news_documents set published = true where phase = ${phase}`;
    await tx`update phases set status = 'news_released', news_released_at = coalesce(news_released_at, now()) where no = ${phase}`;
    await audit(tx, a, "news.released", "phase", phase, { status: row.status }, { status: "news_released", items: n.length });
    return { ok: true, message: `Phase ${phase} news released to all teams (${n.length} items)` };
  });
}

export function startTrading(actor: Actor | null) {
  return act(actor, "phase", async (tx, a) => {
    const { s, phase, row } = await currentPhase(tx);
    need(row.status, ["news_released", "not_started"], "Starting trading");
    await tx`update phases set status = 'trading_active', trading_started_at = now(),
               ends_at = now() + make_interval(mins => ${s.phaseMinutes}), remaining_seconds = null where no = ${phase}`;
    await audit(tx, a, "phase.trading_started", "phase", phase, { status: row.status }, { status: "trading_active" });
    return { ok: true, message: `Phase ${phase} trading is open` };
  });
}

export function pauseTrading(actor: Actor | null) {
  return act(actor, "phase", async (tx, a) => {
    const { phase, row } = await currentPhase(tx);
    need(row.status, ["trading_active"], "Pausing");
    await tx`update phases set status = 'trading_paused',
               remaining_seconds = greatest(0, extract(epoch from (ends_at - now()))::int) where no = ${phase}`;
    await audit(tx, a, "phase.paused", "phase", phase, { status: row.status }, { status: "trading_paused" });
    return { ok: true, message: `Phase ${phase} paused. Brokers cannot register trades until you resume.` };
  });
}

export function resumeTrading(actor: Actor | null) {
  return act(actor, "phase", async (tx, a) => {
    const { phase, row } = await currentPhase(tx);
    need(row.status, ["trading_paused", "black_swan_triggered"], "Resuming");
    const swan = await loadSwan(tx, phase);
    if (swan?.status === "armed") throw new UserError("The black swan is armed. Fire it or stand it down first.");
    await tx`update phases set status = 'trading_active', ends_at = now() + make_interval(secs => coalesce(remaining_seconds, 0)),
               remaining_seconds = null where no = ${phase}`;
    await audit(tx, a, "phase.resumed", "phase", phase, { status: row.status }, { status: "trading_active" });
    return { ok: true, message: `Phase ${phase} trading resumed` };
  });
}

export function extendPhase(actor: Actor | null, minutes: number) {
  return act(actor, "phase", async (tx, a) => {
    const { phase, row } = await currentPhase(tx);
    if (!Number.isInteger(minutes) || minutes < -30 || minutes > 60 || minutes === 0) throw new UserError("Give whole minutes between -30 and 60");
    if (row.status === "trading_active") await tx`update phases set ends_at = ends_at + make_interval(mins => ${minutes}) where no = ${phase}`;
    else if (["trading_paused", "black_swan_triggered"].includes(row.status))
      await tx`update phases set remaining_seconds = greatest(0, coalesce(remaining_seconds, 0) + ${minutes * 60}) where no = ${phase}`;
    else throw new UserError("The clock runs only while trading is open or paused");
    await audit(tx, a, "phase.clock_changed", "phase", phase, null, { minutes });
    return { ok: true, message: `Clock ${minutes > 0 ? "extended" : "shortened"} by ${Math.abs(minutes)} minutes` };
  });
}

export function closeTrading(actor: Actor | null) {
  return act(actor, "phase", async (tx, a) => {
    const { phase, row } = await currentPhase(tx);
    need(row.status, ["trading_active", "trading_paused", "black_swan_triggered"], "Closing trading");
    const swan = await loadSwan(tx, phase);
    if (swan?.status === "armed") throw new UserError("The black swan is armed. Fire it or stand it down first.");
    await tx`update phases set status = 'trading_closed', closed_at = now(), ends_at = null, remaining_seconds = null where no = ${phase}`;
    await snapshotPositions(tx, phase, "end");
    await audit(tx, a, "phase.closed", "phase", phase, { status: row.status }, { status: "trading_closed" });
    return { ok: true, message: `Phase ${phase} trading closed. Compute the next opening prices next.` };
  });
}

export function reopenTrading(actor: Actor | null) {
  return act(actor, "phase", async (tx, a) => {
    const { s, phase, row } = await currentPhase(tx);
    need(row.status, ["trading_closed", "prices_computed"], "Reopening trading");
    await tx`update phases set status = 'trading_active', closed_at = null, computed_at = null,
               ends_at = now() + make_interval(mins => ${Math.max(5, Math.round(s.phaseMinutes / 4))}) where no = ${phase}`;
    await tx`update phase_assets set suggested_next = null, confirmed_next = null where phase = ${phase}`;
    await tx`delete from phase_positions where phase = ${phase} and stage = 'end'`;
    await audit(tx, a, "phase.reopened", "phase", phase, { status: row.status }, { status: "trading_active" });
    return { ok: true, message: `Phase ${phase} reopened for trading` };
  });
}

/** Phase Prices sheet: checks the ledger by replaying it, then works out the suggested next opening of every asset. */
export function computePrices(actor: Actor | null) {
  return act(actor, "phase", async (tx, a) => {
    const { s, phase, row } = await currentPhase(tx);
    need(row.status, ["trading_closed", "prices_computed"], "Computing prices");
    const { out } = await replayPhase(tx, phase);
    const bad = out.slips.filter((x) => x.key.startsWith("t") && x.status === "REJECTED");
    if (bad.length) throw new UserError(`Ledger check failed: ${bad.length} registered trade(s) no longer pass the rules. Contact the developer before continuing.`, "INTEGRITY", 500);
    // the replay must give the live numbers exactly
    const live = await loadPositions(tx);
    for (const [teamId, p] of out.end) {
      const l = live.get(teamId)!;
      if (!l.cash.eq(p.cash) || Object.entries(p.lots).some(([k, v]) => (l.lots[Number(k)] ?? 0) !== v))
        throw new UserError(`Ledger check failed for team ${teamId}. Contact the developer before continuing.`, "INTEGRITY", 500);
    }
    await writeReplay(tx, phase, out);
    for (const r of out.assets) await tx`update phase_assets set suggested_next = ${r.suggestedNext.toFixed(2)} where phase = ${phase} and asset_id = ${r.assetId}`;
    await tx`update phases set status = 'prices_computed', computed_at = now() where no = ${phase}`;
    await audit(tx, a, "phase.prices_computed", "phase", phase, null, {
      weights: { news: s.rules.newsWeight.toString(), trading: s.rules.tradingWeight.toString() },
      suggested: Object.fromEntries(out.assets.map((r) => [r.assetId, r.suggestedNext.toFixed(2)])),
    });
    return { ok: true, message: `Phase ${phase} prices computed. Review them, override any if needed, then publish.` };
  });
}

export function setConfirmedPrice(actor: Actor | null, assetId: number, price: string | null) {
  return act(actor, "phase", async (tx, a) => {
    const { phase, row } = await currentPhase(tx);
    need(row.status, ["prices_computed"], "Overriding a next opening price");
    let v: string | null = null;
    if (price !== null && price !== "") {
      const p = D(String(price).replace(/,/g, ""));
      if (!p.gt(0) || !p.mul(100).isInteger()) throw new UserError("Price must be above 0 with at most 2 decimals");
      v = p.toFixed(2);
    }
    const [old] = await tx`select confirmed_next, suggested_next from phase_assets where phase = ${phase} and asset_id = ${assetId}`;
    await tx`update phase_assets set confirmed_next = ${v} where phase = ${phase} and asset_id = ${assetId}`;
    await audit(tx, a, "price.next_opening_override", "asset", assetId, { confirmed: old?.confirmed_next, suggested: old?.suggested_next }, { confirmed: v });
    return { ok: true, message: v ? `Next opening set to ${formatINR(D(v))}` : "Override removed: the suggested price will be used" };
  });
}

/** Publishes the next opening prices (or the final prices after Phase 3) and moves the competition on. */
export function publishPrices(actor: Actor | null) {
  return act(actor, "phase", async (tx, a) => {
    const { phase, row } = await currentPhase(tx);
    need(row.status, ["prices_computed"], "Publishing prices");
    const rows = await tx`select asset_id, coalesce(confirmed_next, suggested_next) as used from phase_assets where phase = ${phase} order by asset_id`;
    if (rows.some((r) => r.used === null)) throw new UserError("Compute the prices first");
    await tx`update phases set status = 'completed', completed_at = now() where no = ${phase}`;
    if (phase < 3) {
      const next = phase + 1;
      await tx`delete from phase_assets where phase = ${next}`;
      for (const r of rows) await tx`insert into phase_assets (phase, asset_id, opening, reference, running) values (${next}, ${r.asset_id}, ${r.used}, ${r.used}, ${r.used})`;
      await snapshotPositions(tx, next, "start");
      await tx`update app_settings set current_phase = ${next} where id = 1`;
      await tx`update phases set status = 'not_started' where no = ${next}`;
    } else {
      await tx`update app_settings set competition_status = 'finished' where id = 1`;
    }
    await audit(tx, a, phase < 3 ? "phase.completed" : "competition.finished", "phase", phase, null, {
      published: Object.fromEntries(rows.map((r) => [r.asset_id, r.used])),
    });
    return {
      ok: true,
      message: phase < 3 ? `Phase ${phase + 1} opening prices published. Release the Phase ${phase + 1} news when ready.` : "Final prices published. The final ranking is live.",
    };
  });
}

/* ================================================================== */
/* Black swan                                                         */
/* ================================================================== */

async function lastTickets(tx: Tx, phase: number): Promise<Record<DeskCode, number>> {
  const rows = await tx`select desk, max(ticket) as m from trades where phase = ${phase} group by desk`;
  const out: Record<DeskCode, number> = { A: 0, B: 0, C: 0 };
  for (const r of rows) out[r.desk as DeskCode] = Number(r.m);
  return out;
}

/** Step 1: stops new entries at all 3 desks and shows the last ticket of each desk. */
export function armBlackSwan(actor: Actor | null) {
  return act(actor, "swan", async (tx, a) => {
    const { phase, row } = await currentPhase(tx);
    const swan = await loadSwan(tx, phase);
    if (!swan || Object.values(swan.impacts).every((x) => x.isZero())) throw new UserError(`Phase ${phase} has no black swan set up`);
    if (swan.status !== "not_fired") throw new UserError(`The Phase ${phase} black swan is already ${swan.status === "armed" ? "armed" : "fired"}`);
    need(row.status, ["trading_active", "trading_paused"], "Arming the black swan");
    if (row.status === "trading_active")
      await tx`update phases set status = 'trading_paused', remaining_seconds = greatest(0, extract(epoch from (ends_at - now()))::int) where no = ${phase}`;
    await tx`update black_swans set status = 'armed', armed_at = now() where phase = ${phase}`;
    const tickets = await lastTickets(tx, phase);
    await audit(tx, a, "black_swan.armed", "phase", phase, null, { lastTickets: tickets });
    return { ok: true, message: "Desks stopped. Read the card aloud, then fire.", lastTickets: tickets };
  });
}

export function standDownBlackSwan(actor: Actor | null) {
  return act(actor, "swan", async (tx, a) => {
    const { phase } = await currentPhase(tx);
    const swan = await loadSwan(tx, phase);
    if (swan?.status !== "armed") throw new UserError("The black swan is not armed");
    await tx`update black_swans set status = 'not_fired', armed_at = null where phase = ${phase}`;
    await audit(tx, a, "black_swan.stood_down", "phase", phase, null, null);
    return { ok: true, message: "Black swan stood down. Trading stays paused until you resume." };
  });
}

/** Step 2: records the last ticket of each desk and moves every hit asset at once. */
export function fireBlackSwan(actor: Actor | null) {
  return act(actor, "swan", async (tx, a) => {
    const { phase } = await currentPhase(tx);
    const swan = await loadSwan(tx, phase);
    if (swan?.status !== "armed") throw new UserError("Arm the black swan first: it stops the desks and records the last tickets");
    const cut = await lastTickets(tx, phase);
    const [{ seq }] = await tx`select nextval('ledger_seq') as seq`;
    const rows = await tx`select * from phase_assets where phase = ${phase}`;
    const changes: Record<string, { before: string; after: string }> = {};
    for (const r of rows) {
      const imp = swan.impacts[r.asset_id] ?? ZERO;
      if (imp.isZero()) continue;
      const ref = referencePrice(D(r.opening), imp);
      changes[r.asset_id] = { before: r.running, after: ref.toFixed(2) };
      await tx`update phase_assets set impact = ${imp.toFixed(6)}, reference = ${ref.toFixed(2)}, running = ${ref.toFixed(2)} where phase = ${phase} and asset_id = ${r.asset_id}`;
    }
    await tx`update black_swans set status = 'fired', fired_at = now(), fired_by = ${a.name}, cutoff_a = ${cut.A}, cutoff_b = ${cut.B},
               cutoff_c = ${cut.C}, fire_seq = ${seq} where phase = ${phase}`;
    await tx`update phases set status = 'black_swan_triggered' where no = ${phase}`;
    await audit(tx, a, "black_swan.fired", "phase", phase, null, { cutoff: cut, prices: changes });
    return { ok: true, message: `Black swan fired after tickets A ${cut.A}, B ${cut.B} and C ${cut.C}. Resume trading when the room is ready.` };
  });
}

/** Undoes a black swan fired by mistake. Refused if any trade typed after it would fail without it. */
export function resetBlackSwan(actor: Actor | null, reason: string) {
  return act(actor, "swan", async (tx, a) => {
    const { phase, row } = await currentPhase(tx);
    if (!reason?.trim()) throw new UserError("Give a reason");
    const swan = await loadSwan(tx, phase);
    if (swan?.status !== "fired") throw new UserError("The black swan has not fired");
    if (["prices_computed", "completed"].includes(row.status)) throw new UserError("Prices are already computed for this phase");
    const { out, tradeIds } = await replayPhase(tx, phase, { ignoreSwan: true });
    const broken = out.slips.filter((x) => x.key.startsWith("t") && tradeIds.get(x.key)!.status === "executed" && x.status !== "OK");
    if (broken.length) throw new UserError(`${broken.length} trade(s) registered after the black swan would fail without it. Reverse them first.`, "CONFLICT", 409);
    await tx`update black_swans set status = 'not_fired', armed_at = null, fired_at = null, fired_by = null, cutoff_a = null, cutoff_b = null, cutoff_c = null, fire_seq = null where phase = ${phase}`;
    await tx`update phase_assets set impact = 0, reference = opening where phase = ${phase}`;
    await tx`update trades set after_black_swan = false where phase = ${phase}`;
    await writeReplay(tx, phase, out);
    if (row.status === "black_swan_triggered") await tx`update phases set status = 'trading_paused' where no = ${phase}`;
    await audit(tx, a, "black_swan.reset", "phase", phase, { status: "fired" }, { status: "not_fired" }, reason.trim());
    return { ok: true, message: "Black swan undone. It can be fired again." };
  });
}

/* ================================================================== */
/* Settings, assets, news, black swan set-up                          */
/* ================================================================== */

const RATE = (v: unknown, lo: number, hi: number, what: string) => {
  const d = D(String(v));
  if (d.lt(lo) || d.gt(hi)) throw new UserError(`${what} must be between ${lo * 100}% and ${hi * 100}%`);
  return d.toFixed(6);
};

export function updateSettings(actor: Actor | null, body: Record<string, unknown>) {
  return act(actor, "settings", async (tx, a) => {
    const [before] = await tx`select * from app_settings where id = 1`;
    const s = await loadSettings(tx);
    const [ph] = await tx`select status from phases where no = ${s.currentPhase}`;
    const ruleKeys = ["circuitPct", "circuitBase", "minPriceSettingValue", "positionLimitPct"];
    if (s.competitionStatus === "live" && ph.status === "trading_active" && ruleKeys.some((k) => k in body))
      throw new UserError("Pause trading before changing a trading rule, so every slip in a phase is checked the same way");
    const set: Record<string, unknown> = {};
    if ("eventName" in body) set.event_name = String(body.eventName).trim() || before.event_name;
    if ("circuitPct" in body) set.circuit_pct = RATE(body.circuitPct, 0.01, 0.5, "The circuit band");
    if ("circuitBase" in body) {
      const b = Number(body.circuitBase);
      if (b !== 1 && b !== 2) throw new UserError("Circuit base must be 1 or 2");
      set.circuit_base = b;
    }
    if ("newsWeight" in body) set.news_weight = RATE(body.newsWeight, 0, 1, "The news weight");
    if ("tradingWeight" in body) set.trading_weight = RATE(body.tradingWeight, 0, 1, "The trading weight");
    if ("minPriceSettingValue" in body) {
      const m = D(String(body.minPriceSettingValue));
      if (m.lt(0)) throw new UserError("The minimum must be 0 or more");
      set.min_price_setting_value = r2(m).toFixed(2);
    }
    if ("positionLimitPct" in body) set.position_limit_pct = RATE(body.positionLimitPct, 0.05, 1, "The position limit");
    if ("phaseMinutes" in body) {
      const m = Number(body.phaseMinutes);
      if (!Number.isInteger(m) || m < 1 || m > 180) throw new UserError("Phase length must be 1 to 180 minutes");
      set.phase_minutes = m;
    }
    if ("equityDesksShared" in body) {
      // changing it mid-competition would change how earlier slips replay, so it is fixed once the competition starts
      if (s.competitionStatus !== "setup") throw new UserError("Which desks register which stocks can be changed only before the competition starts");
      set.equity_desks_shared = !!body.equityDesksShared;
    }
    if ("leaderboardVisible" in body) set.leaderboard_visible = !!body.leaderboardVisible;
    if ("tickerShowsTeams" in body) set.ticker_shows_teams = !!body.tickerShowsTeams;
    if (Object.keys(set).length === 0) throw new UserError("Nothing to change");
    await tx`update app_settings set ${tx(set)} where id = 1`;
    const [after] = await tx`select * from app_settings where id = 1`;
    const pick = (o: Record<string, unknown>) => Object.fromEntries(Object.keys(set).map((k) => [k, o[k]]));
    await audit(tx, a, "settings.updated", "settings", 1, pick(before), pick(after));
    return { ok: true, message: "Settings saved" };
  });
}

export function updateAsset(actor: Actor | null, assetId: number, body: Record<string, unknown>) {
  return act(actor, "assets", async (tx, a) => {
    const s = await loadSettings(tx);
    const [before] = await tx`select * from assets where id = ${assetId}`;
    if (!before) throw new UserError("Asset not found", "NOT_FOUND", 404);
    const set: Record<string, unknown> = {};
    for (const [k, col] of [["fullName", "full_name"], ["sector", "sector"], ["lotLabel", "lot_label"], ["quoteUnit", "quote_unit"], ["openingSource", "opening_source"]] as const)
      if (k in body) set[col] = String(body[k]).trim();
    if ("phase1Opening" in body) {
      if (s.competitionStatus !== "setup") throw new UserError("Opening prices are fixed once the competition starts. Use a price correction instead.");
      const p = D(String(body.phase1Opening).replace(/,/g, ""));
      if (!p.gt(0) || !p.mul(100).isInteger()) throw new UserError("Price must be above 0 with at most 2 decimals");
      set.phase1_opening = p.toFixed(2);
    }
    if ("positionLimitOverride" in body) {
      const v = body.positionLimitOverride;
      if (v === null || v === "") set.position_limit_override = null;
      else {
        const n = Number(v);
        if (!Number.isInteger(n) || n < 0) throw new UserError("The limit must be a whole number of lots");
        set.position_limit_override = n;
      }
    }
    if (Object.keys(set).length === 0) throw new UserError("Nothing to change");
    await tx`update assets set ${tx(set)} where id = ${assetId}`;
    const [after] = await tx`select * from assets where id = ${assetId}`;
    await audit(tx, a, "asset.updated", "asset", assetId, Object.fromEntries(Object.keys(set).map((k) => [k, before[k]])), Object.fromEntries(Object.keys(set).map((k) => [k, after[k]])));
    return { ok: true, message: `${before.name} saved` };
  });
}

export function saveNewsEffect(actor: Actor | null, phase: number, assetId: number, body: Record<string, unknown>) {
  return act(actor, "news", async (tx, a) => {
    const [p] = await tx`select status from phases where no = ${phase}`;
    if (!p) throw new UserError("Phase not found");
    if (["prices_computed", "completed"].includes(p.status) && "effect" in body)
      throw new UserError("Prices for this phase are already computed. Reopen trading to change a news effect.");
    const [before] = await tx`select * from news_effects where phase = ${phase} and asset_id = ${assetId}`;
    const set: Record<string, unknown> = {};
    if ("effect" in body) set.effect = RATE(body.effect, -0.5, 0.5, "The news effect");
    for (const [k, col] of [["headline", "headline"], ["realEvent", "real_event"], ["explanation", "explanation"], ["realMove", "real_move"], ["source", "source"]] as const)
      if (k in body) set[col] = String(body[k]).trim();
    if ("storyNo" in body) set.story_no = body.storyNo === null || body.storyNo === "" ? null : Number(body.storyNo);
    await tx`insert into news_effects (phase, asset_id) values (${phase}, ${assetId}) on conflict do nothing`;
    await tx`update news_effects set ${tx(set)} where phase = ${phase} and asset_id = ${assetId}`;
    await audit(tx, a, "news_effect.updated", "news_effect", `${phase}-${assetId}`, before ?? null, set);
    return { ok: true, message: "News effect saved" };
  });
}

export function saveNewsItem(actor: Actor | null, body: { id?: number; phase: number; number: number; headline: string; body: string; status?: string; publishAt?: string | null }) {
  return act(actor, "news", async (tx, a) => {
    if (!body.headline?.trim() || !body.body?.trim()) throw new UserError("Headline and text are needed");
    const status = body.status ?? "draft";
    if (!["draft", "scheduled", "published", "hidden"].includes(status)) throw new UserError("Unknown status");
    if (status === "scheduled" && !body.publishAt) throw new UserError("Pick a release time");
    const publishedAt = status === "published" ? sql`now()` : null;
    let id = body.id;
    if (id) {
      const [before] = await tx`select * from news_items where id = ${id}`;
      if (!before) throw new UserError("News item not found");
      await tx`update news_items set phase = ${body.phase}, number = ${body.number}, headline = ${body.headline.trim()}, body = ${body.body.trim()},
                 status = ${status}, publish_at = ${body.publishAt ?? null},
                 published_at = ${status === "published" ? (before.published_at ?? publishedAt) : before.status === "published" && status === "hidden" ? before.published_at : null},
                 updated_at = now() where id = ${id}`;
      await audit(tx, a, "news.updated", "news_item", id, before, body);
    } else {
      const [r] = await tx`insert into news_items (phase, number, headline, body, status, publish_at, published_at)
                           values (${body.phase}, ${body.number}, ${body.headline.trim()}, ${body.body.trim()}, ${status}, ${body.publishAt ?? null}, ${publishedAt}) returning id`;
      id = r.id;
      await audit(tx, a, "news.created", "news_item", id!, null, body);
    }
    return { ok: true, message: "News saved", id };
  });
}

export function deleteNewsItem(actor: Actor | null, id: number) {
  return act(actor, "news", async (tx, a) => {
    const [before] = await tx`select * from news_items where id = ${id}`;
    if (!before) throw new UserError("News item not found");
    if (before.status === "published") throw new UserError("Published news cannot be deleted. Hide it instead, so the record stays.");
    await tx`delete from news_items where id = ${id}`;
    await audit(tx, a, "news.deleted", "news_item", id, before, null);
    return { ok: true, message: "News item deleted" };
  });
}

export function saveNewsDocument(actor: Actor | null, phase: number, filename: string, mime: string, data: Buffer) {
  return act(actor, "news", async (tx, a) => {
    if (mime !== "application/pdf") throw new UserError("Upload a PDF file");
    if (data.length > 4 * 1024 * 1024) throw new UserError("The file is larger than 4 megabytes");
    const [r] = await tx`insert into news_documents (phase, filename, mime, data) values (${phase}, ${filename}, ${mime}, ${data}) returning id`;
    await audit(tx, a, "news.document_uploaded", "news_document", r.id, null, { phase, filename, bytes: data.length });
    return { ok: true, message: `${filename} uploaded. It goes out with the Phase ${phase} news, or publish it now.`, id: r.id };
  });
}

export function setNewsDocument(actor: Actor | null, id: number, published: boolean | null) {
  return act(actor, "news", async (tx, a) => {
    const [d] = await tx`select id, filename, published from news_documents where id = ${id}`;
    if (!d) throw new UserError("File not found");
    if (published === null) {
      if (d.published) throw new UserError("Unpublish the file before deleting it");
      await tx`delete from news_documents where id = ${id}`;
    } else await tx`update news_documents set published = ${published} where id = ${id}`;
    await audit(tx, a, published === null ? "news.document_deleted" : published ? "news.document_published" : "news.document_hidden", "news_document", id, { published: d.published }, { published });
    return { ok: true, message: "Saved" };
  });
}

export function saveBlackSwanSetup(actor: Actor | null, phase: number, body: { name?: string; readAloud?: string; realEvent?: string; source?: string; impacts?: Record<string, string> }) {
  return act(actor, "swan", async (tx, a) => {
    const swan = await loadSwan(tx, phase);
    // the wording can change at any time; the impacts only while the black swan has not been armed or fired
    if (swan && swan.status !== "not_fired" && body.impacts) {
      const changed = Object.entries(body.impacts).some(([k, v]) => !D(String(v || 0)).eq(swan.impacts[Number(k)] ?? ZERO));
      if (changed) throw new UserError("The impacts are locked once the black swan is armed or fired. Undo a mistaken black swan first, then change them.");
    }
    await tx`insert into black_swans (phase) values (${phase}) on conflict do nothing`;
    const set: Record<string, unknown> = {};
    if (body.name !== undefined) set.name = body.name.trim();
    if (body.readAloud !== undefined) set.read_aloud = body.readAloud.trim();
    if (body.realEvent !== undefined) set.real_event = body.realEvent.trim();
    if (body.source !== undefined) set.source = body.source.trim();
    if (Object.keys(set).length) await tx`update black_swans set ${tx(set)} where phase = ${phase}`;
    if (body.impacts) {
      for (const [assetId, v] of Object.entries(body.impacts)) {
        await tx`insert into black_swan_impacts (phase, asset_id, impact) values (${phase}, ${Number(assetId)}, ${RATE(v || 0, -0.5, 0.5, "An impact")})
                 on conflict (phase, asset_id) do update set impact = excluded.impact`;
      }
    }
    await audit(tx, a, "black_swan.setup_updated", "black_swan", phase, swan, body);
    return { ok: true, message: `Phase ${phase} black swan saved` };
  });
}

/* ================================================================== */
/* Teams and portfolios                                               */
/* ================================================================== */

export function saveTeam(actor: Actor | null, body: { id?: number; name: string; portfolioNo?: number | null; loginCode?: string; active?: boolean; loginEnabled?: boolean }) {
  return act(actor, "teams", async (tx, a) => {
    const s = await loadSettings(tx);
    const name = (body.name ?? "").trim().replace(/\s+/g, " ");
    if (name.length < 2 || name.length > 40) throw new UserError("Team name must be 2 to 40 characters");
    const key = normaliseName(name);
    const [clash] = await tx`select id from teams where name_key = ${key} and id <> ${body.id ?? -1}`;
    if (clash) throw new UserError("Another team already has this name");
    let code: string | undefined;
    if (body.loginCode !== undefined && body.loginCode !== "") {
      code = normaliseCode(body.loginCode);
      if (!TEAM_CODE_RE.test(code)) throw new UserError("The password must be 1 letter followed by 2 digits, for example A27");
      const [taken] = await tx`select id from teams where login_code = ${code} and id <> ${body.id ?? -1}`;
      if (taken) throw new UserError("Another team already uses this password");
    }
    if (body.portfolioNo !== undefined && body.portfolioNo !== null) {
      const [pf] = await tx`select portfolio_no from portfolios where portfolio_no = ${body.portfolioNo}`;
      if (!pf) throw new UserError("Portfolio not found");
      const [used] = await tx`select name from teams where portfolio_no = ${body.portfolioNo} and id <> ${body.id ?? -1}`;
      if (used) throw new UserError(`Portfolio ${body.portfolioNo} is already assigned to ${used.name}`);
    }
    if (body.id) {
      const [before] = await tx`select id, name, portfolio_no, active, login_enabled, login_code from teams where id = ${body.id}`;
      if (!before) throw new UserError("Team not found");
      if (s.competitionStatus !== "setup" && body.portfolioNo !== undefined && body.portfolioNo !== before.portfolio_no)
        throw new UserError("Portfolios cannot be reassigned once the competition has started");
      // renaming keeps every trade: trades are linked to the team, not to its name
      const set: Record<string, unknown> = { name, name_key: key };
      if (body.portfolioNo !== undefined) set.portfolio_no = body.portfolioNo;
      if (code) set.login_code = code;
      if (body.active !== undefined) set.active = !!body.active;
      if (body.loginEnabled !== undefined) set.login_enabled = !!body.loginEnabled;
      await tx`update teams set ${tx(set)} where id = ${body.id}`;
      if (code && code !== before.login_code) await tx`delete from sessions where team_id = ${body.id}`;
      if (body.loginEnabled === false || body.active === false) await tx`delete from sessions where team_id = ${body.id}`;
      await audit(tx, a, "team.updated", "team", body.id, { ...before, login_code: undefined }, { ...set, login_code: code ? "changed" : undefined });
      return { ok: true, message: `${name} saved`, id: body.id };
    }
    if (s.competitionStatus === "finished") throw new UserError("The competition is finished. Teams can no longer be added.");
    const live = s.competitionStatus === "live";
    if (live && !body.portfolioNo) throw new UserError("Choose a free portfolio card: a team that joins during the competition starts from that card");
    if (live) {
      const [card] = await tx`select p.cash, coalesce(sum(l.lots), 0)::int as lots from portfolios p left join portfolio_lots l on l.portfolio_no = p.portfolio_no
                              where p.portfolio_no = ${body.portfolioNo!} group by p.cash`;
      if (card && D(card.cash).isZero() && card.lots === 0)
        throw new UserError(`Portfolio ${body.portfolioNo} is empty. Fill in its cash and lots under Portfolio cards (or add a card as a copy of another), then add the team.`);
    }
    const taken = new Set((await tx`select login_code from teams`).map((r) => r.login_code as string));
    const finalCode = code ?? randomTeamCode(taken);
    const [r] = await tx`insert into teams (name, name_key, portfolio_no, login_code, active)
                         values (${name}, ${key}, ${body.portfolioNo ?? null}, ${finalCode}, true) returning id`;
    if (live) {
      // the team joins now with its card's cash and lots; teams already playing are not touched
      const [pf] = await tx`select cash from portfolios where portfolio_no = ${body.portfolioNo!}`;
      const lots = await tx`select a.id as asset_id, coalesce(l.lots, 0) as lots from assets a
                            left join portfolio_lots l on l.asset_id = a.id and l.portfolio_no = ${body.portfolioNo!}`;
      await tx`update teams set cash = ${pf.cash} where id = ${r.id}`;
      const map: Record<number, number> = {};
      for (const l of lots) {
        await tx`insert into holdings (team_id, asset_id, lots) values (${r.id}, ${l.asset_id}, ${l.lots})`;
        map[l.asset_id] = l.lots;
      }
      // the replay of the phase in play starts from these positions; a closed phase also needs its end positions
      for (const stage of ["start", "end"] as const) {
        const [has] = await tx`select 1 from phase_positions where phase = ${s.currentPhase} and stage = ${stage} limit 1`;
        if (stage === "start" || has)
          await tx`insert into phase_positions (phase, stage, team_id, cash, lots) values (${s.currentPhase}, ${stage}, ${r.id}, ${pf.cash}, ${tx.json(map)})`;
      }
    }
    await audit(tx, a, "team.created", "team", r.id, null, { name, portfolioNo: body.portfolioNo ?? null, joinedInPhase: live ? s.currentPhase : null });
    return {
      ok: true,
      message: `${name} added with password ${finalCode}${live ? `. It joins Phase ${s.currentPhase} now with Portfolio ${body.portfolioNo}.` : ""}`,
      id: r.id,
    };
  });
}

export function deleteTeam(actor: Actor | null, id: number) {
  return act(actor, "teams", async (tx, a) => {
    const s = await loadSettings(tx);
    const [t] = await tx`select * from teams where id = ${id}`;
    if (!t) throw new UserError("Team not found");
    if (s.competitionStatus !== "setup") {
      // a trade belongs to both teams: erasing 1 side would leave the other team's record without a counterparty
      const [{ n }] = await tx`select count(*)::int as n from trades where buyer_id = ${id} or seller_id = ${id}`;
      if (n > 0)
        throw new UserError(
          `${t.name} has ${n} registered trade${n > 1 ? "s" : ""}, which the other teams' records depend on, so it cannot be deleted. Untick Active to remove it from the competition instead: it is signed out, brokers can no longer register its slips and it leaves the ranking.`,
          "HAS_TRADES",
          409,
        );
    }
    const before = { name: t.name, portfolio_no: t.portfolio_no, cash: t.cash, holdings: await tx`select asset_id, lots from holdings where team_id = ${id}` };
    await tx`delete from teams where id = ${id}`;
    await audit(tx, a, "team.deleted", "team", id, before, null);
    return { ok: true, message: `${t.name} deleted${s.competitionStatus === "setup" ? "" : ". Its cash and lots have left the market"}` };
  });
}

export function resetTeamCode(actor: Actor | null, id: number) {
  return act(actor, "teams", async (tx, a) => {
    const taken = new Set((await tx`select login_code from teams`).map((r) => r.login_code as string));
    const code = randomTeamCode(taken);
    const [t] = await tx`update teams set login_code = ${code}, failed_logins = 0, locked_until = null where id = ${id} returning name`;
    if (!t) throw new UserError("Team not found");
    await tx`delete from sessions where team_id = ${id}`;
    await audit(tx, a, "team.password_reset", "team", id, null, null);
    return { ok: true, message: `New password for ${t.name}: ${code}`, code };
  });
}

export function savePortfolio(actor: Actor | null, portfolioNo: number, body: { cash?: string; lots?: Record<string, number> }) {
  return act(actor, "portfolios", async (tx, a) => {
    const s = await loadSettings(tx);
    const [owner] = await tx`select name from teams where portfolio_no = ${portfolioNo}`;
    if (s.competitionStatus !== "setup" && owner) throw new UserError(`Portfolio ${portfolioNo} is in play with ${owner.name}, so it is fixed`);
    const [before] = await tx`select cash from portfolios where portfolio_no = ${portfolioNo}`;
    if (!before) throw new UserError("Portfolio not found");
    const beforeLots = await tx`select asset_id, lots from portfolio_lots where portfolio_no = ${portfolioNo}`;
    if (body.cash !== undefined) {
      const c = D(String(body.cash).replace(/,/g, ""));
      if (c.lt(0) || !c.mul(100).isInteger()) throw new UserError("Cash must be 0 or more with at most 2 decimals");
      await tx`update portfolios set cash = ${c.toFixed(2)} where portfolio_no = ${portfolioNo}`;
    }
    for (const [assetId, lots] of Object.entries(body.lots ?? {})) {
      if (!Number.isInteger(Number(lots)) || Number(lots) < 0) throw new UserError("Lots must be whole numbers, 0 or more");
      await tx`insert into portfolio_lots (portfolio_no, asset_id, lots) values (${portfolioNo}, ${Number(assetId)}, ${Number(lots)})
               on conflict (portfolio_no, asset_id) do update set lots = excluded.lots`;
    }
    await audit(tx, a, "portfolio.updated", "portfolio", portfolioNo, { cash: before.cash, lots: beforeLots }, body);
    return { ok: true, message: `Portfolio ${portfolioNo} saved` };
  });
}

export function addPortfolio(actor: Actor | null, copyFrom: number | null) {
  return act(actor, "portfolios", async (tx, a) => {
    const [{ next }] = await tx`select coalesce(max(portfolio_no), 0) + 1 as next from portfolios`;
    let cash = "0";
    if (copyFrom) {
      const [src] = await tx`select cash from portfolios where portfolio_no = ${copyFrom}`;
      if (!src) throw new UserError("Portfolio to copy not found");
      cash = src.cash;
    }
    await tx`insert into portfolios (portfolio_no, cash) values (${next}, ${cash})`;
    await tx`insert into portfolio_lots (portfolio_no, asset_id, lots)
             select ${next}, a.id, coalesce((select l.lots from portfolio_lots l where l.portfolio_no = ${copyFrom ?? -1} and l.asset_id = a.id), 0) from assets a`;
    await audit(tx, a, "portfolio.created", "portfolio", next, null, { copyFrom });
    return { ok: true, message: `Portfolio ${next} added${copyFrom ? ` as a copy of Portfolio ${copyFrom}` : ""}. Edit it, then give it to a team.`, portfolioNo: next };
  });
}

export function deletePortfolio(actor: Actor | null, portfolioNo: number) {
  return act(actor, "portfolios", async (tx, a) => {
    const [owner] = await tx`select name from teams where portfolio_no = ${portfolioNo}`;
    if (owner) throw new UserError(`Portfolio ${portfolioNo} belongs to ${owner.name}. Delete that team or give it another card first.`);
    const before = await tx`select * from portfolio_lots where portfolio_no = ${portfolioNo}`;
    const [p] = await tx`delete from portfolios where portfolio_no = ${portfolioNo} returning cash`;
    if (!p) throw new UserError("Portfolio not found");
    await audit(tx, a, "portfolio.deleted", "portfolio", portfolioNo, { cash: p.cash, lots: before }, null);
    return { ok: true, message: `Portfolio ${portfolioNo} deleted` };
  });
}

/* ================================================================== */
/* Staff accounts                                                     */
/* ================================================================== */

export function saveStaff(actor: Actor | null, body: { id?: number; username: string; displayName: string; role: "organiser" | "broker"; desk?: DeskCode | null; password?: string; active?: boolean }) {
  return act(actor, "staff", async (tx, a) => {
    const username = body.username?.trim().toLowerCase();
    if (!username || !/^[a-z0-9._-]{3,30}$/.test(username)) throw new UserError("Username: 3 to 30 letters, digits, dots, dashes or underscores");
    if (!["organiser", "broker"].includes(body.role)) throw new UserError("Role must be organiser or broker");
    if (body.role === "broker" && !["A", "B", "C"].includes(body.desk ?? "")) throw new UserError("Pick the broker's desk");
    if (body.password !== undefined && body.password !== "" && body.password.length < 8) throw new UserError("Password must have at least 8 characters");
    const set: Record<string, unknown> = {
      username,
      display_name: body.displayName?.trim() || username,
      role: body.role,
      desk: body.role === "broker" ? body.desk : null,
    };
    if (body.active !== undefined) set.active = !!body.active;
    if (body.password) set.password_hash = hashPassword(body.password);
    if (body.id) {
      if (body.id === a.userId && (body.active === false || body.role !== "organiser")) throw new UserError("You cannot switch off or demote your own account");
      await tx`update users set ${tx(set)} where id = ${body.id}`;
      if (body.password || body.active === false) await tx`delete from sessions where user_id = ${body.id}`;
      await audit(tx, a, "staff.updated", "user", body.id, null, { ...set, password_hash: body.password ? "changed" : undefined });
      return { ok: true, message: "Account saved" };
    }
    if (!body.password) throw new UserError("Set a password for the new account");
    const [dup] = await tx`select id from users where username = ${username}`;
    if (dup) throw new UserError("Username already taken");
    const [r] = await tx`insert into users ${tx(set)} returning id`;
    await audit(tx, a, "staff.created", "user", r.id, null, { username, role: body.role, desk: set.desk });
    return { ok: true, message: "Account created", id: r.id };
  });
}

/* ================================================================== */
/* Read helpers used by the organiser views                           */
/* ================================================================== */

export async function phaseClose(phase: number) {
  const s = await loadSettings(sql);
  const market = await loadMarket(sql, phase);
  const assets = await loadAssets(sql);
  const news = await loadNewsEffects(sql, phase);
  if (market.assets.size === 0) return null;
  return closePhase(market, { assets, newsEffect: news, settings: s.rules });
}



/* ---------------- rulebook and asset profiles ---------------- */

const MAX_RULEBOOK = 60000;
const cleanLines = (v: unknown) =>
  (Array.isArray(v) ? v : String(v ?? "").split("\n"))
    .map((x) => String(x).trim())
    .filter(Boolean);

/**
 * Records the organisers' decision on a tie the rule cannot settle: the given teams rank in this order. Earlier
 * decisions for other teams are kept. An empty list clears every recorded decision.
 */
export function setTieOrder(actor: Actor | null, teamIds: unknown) {
  return act(actor, "settings", async (tx, a) => {
    const ids = (Array.isArray(teamIds) ? teamIds : []).map(Number);
    if (ids.some((x) => !Number.isInteger(x) || x <= 0) || new Set(ids).size !== ids.length) throw new UserError("Choose each tied team once");
    const [s] = await tx`select tie_order from app_settings where id = 1`;
    const before = (Array.isArray(s?.tie_order) ? s.tie_order : []).map(Number) as number[];
    let next: number[] = [];
    let names: string[] = [];
    if (ids.length) {
      if (ids.length < 2) throw new UserError("A tie needs at least 2 teams");
      const rows = await tx`select id, name from teams where id in ${tx(ids)}`;
      if (rows.length !== ids.length) throw new UserError("A team in this tie is not in the competition");
      names = ids.map((id) => rows.find((r) => r.id === id)!.name as string);
      next = [...before.filter((x) => !ids.includes(x)), ...ids];
    }
    await tx`update app_settings set tie_order = ${tx.json(next)} where id = 1`;
    await audit(tx, a, ids.length ? "ranking.tie_decided" : "ranking.tie_cleared", "settings", null, { tieOrder: before }, { tieOrder: next, order: names });
    return { ok: true, message: ids.length ? `Tie decided: ${names.join(", then ")}` : "Recorded tie decisions cleared" };
  });
}

export function saveRulebook(actor: Actor | null, title: string, body: string) {
  return act(actor, "content", async (tx, a) => {
    const t = String(title ?? "").trim();
    const b = String(body ?? "").replace(/\r\n/g, "\n").trim();
    if (!t) throw new UserError("Give the rulebook a title");
    if (!b) throw new UserError("The rulebook cannot be empty");
    if (b.length > MAX_RULEBOOK) throw new UserError(`The rulebook is too long (${b.length} characters, at most ${MAX_RULEBOOK})`);
    const [before] = await tx`select title, body from site_pages where slug = 'rulebook'`;
    await tx`insert into site_pages (slug, title, body, updated_at, updated_by) values ('rulebook', ${t}, ${b}, now(), ${a.name})
             on conflict (slug) do update set title = excluded.title, body = excluded.body, updated_at = now(), updated_by = excluded.updated_by`;
    await audit(tx, a, "rulebook.saved", "page", null, before ? { title: before.title, characters: before.body.length } : null, { title: t, characters: b.length });
    return { ok: true, message: "Rulebook saved. Teams see it now." };
  });
}

export function restoreRulebook(actor: Actor | null) {
  return act(actor, "content", async (tx, a) => {
    await tx`delete from site_pages where slug = 'rulebook'`;
    await seedPagesAndProfiles(tx);
    await audit(tx, a, "rulebook.restored", "page", null, null, null);
    return { ok: true, message: "The original rulebook text is back" };
  });
}

export function saveProfile(actor: Actor | null, assetId: number, body: Record<string, unknown>) {
  return act(actor, "content", async (tx, a) => {
    const [asset] = await tx`select id, name from assets where id = ${assetId}`;
    if (!asset) throw new UserError("Asset not found", "NOT_FOUND", 404);
    const what = String(body.what ?? "").trim();
    const moneyLabel = String(body.moneyLabel ?? "").trim() || (assetId <= 6 ? "How it makes money" : "What it is used for");
    const money = cleanLines(body.money);
    const moves = cleanLines(body.moves);
    if (!what) throw new UserError("Write at least the short description of the asset");
    const [before] = await tx`select what, money_label, money, moves from asset_profiles where asset_id = ${assetId}`;
    await tx`insert into asset_profiles (asset_id, what, money_label, money, moves, updated_at, updated_by)
             values (${assetId}, ${what}, ${moneyLabel}, ${tx.json(money)}, ${tx.json(moves)}, now(), ${a.name})
             on conflict (asset_id) do update set what = excluded.what, money_label = excluded.money_label, money = excluded.money,
               moves = excluded.moves, updated_at = now(), updated_by = excluded.updated_by`;
    await audit(tx, a, "profile.saved", "asset", assetId, before ?? null, { what, moneyLabel, money, moves });
    return { ok: true, message: `Profile of ${asset.name} saved` };
  });
}

export function restoreProfile(actor: Actor | null, assetId: number) {
  return act(actor, "content", async (tx, a) => {
    const [before] = await tx`delete from asset_profiles where asset_id = ${assetId} returning what, money_label, money, moves`;
    await seedPagesAndProfiles(tx);
    await audit(tx, a, "profile.restored", "asset", assetId, before ?? null, null);
    return { ok: true, message: "The original profile is back" };
  });
}
