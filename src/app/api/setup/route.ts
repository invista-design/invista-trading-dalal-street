import { body, handle } from "@/server/http";
import { runSetup, setupStatus } from "@/server/setup";

export const dynamic = "force-dynamic";

export const GET = handle("public", async () => setupStatus());

export const POST = handle("public", async (_a, req) => {
  const b = await body<{ setupKey: string; organiserUsername: string; organiserPassword: string; brokerPassword?: string }>(req);
  const r = await runSetup(b);
  return { ok: true, ...r };
});
