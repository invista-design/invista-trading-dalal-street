import "server-only";
import crypto from "node:crypto";
import { ASSETS, DEFAULT_RULES, PORTFOLIOS, REAL_NAMES } from "@/data/finals";
import { PROFILES } from "@/data/profiles";
import { RULEBOOK_BODY, RULEBOOK_TITLE, SHARED_DESK_EDITS, TIE_RULE_EDITS } from "@/data/rulebook";
import pack from "@/data/news_pack.json";
import workbook from "@/data/workbook_extract.json";
import { hashPassword, randomTeamCode } from "./auth";
import type { Db, Tx } from "./db";

interface PackEffect {
  phase: number;
  story: number;
  headline: string;
  asset: string;
  effect: string;
  realEvent: string;
  explanation: string;
  realMove: string;
  source: string;
  assetId?: number;
}

/** Loads the rulebook and the asset profiles where they are missing. Organiser edits are never overwritten. */
export async function seedPagesAndProfiles(tx: Db) {
  await tx`insert into site_pages (slug, title, body, updated_by) values ('rulebook', ${RULEBOOK_TITLE}, ${RULEBOOK_BODY}, 'Website') on conflict (slug) do nothing`;
  const ids = (await tx`select id from assets`).map((r) => Number(r.id));
  for (const id of ids) {
    const p = PROFILES[id];
    if (!p) continue;
    await tx`insert into asset_profiles (asset_id, what, money_label, money, moves, updated_by)
             values (${id}, ${p.what}, ${p.moneyLabel}, ${tx.json(p.money)}, ${tx.json(p.moves)}, 'Website')
             on conflict (asset_id) do nothing`;
  }
}

/**
 * Adds the rule on at least 3 trades per phase to a rulebook saved before it existed, right after section 5.3.
 * It is a written rule only: the website does not count or enforce it.
 */
const MIN_TRADES_ANCHOR = "- Deals made without registered slips do not count.";
const MIN_TRADES_TEXT =
  "\n\n## 5.4 Minimum number of trades\n\n- It is compulsory for every team to take part in at least 3 registered trades in each phase, as the buyer or the seller. Refused slips do not count.";
export async function addMinimumTradesRule(tx: Db) {
  const [p] = await tx`select body from site_pages where slug = 'rulebook'`;
  if (!p || String(p.body).includes("at least 3 registered trades")) return;
  const body = String(p.body);
  const next = body.includes(MIN_TRADES_ANCHOR) ? body.replace(MIN_TRADES_ANCHOR, MIN_TRADES_ANCHOR + MIN_TRADES_TEXT) : body + MIN_TRADES_TEXT;
  await tx`update site_pages set body = ${next}, updated_at = now(), updated_by = 'Website update' where slug = 'rulebook'`;
}

/** The content the code carries: 2 = Delhi company names and the sector and policy news; 3 = black swans that move each asset, commodities included, by its own real amount; 4 = rulebook rule on at least 3 trades per phase; 5 = rulebook says both equity desks register all 6 stocks; 6 = new tie rule in the rulebook. */
export const CONTENT_VERSION = 6;

/**
 * Upgrades a database made with older content: the 6 companies get their game names (only where the organiser has
 * not renamed them), the news and news effects are replaced by the current News Pack and the black swans by the
 * News Pack cards. It runs only before the competition starts, so a running competition is never changed. Portfolio
 * cards and rules are kept.
 */
