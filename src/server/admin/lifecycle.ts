import { and, eq, inArray, lt, or } from "drizzle-orm";
import { assertCan, AuthError, type Actor } from "../auth/permissions";
import { audit } from "../content/service";
import { getDb, schema } from "../db/client";
import { newId } from "../ids";
import { purgeConversationMemory } from "../memory/session";

/** How long data is kept, and how it is removed. */

export type PurgeCounts = { traces: number; conversations: number; notes: number; sessions: number; links: number };

/**
 * Applies every organization's retention settings. Safe to run at any time and more than once:
 * it only removes rows that are already past the date the settings give them.
 */
export async function purgeExpired(now = new Date()): Promise<PurgeCounts> {
  const db = await getDb();
  const before = (days: number) => new Date(now.getTime() - Math.max(1, days) * 86_400_000);
  const out: PurgeCounts = { traces: 0, conversations: 0, notes: 0, sessions: 0, links: 0 };
  for (const org of await db.select().from(schema.organizations)) {
    const traces = await db
      .delete(schema.traceSpans)
      .where(and(eq(schema.traceSpans.orgId, org.id), lt(schema.traceSpans.startedAt, before(org.settings.traceRetentionDays))))
      .returning({ id: schema.traceSpans.id });
    const conversations = await purgeConversationMemory(org.id, org.settings.conversationRetentionDays ?? 90);
    // A shorter setting applies to notes that already exist, not only to new ones.
    const notes = await db
      .delete(schema.learnerMemory)
      .where(
        and(
          eq(schema.learnerMemory.orgId, org.id),
          or(lt(schema.learnerMemory.expiresAt, now), lt(schema.learnerMemory.createdAt, before(org.settings.learnerMemoryRetentionDays))),
        ),
      )
      .returning({ id: schema.learnerMemory.id });
    out.traces += traces.length;
    out.conversations += conversations;
    out.notes += notes.length;
    if (traces.length || conversations || notes.length)
      await db
        .insert(schema.auditEvents)
        .values({ id: newId("aud"), orgId: org.id, actorId: null, action: "retention.purge", target: org.id, meta: { traces: traces.length, conversations, notes: notes.length } });
  }
  out.sessions = (await db.delete(schema.sessions).where(lt(schema.sessions.expiresAt, now)).returning({ id: schema.sessions.id })).length;
  out.links = (
    await db
      .delete(schema.accountLinks)
      .where(lt(schema.accountLinks.expiresAt, before(30)))
      .returning({ id: schema.accountLinks.id })
  ).length;
  return out;
}

/**
 * Removes everything a person produced: sessions, event logs, results, chat, coaching notes,
 * traces and saved prompts. Assignments go back to "assigned", so completion rates stay true.
 * With `account`, the profile is also anonymised and closed. The row itself stays, because
 * published scenarios and assignments refer to their author and an audit trail must not break.
 */
export async function eraseLearnerData(actor: Actor, userId: string, opts: { account: boolean }) {
  assertCan(actor, "privacy.manage");
  if (userId === actor.userId) throw new AuthError(403, "Ask another administrator to erase your own data.");
  const db = await getDb();
  const mine = and(eq(schema.users.id, userId), eq(schema.users.orgId, actor.orgId));
  const [user] = await db.select().from(schema.users).where(mine);
  if (!user) throw new AuthError(404, "User not found.");
  if (user.status === "invited") throw new AuthError(403, "This person has not joined yet. Cancel the invitation instead.");
  const runs = (
    await db
      .select({ id: schema.runs.id })
      .from(schema.runs)
      .where(and(eq(schema.runs.userId, userId), eq(schema.runs.orgId, actor.orgId)))
  ).map((r) => r.id);

  await db.transaction(async (tx) => {
    if (runs.length) {
      await tx.delete(schema.chatMessages).where(inArray(schema.chatMessages.runId, runs));
      await tx.delete(schema.assessments).where(inArray(schema.assessments.runId, runs));
      await tx.delete(schema.runEvents).where(inArray(schema.runEvents.runId, runs));
      await tx.delete(schema.traceSpans).where(and(eq(schema.traceSpans.orgId, actor.orgId), inArray(schema.traceSpans.runId, runs)));
      await tx.delete(schema.runs).where(inArray(schema.runs.id, runs));
    }
    await tx.delete(schema.learnerMemory).where(and(eq(schema.learnerMemory.userId, userId), eq(schema.learnerMemory.orgId, actor.orgId)));
    await tx.delete(schema.savedPrompts).where(and(eq(schema.savedPrompts.userId, userId), eq(schema.savedPrompts.orgId, actor.orgId)));
    if (opts.account) {
      await tx.delete(schema.assignmentLearners).where(and(eq(schema.assignmentLearners.userId, userId), eq(schema.assignmentLearners.orgId, actor.orgId)));
      await tx.delete(schema.sessions).where(eq(schema.sessions.userId, userId));
      await tx.delete(schema.accountLinks).where(eq(schema.accountLinks.userId, userId));
      await tx.delete(schema.roleGrants).where(eq(schema.roleGrants.userId, userId));
      await tx.delete(schema.userVerticals).where(eq(schema.userVerticals.userId, userId));
      await tx
        .update(schema.users)
        .set({
          name: "Former employee",
          email: `erased-${userId.toLowerCase()}@invalid`,
          title: "",
          passwordHash: null,
          status: "suspended",
          departmentId: null,
          teamId: null,
          primaryVertical: null,
        })
        .where(mine);
    } else {
      await tx
        .update(schema.assignmentLearners)
        .set({ status: "assigned", completedRunId: null, completedAt: null })
        .where(and(eq(schema.assignmentLearners.userId, userId), eq(schema.assignmentLearners.orgId, actor.orgId)));
    }
  });
  await audit(actor, opts.account ? "privacy.erase_account" : "privacy.erase_data", userId, { sessions: runs.length });
  return { sessions: runs.length };
}
