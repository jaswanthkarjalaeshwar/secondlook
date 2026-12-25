import { and, count, desc, eq, inArray, lt } from "drizzle-orm";
import { getDb, schema } from "../db/client";
import { newId } from "../ids";
import { startObservedSpan } from "../obs/trace";

/**
 * Session-scoped conversational memory for the AI coworker.
 *
 * This is the only kind of memory a model may read during an active run. It is limited to the
 * turns of one run in one organization, capped in length, and never joined to another learner's
 * data or to hidden assessment material. Free text is stored only in `chat_messages` for the
 * learner's own session and review; trace attributes carry counts, never text.
 */

export type SessionTurn = { role: "user" | "assistant"; text: string; cites: string[]; at: Date };
export type SessionMemory = { turns: SessionTurn[]; truncated: boolean; chars: number };

const MAX_TURNS = 16;
const MAX_CHARS = 12_000;
const MAX_TURN_CHARS = 8_000;

export async function loadSessionMemory(args: { orgId: string; runId: string; traceId: string; parentId?: string | null; limit?: number }): Promise<SessionMemory> {
  const span = await startObservedSpan({
    traceId: args.traceId,
    parentId: args.parentId,
    orgId: args.orgId,
    runId: args.runId,
    kind: "memory",
    name: "memory.read",
    attrs: { store: "postgres", scope: "session" },
  });
  try {
    const db = await getDb();
    const limit = Math.min(args.limit ?? MAX_TURNS, MAX_TURNS);
    const rows = await db
      .select({ role: schema.chatMessages.role, text: schema.chatMessages.text, meta: schema.chatMessages.meta, at: schema.chatMessages.createdAt })
      .from(schema.chatMessages)
      .where(and(eq(schema.chatMessages.runId, args.runId), eq(schema.chatMessages.orgId, args.orgId)))
      .orderBy(desc(schema.chatMessages.createdAt))
      .limit(limit);
    const ordered = rows.reverse();
    const kept: SessionTurn[] = [];
    let chars = 0;
    let truncated = rows.length === limit;
    // Keep the newest turns that fit; drop the oldest first.
    for (let i = ordered.length - 1; i >= 0; i--) {
      const row = ordered[i];
      const size = row.text.length;
      if (chars + size > MAX_CHARS) {
        truncated = true;
        break;
      }
      const cites = Array.isArray((row.meta as { cites?: unknown }).cites) ? ((row.meta as { cites?: string[] }).cites ?? []) : [];
      kept.unshift({ role: row.role, text: row.text, cites, at: row.at });
      chars += size;
    }
    await span.end({ status: "ok", attrs: { turns: kept.length, chars, truncated } });
    return { turns: kept, truncated, chars };
  } catch (e) {
    await span.end({ status: "error", errorCategory: "memory_read_failed" });
    throw e;
  }
}

export async function appendSessionTurn(args: {
  orgId: string;
  runId: string;
  role: "user" | "assistant";
  text: string;
  meta: Record<string, unknown>;
  traceId: string;
  parentId?: string | null;
}): Promise<void> {
  const text = args.text.slice(0, MAX_TURN_CHARS);
  const span = await startObservedSpan({
    traceId: args.traceId,
    parentId: args.parentId,
    orgId: args.orgId,
    runId: args.runId,
    kind: "memory",
    name: "memory.write",
    attrs: { store: "postgres", scope: "session", role: args.role, chars: text.length },
  });
  try {
    const db = await getDb();
    await db.insert(schema.chatMessages).values({ id: newId("msg"), runId: args.runId, orgId: args.orgId, role: args.role, text, meta: args.meta });
    await span.end({ status: "ok", attrs: { role: args.role, chars: text.length } });
  } catch (e) {
    await span.end({ status: "error", errorCategory: "memory_write_failed" });
    throw e;
  }
}

export async function countConversationTurns(orgId: string, userId: string): Promise<number> {
  const db = await getDb();
  const runs = await db
    .select({ id: schema.runs.id })
    .from(schema.runs)
    .where(and(eq(schema.runs.orgId, orgId), eq(schema.runs.userId, userId)));
  if (runs.length === 0) return 0;
  const [row] = await db
    .select({ n: count() })
    .from(schema.chatMessages)
    .where(
      and(
        eq(schema.chatMessages.orgId, orgId),
        inArray(
          schema.chatMessages.runId,
          runs.map((r) => r.id),
        ),
      ),
    );
  return row.n;
}

/** Deletes every stored conversation turn for one learner in one organization. Used by privacy deletion. */
export async function forgetConversationMemory(orgId: string, userId: string): Promise<number> {
  const db = await getDb();
  const runs = await db
    .select({ id: schema.runs.id })
    .from(schema.runs)
    .where(and(eq(schema.runs.orgId, orgId), eq(schema.runs.userId, userId)));
  if (runs.length === 0) return 0;
  const rows = await db
    .delete(schema.chatMessages)
    .where(
      and(
        eq(schema.chatMessages.orgId, orgId),
        inArray(
          schema.chatMessages.runId,
          runs.map((r) => r.id),
        ),
      ),
    )
    .returning({ id: schema.chatMessages.id });
  return rows.length;
}

/** Retention helper for the scheduled purge. Deletes turns older than the organization's setting. */
export async function purgeConversationMemory(orgId: string, retentionDays: number): Promise<number> {
  const db = await getDb();
  const cutoff = new Date(Date.now() - Math.max(1, retentionDays) * 86_400_000);
  const rows = await db
    .delete(schema.chatMessages)
    .where(and(eq(schema.chatMessages.orgId, orgId), lt(schema.chatMessages.createdAt, cutoff)))
    .returning({ id: schema.chatMessages.id });
  return rows.length;
}