export async function upgradeContent(tx: Db): Promise<boolean> {
  const [s] = await tx`select competition_status, content_version from app_settings where id = 1`;
  const from = Number(s?.content_version ?? CONTENT_VERSION);
  if (!s || from >= CONTENT_VERSION) return false;
  // names, news and black swans change only before the start; the rulebook line can be added at any time
  if (from < 3 && s.competition_status !== "setup") return false;
  const renamed: string[] = [];
  if (from < 2) {
    for (const [id, real] of Object.entries(REAL_NAMES)) {
      const a = ASSETS[Number(id) - 1];
      const r = await tx`update assets set name = ${a.name}, full_name = ${a.fullName} where id = ${Number(id)} and name = ${real.name} returning id`;
      if (r.length) renamed.push(`${real.name} is now ${a.name}`);
    }
  }
  if (from < 3) {
    await applyNewsPreset(tx, "news_pack");
    await restoreBlackSwans(tx);
  }
  if (from < 4) {
    await seedPagesAndProfiles(tx);
    await addMinimumTradesRule(tx);
  }
  if (from < 5) {
    await seedPagesAndProfiles(tx);
    // only lines still worded as before change, so organiser edits elsewhere are kept
    const [p] = await tx`select body from site_pages where slug = 'rulebook'`;
    if (p) {
      let body = String(p.body);
      for (const [oldText, newText] of SHARED_DESK_EDITS) body = body.split(oldText).join(newText);
      if (body !== p.body) await tx`update site_pages set body = ${body}, updated_at = now(), updated_by = 'Website update' where slug = 'rulebook'`;
    }
  }
  if (from < 6) {
    await seedPagesAndProfiles(tx);
    // the old tie sentence is replaced only where it is still worded as before
    const [p] = await tx`select body from site_pages where slug = 'rulebook'`;
    if (p) {
      let body = String(p.body);
      for (const [oldText, newText] of TIE_RULE_EDITS) body = body.split(oldText).join(newText);
      if (body !== p.body) await tx`update site_pages set body = ${body}, updated_at = now(), updated_by = 'Website update' where slug = 'rulebook'`;
    }
  }
  await tx`update app_settings set content_version = ${CONTENT_VERSION}, version = version + 1, updated_at = now() where id = 1`;
  await tx`insert into audit_log (actor_kind, actor_name, action, entity, after, note)
           values ('system', 'Website update', 'content.upgraded', 'news', ${tx.json({ from, contentVersion: CONTENT_VERSION, renamed })},
                   ${`Content upgraded from version ${from} to ${CONTENT_VERSION}`})`;
  return true;
}

export type NewsPreset = "news_pack" | "workbook";

/** Writes the news of a preset: the stories teams see and the confidential effect of each asset. */
export async function applyNewsPreset(tx: Db, preset: NewsPreset) {
  await tx`delete from news_items`;
  await tx`delete from news_effects`;
  await tx`delete from news_intros`;
  const assetId = new Map(ASSETS.map((a) => [a.name, a.id]));
  if (preset === "news_pack") {
    for (const ph of [1, 2, 3]) {
      await tx`insert into news_intros (phase, text) values (${ph}, ${(pack.intros as Record<string, string>)[String(ph)]})`;
      for (const s of (pack.stories as Record<string, { number: number; headline: string; body: string }[]>)[String(ph)]) {
        await tx`insert into news_items (phase, number, headline, body, status) values (${ph}, ${s.number}, ${s.headline}, ${s.body}, 'draft')`;
      }
    }
    for (const e of pack.effects as PackEffect[]) {
      await tx`
        insert into news_effects (phase, asset_id, effect, story_no, headline, real_event, explanation, real_move, source)
        values (${e.phase}, ${e.assetId ?? assetId.get(e.asset)!}, ${(Number(e.effect) / 100).toFixed(6)}, ${e.story}, ${e.headline},
                ${e.realEvent}, ${e.explanation}, ${e.realMove}, ${e.source})`;
    }
  } else {
    // the News sheet of Round2_Model.xlsx: 1 story per asset, read with the company named
    const wn = workbook.workbookNews as Record<string, { asset: number; readToTeams: string; effect: string; realEvent: string; when: string; realMove: string; source: string }[]>;
    for (const ph of [1, 2, 3]) {
      await tx`insert into news_intros (phase, text) values (${ph}, ${"Read every item carefully. The news does not tell you whether to buy, sell or hold."})`;
      for (const n of wn[String(ph)]) {
        const a = ASSETS[n.asset - 1];
        await tx`insert into news_items (phase, number, headline, body, status) values (${ph}, ${n.asset}, ${`${a.fullName} · ${a.sector}`}, ${n.readToTeams}, 'draft')`;
        await tx`
          insert into news_effects (phase, asset_id, effect, story_no, headline, real_event, explanation, real_move, source)
          values (${ph}, ${n.asset}, ${Number(n.effect).toFixed(6)}, ${n.asset}, ${a.fullName}, ${n.realEvent}, ${`When: ${n.when}`}, ${n.realMove}, ${n.source})`;
      }
    }
  }
}

