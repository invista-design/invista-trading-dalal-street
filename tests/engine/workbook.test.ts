/**
 * Proves that the website engine gives the same results as Round2_Model.xlsx.
 * The fixtures were made by typing the same slips into copies of the workbook and recalculating them in
 * LibreOffice (tests/workbook/make_scenarios.py, recalc.py and extract.py).
 */
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { D, Dec, r2, ZERO } from "@/lib/engine/decimal";
import { lotPrice, portfolioValue, positionLimits, rankTeams, runPhase, fairnessCheck } from "@/lib/engine/engine";
import type { AssetDef, DeskCode, Positions, RejectCode, RuleSettings, Slip } from "@/lib/engine/types";
import { ASSETS, PORTFOLIOS, REAL_NAMES } from "@/data/finals";

const FIX = path.join(__dirname, "../workbook/fixtures");
const extract = JSON.parse(fs.readFileSync(path.join(__dirname, "../../src/data/workbook_extract.json"), "utf8"));
// The workbook names the real companies; the website uses the game names of the Finals content pack
const workbookName = (a: (typeof ASSETS)[number]) => REAL_NAMES[a.id]?.name ?? a.name;
const assets: AssetDef[] = ASSETS.map((a) => ({ id: a.id, name: workbookName(a), desk: a.desk, unitsPerLot: D(a.unitsPerLot) }));
const assetByName = new Map(ASSETS.map((a) => [workbookName(a), a.id]));

const CODE_OF = (check: string): string => {
  if (check === "OK") return "OK";
  if (check === "CANCELLED") return "CANCELLED";
  const t = check.replace("REJECTED: ", "");
  const rules: [RegExp, RejectCode][] = [
    [/^slip incomplete/, "INCOMPLETE"],
    [/^buyer team is not/, "BUYER_UNKNOWN"],
    [/^seller team is not/, "SELLER_UNKNOWN"],
    [/^buyer and seller are the same/, "SAME_TEAM"],
    [/^asset is not on the list/, "ASSET_UNKNOWN"],
    [/ is traded at /, "WRONG_DESK"],
    [/^quantity/, "QUANTITY"],
    [/^price must be/, "PRICE_ZERO"],
    [/^price can have/, "PRICE_DECIMALS"],
    [/^price outside the circuit/, "CIRCUIT"],
    [/^seller holds only/, "SELLER_LOTS"],
    [/^buyer has only/, "BUYER_CASH"],
    [/^position limit/, "POSITION_LIMIT"],
  ];
  for (const [re, code] of rules) if (re.test(t)) return code;
  throw new Error("Unknown workbook message: " + check);
};

const money = (x: string | number | null) => (x === null ? null : r2(D(String(x))).toFixed(2));
const decMoney = (x: Dec | null) => (x === null ? null : r2(x).toFixed(2));

function startPositions(): Positions {
  const p: Positions = new Map();
  for (const pf of PORTFOLIOS) {
    const lots: Record<number, number> = {};
    pf.lots.forEach((l, i) => (lots[i + 1] = l));
    p.set(pf.portfolioNo, { cash: D(pf.cash), lots });
  }
  return p;
}

const scenarios = fs.readdirSync(FIX).filter((f) => f.endsWith(".scenario.json"));

