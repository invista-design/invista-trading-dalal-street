/**
 * End-to-end test of the server services on a real PostgreSQL database: a full competition of 3 phases with
 * 3 brokers entering slips at the same time, every rejection rule, both black swans, reversals, price corrections,
 * price publication and the final ranking. Run with DATABASE_URL pointing at an empty test database.
 */
import { beforeAll, describe, expect, it } from "vitest";
import crypto from "node:crypto";
import { sql } from "@/server/db";
import { seedDatabase, wipeDatabase, upgradeContent, CONTENT_VERSION } from "@/server/seed";
import pack from "@/data/news_pack.json";
import { SCHEMA_SQL } from "@/server/schema";
import type { Actor } from "@/server/auth";
import { teamLogin, staffLogin, resolveSession } from "@/server/auth";
import * as C from "@/server/control";
import { submitTrade, correctPrice, previewTrade, SlipInput } from "@/server/trading";
import { boardView, teamView, brokerView, adminCore, leaderboard, marketSnapshot, rulebookView } from "@/server/views";
import { RULEBOOK_BODY, TIE_RULE_EDITS } from "@/data/rulebook";
import { PROFILES } from "@/data/profiles";
import { replayPhase } from "@/server/market";
import { D, r2 } from "@/lib/engine/decimal";
import { lotPrice, suggestedNextOpening, tradingMove } from "@/lib/engine/engine";

const org: Actor = { kind: "organiser", userId: 1, name: "Test organiser" };
const broker = (desk: "A" | "B" | "C", id: number): Actor => ({ kind: "broker", userId: id, name: `Broker ${desk}`, desk });
const bA = broker("A", 2), bB = broker("B", 3), bC = broker("C", 4);
const key = () => crypto.randomUUID();
let codes: Record<string, string> = {};
const T = (n: number) => n; // team id = portfolio number in a fresh seed

function slip(buyer: number, seller: number, asset: number, lots: number | string, price: string, extra: Partial<SlipInput> = {}): SlipInput {
  return { buyerId: buyer, sellerId: seller, assetId: asset, lots: String(lots), price, idempotencyKey: key(), ...extra };
}

beforeAll(async () => {
  const res = await sql.begin(async (tx) => {
    await wipeDatabase(tx);
    await tx.unsafe(SCHEMA_SQL);
    return seedDatabase(tx, { organiserPassword: "organiser-pass-1", brokerPassword: "broker-pass-1" });
  });
  codes = Object.fromEntries(res.teams.map((t) => [t.name, t.code]));
});

describe("content pack", () => {
  it("seeds the Delhi company names, the new news and its effects", async () => {
    const names = (await sql`select name from assets order by id`).map((r) => r.name);
    expect(names.slice(0, 6)).toEqual(["Dilliance Industries", "InfoBhai Systems", "Hindustan Funilever", "Dhoop Pharmaceuticals", "Larsen and Tubelight", "Mehnga and Mehnga Motors"]);
    const [{ n }] = await sql`select count(*)::int as n from news_items`;
    expect(n).toBe(23);
    const eff = await sql`select phase, asset_id, effect from news_effects order by phase, asset_id`;
    expect(eff.length).toBe(30);
    for (const e of pack.effects as { phase: number; assetId: number; effect: string }[])
      expect(D(eff.find((x) => x.phase === e.phase && x.asset_id === e.assetId)!.effect).mul(100).toFixed(2)).toBe(D(e.effect).toFixed(2));
    const [st] = await sql`select content_version from app_settings`;
    expect(st.content_version).toBe(CONTENT_VERSION);
  });

  it("upgrades a database with the old names and news once, only before the start, keeping organiser renames", async () => {
    await sql.begin(async (tx) => {
      await tx`update assets set name = 'Reliance Industries' where id = 1`;
      await tx`update assets set name = 'My own name' where id = 2`;
      await tx`update news_items set headline = 'Old headline'`;
      await tx`update news_effects set effect = 0.0972 where phase = 1 and asset_id = 1`;
      await tx`update black_swans set name = 'Counting day shock' where phase = 2`;
      await tx`update black_swan_impacts set impact = -0.0593 where phase = 2`;
      await tx`update app_settings set content_version = 1, competition_status = 'live'`;
      expect(await upgradeContent(tx)).toBe(false); // a running competition is never changed
      await tx`update app_settings set competition_status = 'setup'`;
      expect(await upgradeContent(tx)).toBe(true);
      expect(await upgradeContent(tx)).toBe(false); // only once
    });
    const names = (await sql`select name from assets where id in (1, 2) order by id`).map((r) => r.name);
    expect(names).toEqual(["Dilliance Industries", "My own name"]);
    expect((await sql`select count(*)::int as n from news_items where headline = 'Old headline'`)[0].n).toBe(0);
    const [rel] = await sql`select effect from news_effects where phase = 1 and asset_id = 1`;
    expect(D(rel.effect).toFixed(4)).toBe("0.0228");
    const [b2] = await sql`select name from black_swans where phase = 2`;
    expect(b2.name).toBe("A shock vote abroad");
    const imp = await sql`select asset_id, impact from black_swan_impacts where phase = 2 order by asset_id`;
    expect(imp.map((r) => D(r.impact).toFixed(4))).toEqual((pack as unknown as { blackSwans: Record<string, { impacts: string[] }> }).blackSwans["2"].impacts.map((x) => D(x).toFixed(4)));
    await sql`update assets set name = 'InfoBhai Systems' where id = 2`;
  });
});

