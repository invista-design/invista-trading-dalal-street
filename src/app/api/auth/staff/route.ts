import { staffLogin } from "@/server/auth";
import { body, clientIp, handle, setSessionCookie } from "@/server/http";
import { UserError } from "@/server/market";

export const dynamic = "force-dynamic";

export const POST = handle("public", async (_a, req) => {
  const b = await body<{ username?: string; password?: string }>(req);
  if (!b.username || !b.password) throw new UserError("Enter the username and the password");
  const r = await staffLogin(b.username, b.password, await clientIp());
  if (!r.ok) throw new UserError(r.error, "LOGIN", 401);
  await setSessionCookie(r.token);
  return { ok: true, kind: r.actor.kind, name: r.actor.name };
});
