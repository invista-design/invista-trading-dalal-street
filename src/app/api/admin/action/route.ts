import * as C from "@/server/control";
import { body, handle } from "@/server/http";
import { UserError } from "@/server/market";
import { applyNewsPreset, NewsPreset } from "@/server/seed";
import { correctPrice } from "@/server/trading";
import { sql } from "@/server/db";
import { audit, bumpVersion, loadSettings, lockMarket } from "@/server/market";
import { pushChange } from "@/server/realtime";
import type { Actor } from "@/server/auth";

export const dynamic = "force-dynamic";

type B = Record<string, unknown> & { action: string };

async function loadPreset(actor: Actor, preset: NewsPreset) {
  let version = 0;
  await sql.begin(async (tx) => {
    await lockMarket(tx);
    const s = await loadSettings(tx);
    if (s.competitionStatus !== "setup") throw new UserError("News presets can only be loaded before the competition starts");
    await applyNewsPreset(tx, preset);
    await audit(tx, actor, "news.preset_loaded", "news", null, null, { preset });
    version = await bumpVersion(tx);
  });
  await pushChange(version, "news");
  return { ok: true, message: preset === "news_pack" ? "News Pack loaded" : "Workbook News sheet loaded" };
}

export const POST = handle(["organiser"], async (actor, req) => {
  const b = await body<B>(req);
  const n = (k: string) => Number(b[k]);
  const s = (k: string) => (b[k] === undefined || b[k] === null ? "" : String(b[k]));
  switch (b.action) {
    case "startCompetition": return C.startCompetition(actor);
    case "resetCompetition": return C.resetCompetition(actor, s("confirm"), { newPasswords: !!b.newPasswords, restoreOriginal: !!b.restoreOriginal });
    case "lockTransactions": return C.setTradingLocked(actor, !!b.locked);
    case "releaseNews": return C.releaseNews(actor);
    case "startTrading": return C.startTrading(actor);
    case "pauseTrading": return C.pauseTrading(actor);
    case "resumeTrading": return C.resumeTrading(actor);
    case "extendPhase": return C.extendPhase(actor, n("minutes"));
    case "closeTrading": return C.closeTrading(actor);
    case "reopenTrading": return C.reopenTrading(actor);
    case "computePrices": return C.computePrices(actor);
    case "setConfirmedPrice": return C.setConfirmedPrice(actor, n("assetId"), b.price === null ? null : s("price"));
    case "publishPrices": return C.publishPrices(actor);
    case "armBlackSwan": return C.armBlackSwan(actor);
    case "standDownBlackSwan": return C.standDownBlackSwan(actor);
    case "fireBlackSwan": return C.fireBlackSwan(actor);
    case "resetBlackSwan": return C.resetBlackSwan(actor, s("reason"));
    case "saveBlackSwan": return C.saveBlackSwanSetup(actor, n("phase"), b as never);
    case "updateSettings": return C.updateSettings(actor, (b.settings ?? {}) as Record<string, unknown>);
    case "updateAsset": return C.updateAsset(actor, n("assetId"), (b.fields ?? {}) as Record<string, unknown>);
    case "saveNewsEffect": return C.saveNewsEffect(actor, n("phase"), n("assetId"), (b.fields ?? {}) as Record<string, unknown>);
    case "saveNewsItem": return C.saveNewsItem(actor, b.item as never);
    case "deleteNewsItem": return C.deleteNewsItem(actor, n("id"));
    case "setNewsDocument": return C.setNewsDocument(actor, n("id"), b.published === null ? null : !!b.published);
    case "loadNewsPreset": return loadPreset(actor!, s("preset") === "workbook" ? "workbook" : "news_pack");
    case "saveTeam": return C.saveTeam(actor, b.team as never);
    case "deleteTeam": return C.deleteTeam(actor, n("id"));
    case "resetTeamCode": return C.resetTeamCode(actor, n("id"));
    case "savePortfolio": return C.savePortfolio(actor, n("portfolioNo"), b as never);
    case "addPortfolio": return C.addPortfolio(actor, b.copyFrom ? n("copyFrom") : null);
    case "deletePortfolio": return C.deletePortfolio(actor, n("portfolioNo"));
    case "saveStaff": return C.saveStaff(actor, b.user as never);
    case "setTieOrder": return C.setTieOrder(actor, b.teamIds);
    case "saveRulebook": return C.saveRulebook(actor, s("title"), s("body"));
    case "restoreRulebook": return C.restoreRulebook(actor);
    case "saveProfile": return C.saveProfile(actor, n("assetId"), (b.fields ?? {}) as Record<string, unknown>);
    case "restoreProfile": return C.restoreProfile(actor, n("assetId"));
    case "correctPrice": return correctPrice(actor!, n("assetId"), s("price"), s("reason"));
    default: throw new UserError("Unknown action");
  }
});
