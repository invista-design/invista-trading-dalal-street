import { handle } from "@/server/http";
import { adminAudit, adminContent, adminCore, adminSetup, adminTrades, teamView } from "@/server/views";

export const dynamic = "force-dynamic";

export const GET = handle(["organiser"], async (_a, req) => {
  const u = new URL(req.url);
  const part = u.searchParams.get("part") ?? "core";
  if (part === "trades") {
    const p = u.searchParams.get("phase");
    return adminTrades(p ? Number(p) : null);
  }
  if (part === "setup") return adminSetup();
  if (part === "content") return adminContent();
  if (part === "team") return teamView(Number(u.searchParams.get("id")));
  if (part === "audit") return adminAudit(Number(u.searchParams.get("limit") ?? 300));
  return adminCore();
});
