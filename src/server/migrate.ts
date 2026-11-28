import "server-only";
import { sql } from "./db";
import { SCHEMA_SQL } from "./schema";
import { seedPagesAndProfiles, upgradeContent } from "./seed";

let done: Promise<void> | null = null;

/**
 * Brings an existing database up to the current schema, once per server instance. Every statement in the schema is
 * safe to run again (create if not exists, add column if not exists), so a live competition is never touched.
 */
export function ensureSchema(): Promise<void> {
  if (!done) {
    done = sql
      .begin(async (tx) => {
        await tx`select pg_advisory_xact_lock(742003)`;
        await tx.unsafe(SCHEMA_SQL);
        const [has] = await tx`select 1 from app_settings where id = 1`;
        if (has) {
          await upgradeContent(tx);
          await seedPagesAndProfiles(tx);
        }
      })
      .then(() => undefined)
      .catch((e) => {
        done = null; // try again on the next request
        throw e;
      });
  }
  return done;
}
