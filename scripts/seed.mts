// Loads the Finals reference data. Run once after migrate: npm run db:seed
// Add --force to wipe this application's tables and start again (asks nothing; be careful).
import postgres from "postgres";
import { seedDatabase, wipeDatabase } from "../src/server/seed";
import { connectionOptions, databaseUrl } from "../src/server/db";
import { SCHEMA_SQL } from "../src/server/schema";

const raw = databaseUrl();
if (!raw) throw new Error("Set DATABASE_URL first");
const { url, ssl } = connectionOptions(raw);
const sql = postgres(url, { ssl, prepare: false, max: 1, onnotice: () => {} });
const force = process.argv.includes("--force");
const result = await sql.begin(async (tx) => {
  if (force) {
    await wipeDatabase(tx);
    await tx.unsafe(SCHEMA_SQL);
  }
  return seedDatabase(tx, {
    organiserUsername: process.env.ORGANISER_USERNAME,
    organiserPassword: process.env.ORGANISER_PASSWORD,
    brokerPassword: process.env.BROKER_PASSWORD,
  });
});
console.log("\nSeeded. Keep these sign-in details safe:\n");
console.log(`Organiser  ${result.organiser.username} / ${result.organiser.password}`);
for (const b of result.brokers) console.log(`Broker ${b.desk}   ${b.username} / ${b.password}`);
console.log("\nTeams (rename them after the draw in the organiser portal):");
for (const t of result.teams) console.log(`${t.name}  Portfolio ${String(t.portfolioNo).padStart(2, "0")}  password ${t.code}`);
await sql.end();
