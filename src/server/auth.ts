import "server-only";
import crypto from "node:crypto";
import { sql } from "./db";

export type Actor =
  | { kind: "organiser"; userId: number; name: string }
  | { kind: "broker"; userId: number; name: string; desk: "A" | "B" | "C" }
  | { kind: "team"; teamId: number; name: string };

export const SESSION_HOURS = 14;
export const TEAM_LOCK_AFTER = 5; // failed attempts on 1 team
export const TEAM_LOCK_MINUTES = 5;
export const IP_LIMIT = 25; // failed attempts from 1 address in 10 minutes

/* ---------------- passwords ---------------- */

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(password, salt, 64, { N: 16384, r: 8, p: 1 });
  return `scrypt$16384$${salt.toString("base64")}$${hash.toString("base64")}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [alg, n, saltB64, hashB64] = stored.split("$");
  if (alg !== "scrypt") return false;
  const expected = Buffer.from(hashB64, "base64");
  const got = crypto.scryptSync(password, Buffer.from(saltB64, "base64"), expected.length, { N: Number(n), r: 8, p: 1 });
  return crypto.timingSafeEqual(expected, got);
}

/* ---------------- team codes ---------------- */

/** 1 letter followed by 2 digits, for example A27. The letter is not case-sensitive. */
export const TEAM_CODE_RE = /^[A-Za-z][0-9]{2}$/;

export function normaliseCode(code: string): string {
  return code.trim().toUpperCase();
}

export function normaliseName(name: string): string {
  return name.trim().replace(/\s+/g, " ").toLowerCase();
}

export function randomTeamCode(taken: Set<string>): string {
  const letters = "ABCDEFGHJKLMNPQRSTUVWXYZ"; // no I or O, which read like 1 and 0
  for (let i = 0; i < 5000; i++) {
    const c = letters[crypto.randomInt(letters.length)] + String(crypto.randomInt(100)).padStart(2, "0");
    if (!taken.has(c)) return c;
  }
  throw new Error("No free team code left");
}

/* ---------------- sessions ---------------- */

const tokenHash = (t: string) => crypto.createHash("sha256").update(t).digest("hex");

async function createSession(kind: "staff" | "team", id: number): Promise<string> {
  const token = crypto.randomBytes(32).toString("base64url");
  await sql`
    insert into sessions (token_hash, kind, user_id, team_id, expires_at)
    values (${tokenHash(token)}, ${kind}, ${kind === "staff" ? id : null}, ${kind === "team" ? id : null},
            now() + make_interval(hours => ${SESSION_HOURS}))`;
  return token;
}

export async function resolveSession(token: string | undefined | null): Promise<Actor | null> {
  if (!token) return null;
  const rows = await sql`
    select s.kind, u.id as user_id, u.display_name, u.role, u.desk, u.active as user_active,
           t.id as team_id, t.name as team_name, t.login_enabled, t.active as team_active
    from sessions s
    left join users u on u.id = s.user_id
    left join teams t on t.id = s.team_id
    where s.token_hash = ${tokenHash(token)} and s.expires_at > now()`;
  const r = rows[0];
  if (!r) return null;
  if (r.kind === "staff") {
    if (!r.user_active) return null;
    if (r.role === "organiser") return { kind: "organiser", userId: r.user_id, name: r.display_name };
    return { kind: "broker", userId: r.user_id, name: r.display_name, desk: r.desk };
  }
  if (!r.team_id || !r.login_enabled || !r.team_active) return null;
  return { kind: "team", teamId: r.team_id, name: r.team_name };
}

export async function endSession(token: string | undefined | null) {
  if (token) await sql`delete from sessions where token_hash = ${tokenHash(token)}`;
}

async function ipBlocked(ip: string): Promise<boolean> {
  const [r] = await sql`select count(*)::int as n from login_attempts where ip = ${ip} and not ok and at > now() - interval '10 minutes'`;
  return r.n >= IP_LIMIT;
}

export type LoginResult = { ok: true; token: string; actor: Actor } | { ok: false; error: string };

export async function staffLogin(username: string, password: string, ip: string): Promise<LoginResult> {
  if (await ipBlocked(ip)) return { ok: false, error: "Too many failed attempts from this device. Wait 10 minutes and try again." };
  const [u] = await sql`select * from users where lower(username) = ${username.trim().toLowerCase()} and active`;
  const ok = !!u && verifyPassword(password, u.password_hash);
  await sql`insert into login_attempts (ip, ok) values (${ip}, ${ok})`;
  if (!ok) return { ok: false, error: "Username or password is wrong." };
  const token = await createSession("staff", u.id);
  const actor: Actor =
    u.role === "organiser" ? { kind: "organiser", userId: u.id, name: u.display_name } : { kind: "broker", userId: u.id, name: u.display_name, desk: u.desk };
  return { ok: true, token, actor };
}

export async function teamLogin(teamName: string, code: string, ip: string): Promise<LoginResult> {
  if (await ipBlocked(ip)) return { ok: false, error: "Too many failed attempts from this device. Wait 10 minutes and try again." };
  const c = normaliseCode(code);
  if (!TEAM_CODE_RE.test(c)) return { ok: false, error: "The password is 1 letter followed by 2 digits, for example A27." };
  const [t] = await sql`select * from teams where name_key = ${normaliseName(teamName)}`;
  if (!t) {
    await sql`insert into login_attempts (ip, ok) values (${ip}, false)`;
    return { ok: false, error: "Team name or password is wrong." };
  }
  if (t.locked_until && new Date(t.locked_until) > new Date()) {
    return { ok: false, error: "This team is locked after too many wrong passwords. Try again in a few minutes or ask an organiser." };
  }
  if (!t.active) return { ok: false, error: "This team has been removed from the competition. Ask an organiser." };
  if (!t.login_enabled) return { ok: false, error: "Login is switched off for this team. Ask an organiser." };
  const ok = t.login_code === c;
  await sql`insert into login_attempts (ip, ok) values (${ip}, ${ok})`;
  if (!ok) {
    const fails = t.failed_logins + 1;
    await sql`
      update teams set failed_logins = ${fails >= TEAM_LOCK_AFTER ? 0 : fails},
        locked_until = ${fails >= TEAM_LOCK_AFTER ? sql`now() + make_interval(mins => ${TEAM_LOCK_MINUTES})` : null}
      where id = ${t.id}`;
    return { ok: false, error: "Team name or password is wrong." };
  }
  await sql`update teams set failed_logins = 0, locked_until = null where id = ${t.id}`;
  const token = await createSession("team", t.id);
  return { ok: true, token, actor: { kind: "team", teamId: t.id, name: t.name } };
}
