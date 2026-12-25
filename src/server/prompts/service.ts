import { and, count, desc, eq, sql } from "drizzle-orm";
import { AuthError, assertCan, type Actor } from "../auth/permissions";
import { getDb, schema } from "../db/client";
import { newId } from "../ids";
import { PROMPT_LIMITS } from "./starters";

/**
 * Prompts a person keeps to use again with any AI coworker. They belong to one person: no manager,
 * administrator or other learner can list them, and they are never read by a model on their own.
 */
export type SavedPrompt = { id: string; title: string; body: string; pinned: boolean; uses: number; lastUsedAt: string | null; updatedAt: string };

const own = (actor: Actor) => and(eq(schema.savedPrompts.orgId, actor.orgId), eq(schema.savedPrompts.userId, actor.userId));
const ownOne = (actor: Actor, id: string) => and(own(actor), eq(schema.savedPrompts.id, id));

/** Pinned first, then the ones used or changed most recently. */
export async function listPrompts(actor: Actor): Promise<SavedPrompt[]> {
  const db = await getDb();
  const rows = await db
    .select()
    .from(schema.savedPrompts)
    .where(own(actor))
    .orderBy(
      desc(schema.savedPrompts.pinned),
      desc(sql`greatest(${schema.savedPrompts.updatedAt}, coalesce(${schema.savedPrompts.lastUsedAt}, ${schema.savedPrompts.updatedAt}))`),
    );
  return rows.map((r) => ({
    id: r.id,
    title: r.title,
    body: r.body,
    pinned: r.pinned,
    uses: r.uses,
    lastUsedAt: r.lastUsedAt?.toISOString() ?? null,
    updatedAt: r.updatedAt.toISOString(),
  }));
}

/** Creates a prompt, or changes one the actor owns. The same words are never stored twice. */
export async function savePrompt(actor: Actor, input: { id?: string; title: string; body: string }): Promise<{ id: string; created: boolean }> {
  assertCan(actor, "sim.play");
  const db = await getDb();
  const body = input.body.trim().slice(0, PROMPT_LIMITS.body);
  const title = (input.title.trim() || body.split("\n")[0]).slice(0, PROMPT_LIMITS.title);
  if (!body) throw new AuthError(403, "Write the prompt before saving it.");
  if (input.id) {
    const rows = await db.update(schema.savedPrompts).set({ title, body, updatedAt: new Date() }).where(ownOne(actor, input.id)).returning({ id: schema.savedPrompts.id });
    if (!rows.length) throw new AuthError(404, "That prompt no longer exists.");
    return { id: input.id, created: false };
  }
  const [same] = await db
    .select({ id: schema.savedPrompts.id })
    .from(schema.savedPrompts)
    .where(and(own(actor), eq(schema.savedPrompts.body, body)));
  if (same) return { id: same.id, created: false };
  const [{ n }] = await db.select({ n: count() }).from(schema.savedPrompts).where(own(actor));
  if (n >= PROMPT_LIMITS.perPerson) throw new AuthError(403, `You can keep ${PROMPT_LIMITS.perPerson} prompts. Delete one you no longer use.`);
  const id = newId("prm");
  await db.insert(schema.savedPrompts).values({ id, orgId: actor.orgId, userId: actor.userId, title, body });
  return { id, created: true };
}

export async function pinPrompt(actor: Actor, id: string, pinned: boolean) {
  const db = await getDb();
  const rows = await db.update(schema.savedPrompts).set({ pinned }).where(ownOne(actor, id)).returning({ id: schema.savedPrompts.id });
  if (!rows.length) throw new AuthError(404, "That prompt no longer exists.");
}

export async function deletePrompt(actor: Actor, id: string) {
  const db = await getDb();
  const rows = await db.delete(schema.savedPrompts).where(ownOne(actor, id)).returning({ id: schema.savedPrompts.id });
  if (!rows.length) throw new AuthError(404, "That prompt no longer exists.");
}

/** Counts a use, so the ones a person relies on rise to the top of the picker. */
export async function markPromptUsed(actor: Actor, id: string) {
  const db = await getDb();
  await db
    .update(schema.savedPrompts)
    .set({ uses: sql`${schema.savedPrompts.uses} + 1`, lastUsedAt: new Date() })
    .where(ownOne(actor, id));
}
