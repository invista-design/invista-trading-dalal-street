import { endSession } from "@/server/auth";
import { clearSessionCookie, handle } from "@/server/http";

export const dynamic = "force-dynamic";

export const POST = handle("public", async () => {
  await endSession(await clearSessionCookie());
  return { ok: true };
});
