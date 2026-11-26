import "server-only";
import crypto from "node:crypto";
import { sql } from "./db";
import { UserError } from "./market";
import { SCHEMA_SQL } from "./schema";
import { SeedResult, seedDatabase } from "./seed";

/** Whether this database still needs its first set-up. */
export async function setupStatus(): Promise<{ ready: boolean; keyConfigured: boolean; databaseConnected: boolean }> {
  const keyConfigured = (process.env.SETUP_KEY ?? "").length >= 12;
  try {
    const [r] = await sql`select to_regclass('public.users') is not null as has_table`;
    if (!r.has_table) return { ready: false, keyConfigured, databaseConnected: true };
    const [u] = await sql`select count(*)::int as n from users where role = 'organiser'`;
    return { ready: u.n > 0, keyConfigured, databaseConnected: true };
  } catch {
    return { ready: false, keyConfigured, databaseConnected: false };
  }
}

function sameKey(a: string, b: string) {
  const x = crypto.createHash("sha256").update(a).digest();
  const y = crypto.createHash("sha256").update(b).digest();
  return crypto.timingSafeEqual(x, y);
}

/** Creates the tables and loads the Finals data, once. Needs the SETUP_KEY set in Vercel. */
export async function runSetup(input: { setupKey: string; organiserUsername: string; organiserPassword: string; brokerPassword?: string }): Promise<SeedResult> {
  const expected = process.env.SETUP_KEY ?? "";
  if (expected.length < 12) throw new UserError("Add a SETUP_KEY of at least 12 characters in the Vercel project settings, then redeploy.", "NO_KEY", 400);
  if (!sameKey(String(input.setupKey ?? ""), expected)) throw new UserError("The set-up key is wrong.", "FORBIDDEN", 403);
  const username = String(input.organiserUsername ?? "").trim().toLowerCase();
  if (!/^[a-z0-9._-]{3,30}$/.test(username)) throw new UserError("Username: 3 to 30 letters, digits, dots, dashes or underscores");
  if (String(input.organiserPassword ?? "").length < 8) throw new UserError("The organiser password needs at least 8 characters");
  if (input.brokerPassword && input.brokerPassword.length < 8) throw new UserError("The broker password needs at least 8 characters");
  return sql.begin(async (tx) => {
    await tx`select pg_advisory_xact_lock(742002)`;
    await tx.unsafe(SCHEMA_SQL);
    const [{ n }] = await tx`select count(*)::int as n from users where role = 'organiser'`;
    if (n > 0) throw new UserError("This website is already set up. Sign in as organiser instead.", "DONE", 409);
    return seedDatabase(tx, { organiserUsername: username, organiserPassword: input.organiserPassword, brokerPassword: input.brokerPassword || undefined });
  });
}
