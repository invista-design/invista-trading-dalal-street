import "server-only";
import { cookies, headers } from "next/headers";
import { NextResponse } from "next/server";
import { Actor, resolveSession } from "./auth";
import { UserError } from "./market";
import { ensureSchema } from "./migrate";

export const SESSION_COOKIE = "mm_session";

export async function currentActor(): Promise<Actor | null> {
  const c = await cookies();
  return resolveSession(c.get(SESSION_COOKIE)?.value);
}

export async function clientIp(): Promise<string> {
  const h = await headers();
  return (h.get("x-forwarded-for") ?? "").split(",")[0].trim() || h.get("x-real-ip") || "local";
}

export async function setSessionCookie(token: string) {
  const c = await cookies();
  c.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 14,
  });
}

export async function clearSessionCookie() {
  const c = await cookies();
  const token = c.get(SESSION_COOKIE)?.value;
  c.delete(SESSION_COOKIE);
  return token;
}

const NO_STORE = { "Cache-Control": "no-store" };

export function ok(data: unknown, status = 200) {
  return NextResponse.json(data, { status, headers: NO_STORE });
}

export function fail(e: unknown) {
  if (e instanceof UserError) return NextResponse.json({ ok: false, code: e.code, message: e.message, details: e.details }, { status: e.status, headers: NO_STORE });
  console.error(e);
  return NextResponse.json({ ok: false, code: "SERVER", message: "Something went wrong on the server. Try again; if it repeats, tell the organiser." }, { status: 500, headers: NO_STORE });
}

/** Wraps a handler: resolves the login, checks the role and turns errors into clean JSON. */
export function handle(roles: Actor["kind"][] | "public", fn: (actor: Actor | null, req: Request) => Promise<unknown>) {
  return async (req: Request) => {
    try {
      if (!req.url.includes("/api/setup")) await ensureSchema();
      const actor = await currentActor();
      if (roles !== "public" && (!actor || !roles.includes(actor.kind))) {
        return NextResponse.json({ ok: false, code: "UNAUTHORISED", message: "Please sign in again" }, { status: 401, headers: NO_STORE });
      }
      // a page that changes data must be called from this site (simple cross-site request check)
      if (req.method !== "GET") {
        const origin = req.headers.get("origin");
        const host = req.headers.get("host");
        if (origin && host && new URL(origin).host !== host) return NextResponse.json({ ok: false, message: "Cross-site request refused" }, { status: 403 });
      }
      const data = await fn(actor, req);
      return data instanceof Response ? data : ok(data);
    } catch (e) {
      return fail(e);
    }
  };
}

export async function body<T = Record<string, unknown>>(req: Request): Promise<T> {
  try {
    return (await req.json()) as T;
  } catch {
    throw new UserError("Request body must be JSON");
  }
}
