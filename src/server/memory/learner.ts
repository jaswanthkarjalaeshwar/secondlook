import { and, eq, gt, isNull, or } from "drizzle-orm";
import type { AssessmentResult } from "../assessment/evaluate";
import type { Actor } from "../auth/permissions";
import { getDb, schema } from "../db/client";
import { newId } from "../ids";
import { recordSpan } from "../obs/trace";

/**
 * Learner memory: the smallest thing that makes coaching better across sessions.
 *
 * Stored:   which competencies a learner missed, as short derived statements.
 * Not stored: free text the learner wrote, scenario content, or anything that could reveal an
 *             answer to a future assessment.
 * Read by:  the learner's own home page and the coaching agent after a run has completed.
 *           Never read while a run is active, and never by the AI coworker.
 *
 * `LearnerMemoryStore` is the seam for an external store such as mem0; see docs/adr/0004.
 */
export interface LearnerMemoryStore {
  remember(orgId: string, userId: string, kind: "practice_focus" | "coaching_preference", content: string, sourceRunId: string | null, ttlDays: number): Promise<void>;
  recall(orgId: string, userId: string): Promise<{ id: string; kind: string; content: string; createdAt: Date }[]>;
  forget(orgId: string, userId: string): Promise<number>;
}

export const postgresMemory: LearnerMemoryStore = {
  async remember(orgId, userId, kind, content, sourceRunId, ttlDays) {
    const db = await getDb();
    await db
      .delete(schema.learnerMemory)
      .where(and(eq(schema.learnerMemory.orgId, orgId), eq(schema.learnerMemory.userId, userId), eq(schema.learnerMemory.kind, kind), eq(schema.learnerMemory.content, content)));
    await db.insert(schema.learnerMemory).values({ id: newId("mem"), orgId, userId, kind, content, sourceRunId, expiresAt: new Date(Date.now() + ttlDays * 86_400_000) });
  },
  async recall(orgId, userId) {
    const db = await getDb();
    return db
      .select({ id: schema.learnerMemory.id, kind: schema.learnerMemory.kind, content: schema.learnerMemory.content, createdAt: schema.learnerMemory.createdAt })
      .from(schema.learnerMemory)
      .where(
        and(
          eq(schema.learnerMemory.orgId, orgId),
          eq(schema.learnerMemory.userId, userId),
          or(isNull(schema.learnerMemory.expiresAt), gt(schema.learnerMemory.expiresAt, new Date())),
        ),
      );
  },
  async forget(orgId, userId) {
    const db = await getDb();
    const rows = await db
      .delete(schema.learnerMemory)
      .where(and(eq(schema.learnerMemory.orgId, orgId), eq(schema.learnerMemory.userId, userId)))
      .returning({ id: schema.learnerMemory.id });
    return rows.length;
  },
};

async function retentionDays(orgId: string): Promise<number> {
  const db = await getDb();
  const [org] = await db.select({ settings: schema.organizations.settings }).from(schema.organizations).where(eq(schema.organizations.id, orgId));
  return org?.settings.learnerMemoryRetentionDays ?? 180;
}

export async function rememberPracticeFocus(actor: Actor, runId: string, result: AssessmentResult, traceId: string) {
  const missed = [...new Set(result.criteria.filter((c) => !c.met).map((c) => c.competency))];
  const ttl = await retentionDays(actor.orgId);
  for (const competency of missed) await postgresMemory.remember(actor.orgId, actor.userId, "practice_focus", competency, runId, ttl);
  await recordSpan({
    traceId,
    orgId: actor.orgId,
    runId,
    kind: "memory",
    name: "memory.write",
    startedAt: new Date(),
    durationMs: 1,
    status: "ok",
    attrs: { store: "postgres", items: missed.length, kind: "practice_focus" },
  });
}

export async function recallForLearner(actor: Actor) {
  return postgresMemory.recall(actor.orgId, actor.userId);
}