describe("rulebook and profiles", () => {
  it("loads the rulebook and the profiles, which only organisers can edit and restore", async () => {
    let rb = await rulebookView();
    expect(rb.body).toBe(RULEBOOK_BODY);
    expect(rb.body).toContain("The decision of InVista - The Investment Club remains final on all matters relating to the competition.");
    const tv = await teamView(T(1));
    expect(tv.profiles.length).toBe(10);
    expect(tv.profiles[4].what).toBe(PROFILES[5].what);

    await expect(C.saveRulebook(bA, "x", "y")).rejects.toThrow();
    await expect(C.saveProfile({ kind: "team", teamId: T(1), name: "Team 01" } as unknown as Actor, 1, { what: "x" })).rejects.toThrow();
    await expect(C.saveRulebook(org, "Rules", "   ")).rejects.toThrow(/cannot be empty/);

    await C.saveRulebook(org, "Finals rules", "# 1. Test\n\n- A rule");
    rb = await rulebookView();
    expect([rb.title, rb.body]).toEqual(["Finals rules", "# 1. Test\n\n- A rule"]);
    await C.saveProfile(org, 5, { what: "Builds things", moneyLabel: "Money", money: "Roads\n\n Metro ", moves: ["Budgets"] });
    const p5 = (await teamView(T(1))).profiles.find((p) => p.assetId === 5)!;
    expect([p5.what, p5.moneyLabel, p5.money, p5.moves]).toEqual(["Builds things", "Money", ["Roads", "Metro"], ["Budgets"]]);

    // a reset keeps organiser edits; restore puts back the original text
    await C.restoreRulebook(org);
    await C.restoreProfile(org, 5);
    expect((await rulebookView()).body).toBe(RULEBOOK_BODY);
    expect((await teamView(T(1))).profiles.find((p) => p.assetId === 5)!.what).toBe(PROFILES[5].what);
    const log = (await sql`select action from audit_log where action like 'rulebook.%' or action like 'profile.%' order by id`).map((r) => r.action);
    expect(log).toEqual(["rulebook.saved", "profile.saved", "rulebook.restored", "profile.restored"]);
  });
});

describe("rulebook rule on 3 trades per phase", () => {
  it("is in the rulebook and is added once to a rulebook saved before it, even during the competition, without touching the news", async () => {
    expect((await rulebookView()).body).toContain("It is compulsory for every team to take part in at least 3 registered trades in each phase");
    const old = RULEBOOK_BODY.replace(
      "\n\n## 5.4 Minimum number of trades\n\n- It is compulsory for every team to take part in at least 3 registered trades in each phase, as the buyer or the seller. Refused slips do not count.",
      "",
    );
    expect(old).not.toBe(RULEBOOK_BODY);
    await sql.begin(async (tx) => {
      await tx`update site_pages set body = ${old} where slug = 'rulebook'`;
      await tx`update news_items set headline = 'Organiser headline' where id = (select min(id) from news_items)`;
      await tx`update app_settings set content_version = 3, competition_status = 'live'`;
      expect(await upgradeContent(tx)).toBe(true);
      expect(await upgradeContent(tx)).toBe(false);
      await tx`update app_settings set competition_status = 'setup'`;
    });
    expect((await rulebookView()).body).toBe(RULEBOOK_BODY);
    expect((await sql`select count(*)::int as n from news_items where headline = 'Organiser headline'`)[0].n).toBe(1);
    await sql.begin(async (tx) => {
      await tx`update app_settings set content_version = 1`;
      await upgradeContent(tx); // put the pack news back for the rest of the run
    });
  });
});

describe("rulebook tie rule", () => {
  it("is in the rulebook and replaces the old tie sentence once, even during the competition, keeping other edits", async () => {
    const body = (await rulebookView()).body;
    expect(body).toContain("The team with the higher portfolio value after the previous phase ranks higher");
    expect(body).not.toContain("the team with the lower portfolio number ranks higher");
    const [[oldText, newText]] = TIE_RULE_EDITS;
    const old = RULEBOOK_BODY.replace(newText, oldText) + "\n\nOrganiser note.";
    await sql.begin(async (tx) => {
      await tx`update site_pages set body = ${old} where slug = 'rulebook'`;
      await tx`update app_settings set content_version = 5, competition_status = 'live'`;
      expect(await upgradeContent(tx)).toBe(true);
      expect(await upgradeContent(tx)).toBe(false);
      await tx`update app_settings set competition_status = 'setup'`;
    });
    expect((await rulebookView()).body).toBe(RULEBOOK_BODY + "\n\nOrganiser note.");
    await sql`update site_pages set body = ${RULEBOOK_BODY} where slug = 'rulebook'`;
  });
});

