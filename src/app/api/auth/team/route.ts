import { teamLogin } from "@/server/auth";
import { body, clientIp, handle, setSessionCookie } from "@/server/http";
import { UserError } from "@/server/market";

export const dynamic = "force-dynamic";

export const POST = handle("public", async (_a, req) => {
  const b = await body<{ name?: string; code?: string }>(req);
  if (!b.name || !b.code) throw new UserError("Enter the team name and the password");
  const r = await teamLogin(b.name, b.code, await clientIp());
  if (!r.ok) throw new UserError(r.error, "LOGIN", 401);
  await setSessionCookie(r.token);
  return { ok: true, kind: r.actor.kind, name: r.actor.name };
});