/** Puts back the black swan cards of the News Pack (names, read-aloud text, real event, sources, impacts of all 10 assets). */
export async function restoreBlackSwans(tx: Db) {
  // the Finals black swans of the News Pack (each asset moves by its own real amount); the workbook's cards are kept in workbook_extract.json
  const swans = (pack as unknown as { blackSwans: typeof workbook.blackSwans }).blackSwans as Record<string, { name: string | null; readAloud: string | null; realEvent: string | null; source: string | null; impacts: string[] }>;
  for (const ph of [1, 2, 3]) {
    const b = swans[String(ph)];
    await tx`update black_swans set name = ${b.name ?? ""}, read_aloud = ${b.readAloud ?? ""}, real_event = ${b.realEvent ?? ""}, source = ${b.source ?? ""} where phase = ${ph}`;
    for (let i = 0; i < 10; i++)
      await tx`insert into black_swan_impacts (phase, asset_id, impact) values (${ph}, ${i + 1}, ${Number(b.impacts[i]).toFixed(6)})
               on conflict (phase, asset_id) do update set impact = excluded.impact`;
  }
}

/** Puts back the rules agreed for the Finals: 15% circuit band, fixed band, 50% and 50% weights, 35% position limit. */
export async function restoreDefaultRules(tx: Db) {
  await tx`update app_settings set circuit_pct = ${DEFAULT_RULES.circuitPct}, circuit_base = ${DEFAULT_RULES.circuitBase},
             news_weight = ${DEFAULT_RULES.newsWeight}, trading_weight = ${DEFAULT_RULES.tradingWeight},
             min_price_setting_value = ${DEFAULT_RULES.minPriceSettingValue}, position_limit_pct = ${DEFAULT_RULES.positionLimitPct}
           where id = 1`;
}

export interface SeedResult {
  organiser: { username: string; password: string };
  brokers: { username: string; password: string; desk: string }[];
  teams: { name: string; code: string; portfolioNo: number }[];
}