describe("sign-in", () => {
  it("team logs in with its name and a case-insensitive code; wrong codes lock the team", async () => {
    const code = codes["Team 01"];
    const ok = await teamLogin("  team 01 ", code.toLowerCase(), "10.0.0.1");
    expect(ok.ok).toBe(true);
    if (ok.ok) expect((await resolveSession(ok.token))?.kind).toBe("team");
    expect((await teamLogin("Team 02", "Z9", "10.0.0.2")).ok).toBe(false);
    for (let i = 0; i < 5; i++) await teamLogin("Team 03", "Q00", "10.0.0.3");
    const locked = await teamLogin("Team 03", codes["Team 03"], "10.0.0.3");
    expect(locked.ok).toBe(false);
    if (!locked.ok) expect(locked.error).toMatch(/locked/);
    await sql`update teams set locked_until = null where name = 'Team 03'`;
    expect((await staffLogin("desk-a", "broker-pass-1", "10.0.0.4")).ok).toBe(true);
    expect((await staffLogin("organiser", "nope", "10.0.0.4")).ok).toBe(false);
  });
});

describe("phase 1", () => {
  it("refuses trades before the competition and before trading opens", async () => {
    expect((await submitTrade(bA, slip(T(2), T(1), 1, 5, "1311"))).code).toBe("CLOSED");
    await C.startCompetition(org);
    const r = await submitTrade(bA, slip(T(2), T(1), 1, 5, "1311"));
    expect(r.ok).toBe(false);
    expect(r.message).toMatch(/Trading phase is closed/);
    await C.releaseNews(org);
    const tv = await teamView(T(1));
    expect(tv.news[0].items.length).toBe(8);
    await C.startTrading(org);
  });

  it("registers a valid trade and moves both portfolios and the last traded price at once", async () => {
    const before = await teamView(T(1));
    const r = await submitTrade(bA, slip(T(2), T(1), 1, 10, "1400"));
    expect(r.ok).toBe(true);
    expect(r.ticket).toBe("A1-001");
    const after1 = await teamView(T(1));
    const after2 = await teamView(T(2));
    expect(D(after1.overview.cash).sub(before.overview.cash).toFixed(2)).toBe("14000.00");
    expect(after1.holdings[0].lots).toBe(110);
    expect(after2.holdings[0].lots).toBe(132);
    const board = await boardView();
    expect(board.assets[0].lastTraded).toBe("1400.00");
    expect(board.ticker[0].buyer).toBe("Team 02");
    expect(after2.history[0].counterparty).toBe("Team 01");
  });

  it("lets either equity desk register any of the 6 stocks, with 1 cash and price check across desks", async () => {
    const before = await marketSnapshot();
    // Dhoop Pharmaceuticals (home Equity Desk B) at Equity Desk A, and Dilliance Industries (home A) at B
    const r1 = await submitTrade(bA, slip(T(4), T(7), 4, 2, "1780"));
    const r2 = await submitTrade(bB, slip(T(3), T(1), 1, 1, "1311"));
    expect([r1.ok, r2.ok]).toEqual([true, true]);
    const after = await marketSnapshot();
    expect(after.market[3].lastTraded).toBe("1780.00");
    expect(before.market[3].lastTraded).not.toBe("1780.00");
    const [t1] = await sql`select desk from trades where asset_id = 4 order by seq desc limit 1`;
    expect(t1.desk).toBe("A");
    const view = await brokerView("A");
    expect(view.assets.map((a) => a.id)).toEqual([1, 2, 3, 4, 5, 6]);
    expect((await brokerView("C")).assets.map((a) => a.id)).toEqual([7, 8, 9, 10]);
    expect((await teamView(T(4))).market[3].deskName).toBe("Equity Desk A or Equity Desk B");
    // the setting is fixed once the competition runs
    await expect(C.updateSettings(org, { equityDesksShared: false })).rejects.toThrow(/only before the competition starts/);
  });

  it("rejects every rule break with the exact reason and changes nothing", async () => {
    const snap = async () => JSON.stringify((await sql`select team_id, asset_id, lots from holdings order by 1, 2`).concat(await sql`select id, cash from teams order by id`));
    const s0 = await snap();
    const cases: [Actor, SlipInput, string, RegExp][] = [
      [bA, slip(T(2), T(1), 7, 1, "143234"), "WRONG_DESK", /Gold is traded at Commodity Desk/],
      [bC, slip(T(2), T(1), 1, 1, "1311"), "WRONG_DESK", /Dilliance Industries is traded at Equity Desk A or Equity Desk B/],
      [bB, slip(T(2), T(1), 9, 1, "8364"), "WRONG_DESK", /Crude Oil is traded at Commodity Desk/],
      [bA, slip(T(2), T(1), 1, 1, "1508.66"), "CIRCUIT", /outside the circuit \(₹1,114.35 to ₹1,507.65\)/],
      [bA, slip(T(2), T(8), 1, 1, "1311"), "SELLER_LOTS", /Team 08 holds only 0 lots/],
      [bA, slip(T(2), T(2), 1, 1, "1311"), "SAME_TEAM", /same team/],
      [bA, slip(T(2), T(1), 1, "2.5", "1311"), "QUANTITY", /whole number/],
      [bA, slip(T(2), T(1), 1, 1, "1311.005"), "PRICE_DECIMALS", /2 decimals/],
      [bA, slip(T(2), T(1), 1, 0, "1311"), "QUANTITY", /whole number/],
      [bA, slip(T(4), T(2), 1, 111, "1311"), "POSITION_LIMIT", /at most 270 lots.*can buy 110 more/],
      [bA, slip(T(99), T(1), 1, 1, "1311"), "BUYER_UNKNOWN", /Buyer team/],
    ];
    for (const [actor, s, code, re] of cases) {
      const r = await submitTrade(actor, s);
      expect(r.code, code).toBe(code);
      expect(r.message).toMatch(re);
    }
    // cash: Team 09 has ₹3,00,277.60 and cannot pay for 106 lots of Infosys at ₹1,128.20 plus more
    expect((await submitTrade(bA, slip(T(9), T(3), 2, 138, "1150"))).ok).toBe(true); // ₹1,58,700.00
    const r = await submitTrade(bA, slip(T(9), T(2), 2, 136, "1150")); // ₹1,56,400.00 > ₹1,41,577.60 left
    expect(r.code).toBe("BUYER_CASH");
    expect(r.message).toMatch(/has only ₹1,41,577.60 cash; this trade needs ₹1,56,400.00/);
    const rejected = await sql`select count(*)::int as n from rejected_slips`;
    expect(rejected[0].n).toBe(14); // 12 here and 2 refused before trading opened
    expect(await snap()).not.toBe(s0); // only the valid Team 09 trade changed things
  });

  it("asks before registering what looks like the same slip twice, and ignores a double click", async () => {
    const s = slip(T(5), T(4), 3, 2, "1980");
    const first = await submitTrade(bA, s);
    expect(first.ok).toBe(true);
    const again = await submitTrade(bA, s); // same submission key: double click
    expect(again.replayed).toBe(true);
    expect(again.ticket).toBe(first.ticket);
    const dup = await submitTrade(bA, { ...s, idempotencyKey: key() });
    expect(dup.code).toBe("DUPLICATE_SUSPECT");
    const confirmed = await submitTrade(bA, { ...s, idempotencyKey: key(), confirmDuplicate: true });
    expect(confirmed.ok).toBe(true);
  });

  it("previews a slip without registering it", async () => {
    const p = await previewTrade(bC, slip(T(2), T(1), 8, 1, "190000"));
    expect(p.ok).toBe(true);
    expect(p.value).toBe("19000.00");
    expect(p.low).toBe("159574.75");
    expect(p.high).toBe("215895.25");
  });

  it("3 brokers entering 90 slips at the same moment never corrupt each other's data", async () => {
    const jobs: Promise<unknown>[] = [];
    for (let i = 0; i < 30; i++) {
      jobs.push(submitTrade(bA, slip(T(1 + (i % 3)), T(4 + (i % 4)), 1, 1, String(1300 + i))));
      jobs.push(submitTrade(bB, slip(T(1 + (i % 5)), T(13 + (i % 3)), 4, 1, String(1770 + i))));
      jobs.push(submitTrade(bC, slip(T(7 + (i % 3)), T(13 + (i % 3)), 7, 1, String(143000 + i * 10))));
    }
    await Promise.all(jobs);
    for (const d of ["A", "B", "C"]) {
      const t = await sql`select ticket from trades where phase = 1 and desk = ${d} order by ticket`;
      expect(t.map((x) => x.ticket)).toEqual(t.map((_, i) => i + 1));
    }
    // lots never created or destroyed
    const tot = await sql`select asset_id, sum(lots)::int as s from holdings group by asset_id order by asset_id`;
    expect(tot.map((x) => x.s)).toEqual([774, 923, 594, 581, 251, 359, 61, 67, 131, 71]);
    const [cash] = await sql`select sum(cash) as s from teams`;
    const [start] = await sql`select sum(cash) as s from portfolios`;
    expect(D(cash.s).toFixed(2)).toBe(D(start.s).toFixed(2));
    const { out } = await replayPhase(sql, 1);
    expect(out.slips.filter((s) => s.status === "REJECTED")).toEqual([]);
  });

  it("never registers a slip that sells lots a team does not own or spends cash it does not have", async () => {
    const count = async () => (await sql`select count(*)::int as n from trades`)[0].n as number;
    const n0 = await count();
    const short = await submitTrade(bB, slip(T(6), T(10), 5, 47, "3960")); // Team 10 holds 46 Larsen and Toubro
    expect(short.ok).toBe(false);
    expect(short.code).toBe("SELLER_LOTS");
    expect(short.message).toMatch(/Team 10 holds only 46 lots of Larsen and Tubelight/);
    const none = await submitTrade(bC, slip(T(6), T(12), 7, 1, "143234")); // Team 12 holds no gold
    expect(none.code).toBe("SELLER_LOTS");
    expect(await count()).toBe(n0); // spending more cash than a team holds is covered by the Team 09 case above
    // there is no way to reverse a registered trade
    const mod = await import("@/server/trading");
    expect("reverseTrade" in mod).toBe(false);
  });

  it("corrects a last traded price with a reason", async () => {
    await correctPrice(org, 9, "8400.50", "Board misprint");
    expect((await boardView()).assets[8].lastTraded).toBe("8400.50");
  });

  it("closes, computes the next opening from the formula, and publishes", async () => {
    await C.closeTrading(org);
    await C.computePrices(org);
    const core = await adminCore();
    const s = core.settings;
    for (const p of core.proposed) {
      const exp = suggestedNextOpening(D(p.reference!), D(p.newsEffect), tradingMove(D(p.lastTraded!), D(p.reference!)), {
        newsWeight: D(s.newsWeight),
        tradingWeight: D(s.tradingWeight),
      });
      expect(p.suggestedNext).toBe(exp.toFixed(2));
    }
    // Dilliance Industries: reference 1,311.00, News Pack effect +2.28%; the last trade sets the trading move
    await C.setConfirmedPrice(org, 6, "3000.00");
    await C.publishPrices(org);
    const snap = await marketSnapshot();
    expect(snap.phase.no).toBe(2);
    expect(snap.market[5].opening).toBe("3000.00");
  });
});

