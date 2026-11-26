import "server-only";
import postgres from "postgres";

declare global {
  // eslint-disable-next-line no-var
  var __mmSql: ReturnType<typeof postgres> | undefined;
}

/** Settings from either a hand-made DATABASE_URL or the POSTGRES_URL that the Supabase integration on Vercel adds. */
export function databaseUrl(): string | undefined {
  return process.env.DATABASE_URL || process.env.POSTGRES_URL;
}

/**
 * Supabase pooler addresses carry extra query settings (for example supa=base-pooler.x) that PostgreSQL would reject
 * as startup parameters, so they are removed; the connection is encrypted for every host except this computer.
 */
export function connectionOptions(raw: string) {
  const u = new URL(raw);
  const local = ["localhost", "127.0.0.1", "::1"].includes(u.hostname);
  const sslmode = u.searchParams.get("sslmode");
  u.search = "";
  return { url: u.toString(), ssl: local || sslmode === "disable" ? (false as const) : ("require" as const) };
}

function create() {
  const raw = databaseUrl();
  if (!raw) throw new Error("No database is connected: add the Supabase integration in Vercel, or set DATABASE_URL");
  const { url, ssl } = connectionOptions(raw);
  return postgres(url, {
    ssl,
    // Supabase's transaction pooler (port 6543) does not support prepared statements
    prepare: false,
    max: Number(process.env.DATABASE_POOL_MAX ?? 5),
    idle_timeout: 20,
    connect_timeout: 15,
    onnotice: () => {},
  });
}

function real() {
  return globalThis.__mmSql ?? (globalThis.__mmSql = create());
}

/** The client is created on first use, so building the site does not need a database. */
export const sql = new Proxy(function () {} as unknown as ReturnType<typeof postgres>, {
  apply: (_t, _this, args) => (real() as unknown as (...a: unknown[]) => unknown)(...args),
  get: (_t, prop) => {
    const r = real() as unknown as Record<string | symbol, unknown>;
    const v = r[prop];
    return typeof v === "function" ? (v as (...a: unknown[]) => unknown).bind(r) : v;
  },
});
export type Tx = postgres.TransactionSql;
export type Db = typeof sql | Tx;

/** Every trade, black swan, price change and phase move runs under this lock, so the ledger has 1 order. */
export const MARKET_LOCK = 742001;
