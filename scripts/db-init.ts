/**
 * Creates the database if needed, applies every migration in ./drizzle, and seeds reference data
 * (and the Atlas demo organization outside production). Safe to run repeatedly.
 *
 *   pnpm db:init
 *
 * The application does the same on first request; this command exists so setup can be checked
 * and scripted without starting the server. Stop the dev server first when using the embedded
 * database, which allows one process at a time.
 */
import { count } from "drizzle-orm";
import { getHandle, schema } from "../src/server/db/client";

async function main() {
  const t0 = Date.now();
  const { db, kind, close } = await getHandle();
  const tables = {
    organizations: schema.organizations,
    users: schema.users,
    roles: schema.roles,
    permissions: schema.permissions,
    competencies: schema.competencies,
    modules: schema.modules,
    scenarios: schema.scenarios,
    runs: schema.runs,
    assessments: schema.assessments,
  } as const;
  console.log(`Database ready (${kind === "pglite" ? "embedded PGlite" : "PostgreSQL"}) in ${Date.now() - t0} ms.`);
  for (const [name, table] of Object.entries(tables)) {
    const [{ n }] = await db.select({ n: count() }).from(table);
    console.log(`  ${name.padEnd(14)} ${n}`);
  }
  await close();
}

main().catch((e) => {
  console.error(`Database setup failed: ${e.message}`);
  process.exit(1);
});