describe("phase 2 with the counting day black swan", () => {
  it("arms, fires and moves every asset by its own real amount, commodities included", async () => {
    await C.releaseNews(org);
    await C.startTrading(org);
    const before = await marketSnapshot();
    expect((await submitTrade(bA, slip(T(5), T(4), 3, 1, before.market[2].opening))).ok).toBe(true);
    await C.armBlackSwan(org);
    expect((await submitTrade(bA, slip(T(5), T(4), 3, 1, before.market[2].opening))).code).toBe("CLOSED");
    await C.fireBlackSwan(org);
    const after = await marketSnapshot();
    const impacts = (pack as unknown as { blackSwans: Record<string, { impacts: string[] }> }).blackSwans["2"].impacts;
    expect(new Set(impacts).size).toBe(10); // no 2 assets move alike
    for (let i = 0; i < 10; i++) {
      expect(after.market[i].reference).toBe(r2(D(before.market[i].opening).mul(D(1).add(impacts[i]))).toFixed(2));
      expect(after.market[i].lastTraded).toBe(after.market[i].reference);
      expect(after.market[i].hitBySwan).toBe(true);
    }
    const [bs] = await sql`select * from black_swans where phase = 2`;
    expect([bs.cutoff_a, bs.cutoff_b, bs.cutoff_c]).toEqual([1, 0, 0]);
    const tv = await teamView(T(1));
    expect(tv.swan?.name).toBe("A shock vote abroad");
    expect(tv.swan?.hits.length).toBe(10);
    await expect(C.armBlackSwan(org)).rejects.toThrow(/already fired/);
    await C.resumeTrading(org);
  });

  it("checks slips typed after the black swan against the new band", async () => {
    const m = (await marketSnapshot()).market[0];
    const oldHigh = r2(D(m.opening).mul("1.15"));
    expect(D(m.high!).lt(oldHigh)).toBe(true);
    const r = await submitTrade(bA, slip(T(2), T(1), 1, 1, oldHigh.toFixed(2)));
    expect(r.code).toBe("CIRCUIT");
    const ok = await submitTrade(bA, slip(T(2), T(1), 1, 1, m.high!));
    expect(ok.ok).toBe(true);
    const [t] = await sql`select after_black_swan from trades where id = ${ok.tradeId!}`;
    expect(t.after_black_swan).toBe(true);
  });

  it("finishes phase 2", async () => {
    await C.closeTrading(org);
    await C.computePrices(org);
    await C.publishPrices(org);
  });
});

