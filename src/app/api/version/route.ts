import { sql } from "@/server/db";
import { handle } from "@/server/http";

export const dynamic = "force-dynamic";

/** The cheapest call: screens without a realtime connection poll this and reload only when it changes. */
export const GET = handle("public", async () => {
  const [r] = await sql`select version from app_settings where id = 1`;
  return { version: Number(r?.version ?? 0) };
});