describe.each(scenarios)("workbook scenario %s", (file) => {
  const sc = JSON.parse(fs.readFileSync(path.join(FIX, file), "utf8"));
  const exp = JSON.parse(fs.readFileSync(path.join(FIX, file.replace(".scenario.json", ".expected.json")), "utf8"));
  const names: string[] = sc.names;
  const teamId = (n: string) => {
    const i = names.findIndex((x) => x.toLowerCase() === String(n).toLowerCase());
    return i < 0 ? null : i + 1;
  };
  const settings: RuleSettings = {
    circuitPct: D(sc.settings.circuit),
    circuitBase: sc.settings.base,
    newsWeight: D(sc.settings.wn),
    tradingWeight: D(sc.settings.wt),
    minPriceSettingValue: D(sc.settings.minv),
    positionLimitPct: D(sc.settings.limit),
  };
  const start0 = startPositions();
  const limits = positionLimits(start0, assets, settings.positionLimitPct);
  const active = new Set(PORTFOLIOS.map((p) => p.portfolioNo));

  // run the 3 phases in a chain, as the workbook does
  let start = start0;
  let opening: Record<number, Dec> = Object.fromEntries(ASSETS.map((a) => [a.id, D(a.phase1Opening)]));
  const out: Record<string, ReturnType<typeof runPhase> & { used: Record<number, Dec>; opening: Record<number, Dec> }> = {};
  for (const ph of ["1", "2", "3"]) {
    const P = sc.phases[ph];
    const slips: Slip[] = [];
    for (const desk of ["A", "B", "C"] as DeskCode[]) {
      P.desks[desk].forEach((r: { buyer: string; seller: string; asset: string; qty: number; price: string; cancel: boolean }, i: number) =>
        slips.push({
          key: `${ph}-${desk}-${i + 1}`,
          desk,
          ticket: i + 1,
          buyerId: teamId(r.buyer),
          sellerId: teamId(r.seller),
          assetId: assetByName.get(r.asset) ?? null,
          lots: D(String(r.qty)),
          price: D(String(Number(r.price))),
          cancelled: r.cancel,
        }),
      );
    }
    const news = Object.fromEntries(extract.workbookNews[ph].map((n: { asset: number; effect: string }) => [n.asset, D(n.effect)]));
    const impacts = P.impacts ? Object.fromEntries(P.impacts.map((x: string, i: number) => [i + 1, D(x)])) : {};
    const res = runPhase({
      phase: Number(ph),
      assets,
      settings,
      opening,
      newsEffect: news,
      blackSwan: P.cutoff ? { fired: true, impacts, cutoff: P.cutoff } : null,
      positionLimit: limits,
      activeTeams: active,
      start,
      slips,
      cashScope: "desk",
    });
    const used: Record<number, Dec> = {};
    for (const a of res.assets) used[a.assetId] = P.overrides[String(a.assetId)] ? D(P.overrides[String(a.assetId)]) : a.suggestedNext;
    out[ph] = { ...res, used, opening };
    start = res.end;
    opening = used;
  }

  it.each(["1", "2", "3"])("phase %s: every slip gets the same status, value, band and price effect", (ph) => {
    const res = out[ph];
    let i = 0;
    for (const desk of ["A", "B", "C"]) {
      for (const w of exp.slips[ph][desk]) {
        const e = res.slips.find((s) => s.key === `${ph}-${desk}-${exp.slips[ph][desk].indexOf(w) + 1}`)!;
        const tag = `${ph}-${desk}-${exp.slips[ph][desk].indexOf(w) + 1}`;
        expect(e.status === "OK" ? "OK" : e.status === "CANCELLED" ? "CANCELLED" : e.code, tag).toBe(CODE_OF(w.check));
        expect(e.afterBlackSwan ? 1 : 0, tag + " after black swan").toBe(w.after);
        if (w.base !== null && w.base !== "" && e.circuitBase) {
          expect(decMoney(e.circuitBase), tag + " base").toBe(money(w.base));
          expect(decMoney(e.low), tag + " low").toBe(money(w.low));
          expect(decMoney(e.high), tag + " high").toBe(money(w.high));
        }
        if (w.check === "OK") {
          expect(decMoney(e.value), tag + " value").toBe(money(w.value));
          expect(e.setsPrice ? 1 : 0, tag + " sets price").toBe(w.sets);
        }
        i++;
      }
    }
    expect(i).toBeGreaterThan(100);
  });

  it.each(["1", "2", "3"])("phase %s: Phase Prices sheet matches for all 10 assets", (ph) => {
    const res = out[ph];
    exp.phasePrices[ph].forEach((w: Record<string, string | number | null>, idx: number) => {
      const a = res.assets[idx];
      const tag = `phase ${ph} asset ${idx + 1}`;
      expect(decMoney(a.opening), tag + " opening").toBe(money(w.opening as string));
      expect(a.impact.toNumber(), tag + " impact").toBeCloseTo(Number(w.impact), 12);
      expect(decMoney(a.reference), tag + " reference").toBe(money(w.reference as string));
      expect(a.validTrades, tag + " valid trades").toBe(w.validTrades);
      expect(a.lotsTraded, tag + " lots traded").toBe(w.lotsTraded);
      expect(a.priceSettingTrades, tag + " price-setting trades").toBe(w.priceSetting);
      expect(decMoney(a.lastTraded), tag + " last traded").toBe(money(w.lastTraded as string));
      expect(a.tradingMove.toNumber(), tag + " trading move").toBeCloseTo(Number(w.move), 12);
      expect(decMoney(a.newsPrice), tag + " news price").toBe(money(w.newsPrice as string));
      expect(decMoney(a.suggestedNext), tag + " suggested next opening").toBe(money(w.suggested as string));
      expect(decMoney(res.used[a.assetId]), tag + " next opening used").toBe(money(w.used as string));
    });
  });

  it.each(["1", "2", "3"])("phase %s: every team's lots and cash at the end of the phase match", (ph) => {
    exp.positions[ph].forEach((w: { lots: number[]; cash: number }, t: number) => {
      const p = out[ph].end.get(t + 1)!;
      expect(ASSETS.map((a) => p.lots[a.id]), `team ${t + 1} lots`).toEqual(w.lots);
      expect(decMoney(p.cash), `team ${t + 1} cash`).toBe(money(w.cash));
    });
  });

  it("leaderboard values and ranks match", () => {
    const val = (ph: string, prices: Record<number, Dec>, team: number) => portfolioValue(out[ph].end.get(team)!, assets, prices).value;
    const startVals = PORTFOLIOS.map((p) => portfolioValue(start0.get(p.portfolioNo)!, assets, out["1"].opening).value);
    const finals = PORTFOLIOS.map((p) => ({ portfolioNo: p.portfolioNo, value: val("3", out["3"].used, p.portfolioNo) }));
    exp.leaderboard.forEach((w: Record<string, number | string>, t: number) => {
      expect(decMoney(startVals[t]), `start ${t + 1}`).toBe(money(w.start));
      expect(decMoney(val("1", out["2"].opening, t + 1)), `after 1 ${t + 1}`).toBe(money(w.after1));
      expect(decMoney(val("2", out["3"].opening, t + 1)), `after 2 ${t + 1}`).toBe(money(w.after2));
      expect(decMoney(finals[t].value), `final ${t + 1}`).toBe(money(w.final));
    });
    const ranked = rankTeams(finals);
    exp.leaderboard.forEach((w: { rank: number }, t: number) => {
      expect(ranked.find((r) => r.portfolioNo === t + 1)!.rank, `rank ${t + 1}`).toBe(w.rank);
    });
    // per lot prices are rounded as Positions row 106
    expect(lotPrice(D("143234.15"), D("0.1")).toFixed(2)).toBe("14323.42");
  });

  it("fairness check matches", () => {
    const impacts: Record<number, Record<number, Dec>> = {};
    for (const ph of [1, 2, 3]) {
      const P = sc.phases[String(ph)];
      const list: string[] = P.impacts ?? extract.blackSwans[String(ph)].impacts;
      impacts[ph] = Object.fromEntries(list.map((x: string, i: number) => [i + 1, D(x)]));
    }
    const news: Record<number, Record<number, Dec>> = {};
    for (const ph of [1, 2, 3])
      news[ph] = Object.fromEntries(extract.workbookNews[ph].map((n: { asset: number; effect: string }) => [n.asset, D(n.effect)]));
    const f = fairnessCheck({
      assets,
      phase1Opening: out["1"].opening,
      impacts,
      news,
      newsWeight: settings.newsWeight,
      start: start0,
      baseValue: D(1000000),
    });
    exp.fairness.prices.forEach((row: (string | number)[], a: number) =>
      row.forEach((p, k) => expect(decMoney(f.prices[k][a + 1]), `fairness price asset ${a + 1} step ${k}`).toBe(money(p))),
    );
    exp.fairness.gaps.forEach((g: string, k: number) => expect(decMoney(f.gaps[k].gap), `gap ${k}`).toBe(money(g)));
  });
});

describe("rules stated by the organiser", () => {
  it("position limits equal 35% of all lots, rounded down, as printed on the cards", () => {
    const lim = positionLimits(startPositions(), assets, D("0.35"));
    expect(ASSETS.map((a) => lim[a.id])).toEqual([270, 323, 207, 203, 87, 125, 21, 23, 45, 24]);
  });
  it("every starting portfolio is worth exactly ₹10,00,000.00 at the Phase 1 opening", () => {
    const open = Object.fromEntries(ASSETS.map((a) => [a.id, D(a.phase1Opening)]));
    for (const [, p] of startPositions()) expect(portfolioValue(p, assets, open).value.toFixed(2)).toBe("1000000.00");
    expect(ZERO.toFixed(0)).toBe("0");
  });
});
