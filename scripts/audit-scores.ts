/**
 * Reproducibility audit. Recomputes every stored assessment from its recorded events and the
 * rubric of the scenario version it was played on, and reports any that differ.
 *
 *   pnpm audit:scores
 *
 * A mismatch means a stored score no longer follows from the evidence: a changed event, an edited
 * published version, or an engine change that was not versioned. Stop the dev server first when
 * using the embedded database.
 */
import { getHandle, schema } from "../src/server/db/client";
import { regrade } from "../src/server/sim/service";

async function main() {
  const { db, close } = await getHandle();
  const rows = await db.select({ runId: schema.assessments.runId, orgId: schema.assessments.orgId }).from(schema.assessments);
  let mismatches = 0;
  for (const { runId, orgId } of rows) {
    const r = await regrade(db, runId, orgId);
    if (r.matches && r.stateMatches) continue;
    mismatches++;
    console.log(`MISMATCH ${runId}: stored ${JSON.stringify(r.stored)} recomputed ${JSON.stringify(r.recomputed)}${r.stateMatches ? "" : " (state snapshot differs from replay)"}`);
  }
  await close();
  console.log(`${rows.length} assessments checked, ${mismatches} mismatched.`);
  process.exit(mismatches ? 1 : 0);
}

main().catch((e) => {
  console.error(`Audit failed: ${e.message}`);
  process.exit(1);
});