/** Loads the Finals reference data into an empty database. */
export async function seedDatabase(tx: Tx, opts: { organiserUsername?: string; organiserPassword?: string; brokerPassword?: string } = {}): Promise<SeedResult> {
  const [{ n }] = await tx`select count(*)::int as n from assets`;
  if (n > 0) throw new Error("The database already holds data. Use --force to wipe it first.");
  await tx`insert into app_settings (id, circuit_pct, circuit_base, news_weight, trading_weight, min_price_setting_value, position_limit_pct, starting_value)
           values (1, ${DEFAULT_RULES.circuitPct}, ${DEFAULT_RULES.circuitBase}, ${DEFAULT_RULES.newsWeight}, ${DEFAULT_RULES.tradingWeight},
                   ${DEFAULT_RULES.minPriceSettingValue}, ${DEFAULT_RULES.positionLimitPct}, ${DEFAULT_RULES.startingValue})
           on conflict (id) do nothing`;
  await tx`update app_settings set content_version = ${CONTENT_VERSION} where id = 1`;
  for (const [code, name] of [["A", "Equity Desk A"], ["B", "Equity Desk B"], ["C", "Commodity Desk"]])
    await tx`insert into desks (code, name) values (${code}, ${name}) on conflict do nothing`;
  for (const a of ASSETS) {
    await tx`insert into assets (id, name, full_name, code, desk, desk_position, sector, quote_unit, units_per_lot, lot_label, phase1_opening, opening_source)
             values (${a.id}, ${a.name}, ${a.fullName}, ${a.code}, ${a.desk}, ${a.deskPosition}, ${a.sector}, ${a.quoteUnit}, ${a.unitsPerLot},
                     ${a.lotLabel}, ${a.phase1Opening}, ${a.openingSource})`;
  }
  for (const p of PORTFOLIOS) {
    await tx`insert into portfolios (portfolio_no, cash) values (${p.portfolioNo}, ${p.cash})`;
    for (let i = 0; i < 10; i++) await tx`insert into portfolio_lots (portfolio_no, asset_id, lots) values (${p.portfolioNo}, ${i + 1}, ${p.lots[i]})`;
  }
  for (const ph of [1, 2, 3]) await tx`insert into phases (no) values (${ph})`;
  const swans = (pack as unknown as { blackSwans: typeof workbook.blackSwans }).blackSwans as Record<string, { name: string | null; readAloud: string | null; realEvent: string | null; source: string | null; impacts: string[] }>;
  for (const ph of [1, 2, 3]) {
    const b = swans[String(ph)];
    await tx`insert into black_swans (phase, name, read_aloud, real_event, source) values (${ph}, ${b.name ?? ""}, ${b.readAloud ?? ""}, ${b.realEvent ?? ""}, ${b.source ?? ""})`;
    for (let i = 0; i < 10; i++) await tx`insert into black_swan_impacts (phase, asset_id, impact) values (${ph}, ${i + 1}, ${Number(b.impacts[i]).toFixed(6)})`;
  }
  await applyNewsPreset(tx, "news_pack");

  const pw = () => crypto.randomBytes(9).toString("base64url");
  const organiser = { username: opts.organiserUsername ?? "organiser", password: opts.organiserPassword ?? pw() };
  await tx`insert into users (username, display_name, role, password_hash) values (${organiser.username}, ${"Organiser"}, 'organiser', ${hashPassword(organiser.password)})`;
  const brokers = (["A", "B", "C"] as const).map((d) => ({ username: `desk-${d.toLowerCase()}`, password: opts.brokerPassword ?? pw(), desk: d }));
  const deskName = { A: "Equity Desk A broker", B: "Equity Desk B broker", C: "Commodity Desk broker" };
  for (const b of brokers)
    await tx`insert into users (username, display_name, role, desk, password_hash) values (${b.username}, ${deskName[b.desk]}, 'broker', ${b.desk}, ${hashPassword(b.password)})`;

  // Team 01 holds Portfolio 01 and so on, as in the workbook. Rename the teams after the draw.
  const taken = new Set<string>();
  const teams: SeedResult["teams"] = [];
  for (const p of PORTFOLIOS) {
    const name = `Team ${String(p.portfolioNo).padStart(2, "0")}`;
    const code = randomTeamCode(taken);
    taken.add(code);
    await tx`insert into teams (name, name_key, portfolio_no, login_code) values (${name}, ${name.toLowerCase()}, ${p.portfolioNo}, ${code})`;
    teams.push({ name, code, portfolioNo: p.portfolioNo });
  }
  await seedPagesAndProfiles(tx);
  await tx`insert into audit_log (actor_kind, actor_name, action, note) values ('system', 'seed', 'database.seeded', 'Finals reference data loaded')`;
  return { organiser, brokers, teams };
}

const TABLES = [
  "site_pages", "asset_profiles", "audit_log", "price_corrections", "rejected_slips", "trades", "black_swan_impacts", "black_swans", "news_documents",
  "news_intros", "news_items", "news_effects", "phase_positions", "phase_assets", "phases", "login_attempts", "sessions",
  "users", "holdings", "teams", "portfolio_lots", "portfolios", "assets", "desks", "app_settings",
];

/** Drops only this application's tables, never the whole schema (Supabase keeps its own objects there). */
export async function wipeDatabase(tx: Tx) {
  for (const t of TABLES) await tx.unsafe(`drop table if exists ${t} cascade`);
  await tx`drop sequence if exists ledger_seq`;
}