describe("phase 3 and the final ranking", () => {
  it("runs the Phase 3 black swan and publishes the final prices", async () => {
    await C.releaseNews(org);
    await C.startTrading(org);
    expect((await submitTrade(bC, slip(T(1), T(7), 7, 2, (await marketSnapshot()).market[6].opening))).ok).toBe(true);
    await C.armBlackSwan(org);
    await C.fireBlackSwan(org);
    await C.resumeTrading(org);
    expect((await submitTrade(bB, slip(T(13), T(15), 6, 3, (await marketSnapshot()).market[5].high!))).ok).toBe(true);
    await C.closeTrading(org);
    await C.computePrices(org);
    await C.publishPrices(org);
    const snap = await marketSnapshot();
    expect(snap.finished).toBe(true);
    expect((await submitTrade(bA, slip(T(2), T(1), 1, 1, "1300"))).code).toBe("CLOSED");
  });

  it("ranks teams by value at the final prices, recomputed independently from the raw tables", async () => {
    const snap = await marketSnapshot();
    const lb = await leaderboard(sql, snap.livePrices);
    const finals = await sql`select asset_id, coalesce(confirmed_next, suggested_next) as p, a.units_per_lot from phase_assets pa join assets a on a.id = pa.asset_id where phase = 3`;
    const per = new Map(finals.map((f) => [f.asset_id, lotPrice(D(f.p), D(f.units_per_lot))]));
    const teams = await sql`select id, cash from teams`;
    const hold = await sql`select team_id, asset_id, lots from holdings`;
    const values = teams.map((t) => ({
      id: t.id,
      v: hold.filter((h) => h.team_id === t.id).reduce((acc, h) => acc.add(per.get(h.asset_id)!.mul(h.lots)), D(t.cash)),
    }));
    for (const row of lb) expect(row.value).toBe(values.find((v) => v.id === row.teamId)!.v.toFixed(2));
    for (let i = 1; i < lb.length; i++) expect(D(lb[i - 1].value).gte(lb[i].value)).toBe(true);
    expect(lb.every((r) => r.final === r.value)).toBe(true);
  });

  it("breaks a tie in value by the value after Phase 2, and records the organisers' decision on a tie the rule cannot break", async () => {
    const snap = await marketSnapshot();
    await sql
      .begin(async (tx) => {
        const lb0 = await leaderboard(tx, snap.livePrices);
        const [a, b] = [lb0[2], lb0[5]];
        // give team b exactly team a's value now
        await tx`update teams set cash = cash + ${D(a.value).sub(b.value).toFixed(2)} where id = ${b.teamId}`;
        const lb = await leaderboard(tx, snap.livePrices);
        const ra = lb.find((r) => r.teamId === a.teamId)!, rb = lb.find((r) => r.teamId === b.teamId)!;
        expect(ra.value).toBe(rb.value);
        const higher = D(ra.after2!).gt(rb.after2!) ? ra : rb;
        const lower = higher === ra ? rb : ra;
        expect(D(ra.after2!).eq(rb.after2!)).toBe(false);
        expect(higher.rank).toBe(lower.rank - 1);
        expect(ra.tied || rb.tied).toBe(false);
        throw new Error("roll back");
      })
      .catch((e) => expect(String(e)).toContain("roll back"));
    await C.setTieOrder(org, [T(3), T(5)]);
    expect((await adminCore()).settings.tieOrder).toEqual([T(3), T(5)]);
    await C.setTieOrder(org, [T(7), T(3)]);
    expect((await adminCore()).settings.tieOrder).toEqual([T(5), T(7), T(3)]);
    await expect(C.setTieOrder(org, [T(3)])).rejects.toThrow("at least 2");
    await C.setTieOrder(org, []);
    expect((await adminCore()).settings.tieOrder).toEqual([]);
  });

  it("shows each team how every phase changed its portfolio, adding up to the final value", async () => {
    const snap = await marketSnapshot();
    const lb = await leaderboard(sql, snap.livePrices);
    for (const row of lb) {
      const tv = await teamView(row.teamId);
      const res = [...tv.phaseResults].sort((a, b) => a.phase - b.phase);
      expect(res.map((r) => r.phase)).toEqual([1, 2, 3]);
      for (const r of res) {
        // the assets add up to the total, and the total is end value minus start value
        const sum = r.assets.reduce((acc, a) => acc.add(a.profit), D(0));
        expect(sum.toFixed(2)).toBe(r.change);
        expect(D(r.endValue).sub(r.startValue).toFixed(2)).toBe(r.change);
        // lots at the end = lots at the start + bought - sold
        for (const a of r.assets) expect(a.endLots).toBe(a.startLots + a.lotsBought - a.lotsSold);
      }
      // each phase ends where the next one starts, and the last one ends at the final ranking value
      expect(res[0].startValue).toBe(D(1000000).toFixed(2));
      expect(res[0].endValue).toBe(res[1].startValue);
      expect(res[1].endValue).toBe(res[2].startValue);
      expect(res[2].endValue).toBe(row.value);
      // the published opening prices are the ones shown
      const p2 = await sql`select asset_id, opening from phase_assets where phase = 2 order by asset_id`;
      expect(res[0].assets.map((a) => a.nextPrice)).toEqual(p2.map((p) => D(p.opening).toFixed(2)));
      // Phase 2 had a black swan: it is named and its impact is shown on the stocks only
      expect(res[1].swanName).not.toBeNull();
      expect(res[1].assets.filter((a) => a.swanImpact !== null && Number(a.swanImpact) !== 0).map((a) => a.assetId)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
      expect(res[0].swanName).toBeNull();
    }
  });

  it("shows the average buying price, weighted by cost, from the starting card and the team's own trades", async () => {
    const assets = await sql`select id, phase1_opening, units_per_lot from assets order by id`;
    for (const team of [1, 7, 13, 15]) {
      const tv = await teamView(T(team));
      const [first] = await sql`select lots from phase_positions where team_id = ${T(team)} and phase = 1 and stage = 'start'`;
      const trades = await sql`select * from trades where (buyer_id = ${T(team)} or seller_id = ${T(team)}) and status = 'executed' order by seq`;
      for (const a of assets) {
        let lots = Number(first.lots[a.id] ?? 0);
        let cost = lotPrice(D(a.phase1_opening), D(a.units_per_lot)).mul(lots);
        for (const t of trades.filter((x) => x.asset_id === a.id)) {
          if (t.buyer_id === T(team)) (cost = cost.add(t.value)), (lots += t.lots);
          else {
            const avg = cost.div(lots);
            lots -= t.lots;
            cost = lots > 0 ? avg.mul(lots) : D(0);
          }
        }
        const h = tv.holdings.find((x) => x.assetId === a.id)!;
        expect(h.lots).toBe(lots);
        if (lots === 0) expect(h.avgPrice).toBeNull();
        else {
          expect(h.avgPrice).toBe(cost.div(D(a.units_per_lot).mul(lots)).toFixed(2));
          expect(D(h.value).sub(cost).toFixed(2)).toBe(h.unrealised);
          if (!trades.some((x) => x.asset_id === a.id)) expect(h.avgPrice).toBe(D(a.phase1_opening).toFixed(2));
        }
      }
    }
  });

  it("never shows confidential news data or other teams' holdings to a team, broker or the board", async () => {
    const effects = await sql`select real_event, explanation, effect from news_effects`;
    const views = [JSON.stringify(await teamView(T(1))), JSON.stringify(await boardView()), JSON.stringify(await brokerView("A"))];
    for (const v of views) {
      for (const e of effects) {
        if (e.real_event.length > 20) expect(v.includes(e.real_event)).toBe(false);
        if (e.explanation.length > 20) expect(v.includes(e.explanation)).toBe(false);
      }
      expect(v).not.toMatch(/news_effect|newsEffect|real_event|loginCode|login_code/);
    }
    const tv = await teamView(T(1));
    expect(Object.keys(tv.leaderboard?.[0] ?? {})).toEqual(["rank", "tied", "name", "value", "profit", "change"]);
    expect(tv.history.every((h) => h.counterparty !== null)).toBe(true);
  });

  it("keeps every action in the audit log", async () => {
    const rows = await sql`select action from audit_log`;
    const acts = new Set(rows.map((r) => r.action));
    for (const a of ["competition.started", "news.released", "trade.executed", "trade.rejected", "price.corrected", "black_swan.armed", "black_swan.fired", "phase.prices_computed", "phase.completed", "competition.finished"])
      expect(acts.has(a), a).toBe(true);
  });
});

describe("reset after a practice run", () => {
  it("lets the organiser edit the black swan wording after firing but not its impacts", async () => {
    await C.saveBlackSwanSetup(org, 3, { readAloud: "Edited card text" });
    const [b] = await sql`select read_aloud from black_swans where phase = 3`;
    expect(b.read_aloud).toBe("Edited card text");
    await expect(C.saveBlackSwanSetup(org, 3, { impacts: { "1": "0.07" } })).rejects.toThrow(/impacts are locked/);
  });

  it("clears the run, signs teams out, gives new passwords and puts back the original set-up", async () => {
    const before = await sql`select id, login_code from teams order by id`;
    const login = await teamLogin("Team 05", codes["Team 05"], "10.0.0.9");
    expect(login.ok).toBe(true);
    await C.saveNewsEffect(org, 1, 1, { explanation: "Edited note" });
    await expect(C.resetCompetition(org, "reset")).rejects.toThrow(/Type RESET/);
    await C.resetCompetition(org, "RESET", { newPasswords: true, restoreOriginal: true });
    for (const t of ["trades", "rejected_slips", "price_corrections", "phase_positions", "phase_assets", "holdings"])
      expect((await sql.unsafe(`select count(*)::int as n from ${t}`))[0].n, t).toBe(0);
    const [st] = await sql`select competition_status, current_phase from app_settings`;
    expect([st.competition_status, st.current_phase]).toEqual(["setup", 1]);
    expect((await sql`select distinct status from phases`).map((r) => r.status)).toEqual(["not_started"]);
    expect((await sql`select distinct status from black_swans`).map((r) => r.status)).toEqual(["not_fired"]);
    expect((await sql`select count(*)::int as n from news_items where status <> 'draft'`)[0].n).toBe(0);
    const [rel] = await sql`select effect, explanation from news_effects where phase = 1 and asset_id = 1`;
    expect(D(rel.effect).toFixed(4)).toBe("0.0228");
    expect(rel.explanation).not.toBe("Edited note");
    const [b3] = await sql`select read_aloud from black_swans where phase = 3`;
    expect(b3.read_aloud).not.toBe("Edited card text");
    if (login.ok) expect(await resolveSession(login.token)).toBeNull();
    const after = await sql`select id, login_code from teams order by id`;
    const old = new Set(before.map((r) => r.login_code));
    expect(after.every((r) => /^[A-Z]\d\d$/.test(r.login_code) && !old.has(r.login_code))).toBe(true);
    expect((await sql`select count(*)::int as n from audit_log where action = 'competition.reset'`)[0].n).toBe(1);
  });

  it("runs the real competition from a clean start", async () => {
    await C.startCompetition(org);
    const lb = await leaderboard(sql, (await marketSnapshot()).livePrices);
    expect(lb.every((r) => r.value === "1000000.00")).toBe(true);
    await C.releaseNews(org);
    await C.startTrading(org);
    const r = await submitTrade(bA, slip(T(2), T(1), 1, 3, "1311"));
    expect(r.ticket).toBe("A1-001");
  });

  it("adds a team during the competition from a free portfolio card without moving the position limits", async () => {
    const limitsBefore = (await brokerView(null)).assets.map((a) => a.positionLimit);
    await expect(C.saveTeam(org, { name: "Late Joiners" })).rejects.toThrow(/free portfolio card/);
    await expect(C.saveTeam(org, { name: "Late Joiners", portfolioNo: 3 })).rejects.toThrow(/already assigned/);
    const card = (await C.addPortfolio(org, 1)) as { portfolioNo: number };
    expect(card.portfolioNo).toBe(16);
    await expect(C.savePortfolio(org, 1, { cash: "1" })).rejects.toThrow(/in play/);
    const empty = (await C.addPortfolio(org, null)) as { portfolioNo: number };
    await expect(C.saveTeam(org, { name: "Empty Hands", portfolioNo: empty.portfolioNo })).rejects.toThrow(/is empty/);
    await C.deletePortfolio(org, empty.portfolioNo);
    await C.savePortfolio(org, 16, { cash: "295723.70" });
    const added = (await C.saveTeam(org, { name: "Late Joiners", portfolioNo: 16 })) as { id: number; message: string };
    expect(added.message).toMatch(/joins Phase 1 now with Portfolio 16/);
    const tv = await teamView(added.id);
    expect(tv.overview.value).toBe("1000000.00");
    expect(tv.overview.startValue).toBe("1000000.00");
    expect(tv.holdings.map((h) => h.lots)).toEqual([120, 106, 71, 0, 0, 0, 0, 8, 0, 10]);
    expect((await brokerView(null)).assets.map((a) => a.positionLimit)).toEqual(limitsBefore);
    expect((await brokerView("A")).teams.some((t) => t.name === "Late Joiners")).toBe(true);
    const r = await submitTrade(bA, slip(T(2), added.id, 1, 5, "1311"));
    expect(r.ok).toBe(true);
    // a team with trades cannot be deleted: the other team's record depends on it
    await expect(C.deleteTeam(org, added.id)).rejects.toThrow(/has 1 registered trade/);
  });

  it("deletes a team with no trades during the competition and frees its card", async () => {
    const limitsBefore = (await brokerView(null)).assets.map((a) => a.positionLimit);
    await C.addPortfolio(org, 2);
    const t = (await C.saveTeam(org, { name: "No Shows", portfolioNo: 17 })) as { id: number };
    const del = (await C.deleteTeam(org, t.id)) as { message: string };
    expect(del.message).toMatch(/left the market/);
    expect((await sql`select count(*)::int as n from teams where id = ${t.id}`)[0].n).toBe(0);
    expect((await brokerView(null)).assets.map((a) => a.positionLimit)).toEqual(limitsBefore);
    await C.deletePortfolio(org, 17);
    expect((await sql`select count(*)::int as n from portfolios`)[0].n).toBe(16);
  });

  it("removes a team that has traded: no slips, no login, out of the ranking, trades kept", async () => {
    const [late] = await sql`select id from teams where name = 'Late Joiners'`;
    await C.saveTeam(org, { id: late.id, name: "Late Joiners", active: false });
    const r = await submitTrade(bA, slip(late.id, T(1), 1, 1, "1311"));
    expect(r.code).toBe("BUYER_UNKNOWN");
    const code = (await sql`select login_code from teams where id = ${late.id}`)[0].login_code;
    const login = await teamLogin("Late Joiners", code, "10.0.0.20");
    expect(login.ok).toBe(false);
    await C.updateSettings(org, { leaderboardVisible: true });
    const board = await boardView();
    expect(board.leaderboard!.some((x) => x.name === "Late Joiners")).toBe(false);
    expect(board.leaderboard!.length).toBe(15);
    // every card is worth exactly the same and most teams have not traded yet, so under the tie rule all 15 share rank 1
    expect(board.leaderboard!.map((x) => x.rank)).toEqual(Array.from({ length: 15 }, () => 1));
    expect(board.leaderboard!.every((x) => x.tied)).toBe(true);
    const lb = await leaderboard(sql, (await marketSnapshot()).livePrices);
    expect(lb.find((x) => x.name === "Late Joiners")!.rank).toBe(0);
    expect((await teamView(T(2))).history.some((h) => h.counterparty === "Late Joiners")).toBe(true);
    // the phase still closes and checks out with the added and removed teams
    await C.pauseTrading(org);
    await C.closeTrading(org);
    await C.computePrices(org);
  });

  it("a reset clears the frozen limits, and teams can be added and deleted again in set-up", async () => {
    await C.resetCompetition(org, "RESET", { newPasswords: false });
    const [{ n }] = await sql`select count(*)::int as n from assets where start_total_lots is not null`;
    expect(n).toBe(0);
    const [late] = await sql`select id from teams where name = 'Late Joiners'`;
    await C.deleteTeam(org, late.id);
    const lim = (await brokerView(null)).assets.map((a) => a.positionLimit);
    expect(lim).toEqual([270, 323, 207, 203, 87, 125, 21, 23, 45, 24]);
  });
});
