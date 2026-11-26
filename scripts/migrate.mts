// Creates the tables. The website can also do this itself on its /setup page.
import postgres from "postgres";
import { connectionOptions, databaseUrl } from "../src/server/db";
import { SCHEMA_SQL } from "../src/server/schema";

const raw = databaseUrl();
if (!raw) throw new Error("Set DATABASE_URL first");
const { url, ssl } = connectionOptions(raw);
const sql = postgres(url, { ssl, prepare: false, max: 1, onnotice: () => {} });
await sql.unsafe(SCHEMA_SQL);
console.log("Schema is up to date");
await sql.end();
