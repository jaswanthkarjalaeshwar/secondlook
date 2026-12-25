"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { eraseLearnerData, purgeExpired } from "@/server/admin/lifecycle";
import {
  completeOnboarding,
  createAssignment,
  createDepartment,
  createTeam,
  exportLearnerData,
  forgetLearnerMemory,
  setExtraVertical,
  setProfile,
  setRole,
  setStatus,
  updateRetention,
} from "@/server/admin/service";
import { cancelInvite, changePassword, invitePerson, issueLink, redeemLink, signOutOthers, type InviteInput } from "@/server/auth/accounts";
import { assertCan, AuthError } from "@/server/auth/permissions";
import { allow } from "@/server/auth/ratelimit";
import { createSession, currentSessionId, demoAccessEnabled, destroySession, homeFor, loadActor, requireActorApi, setSessionCookie, verifyPassword } from "@/server/auth/session";
import { createDraft, newVersion, retire, review, runQa, saveDraft, submitForReview } from "@/server/content/service";
import { getDb, schema } from "@/server/db/client";
import { deletePrompt, listPrompts, markPromptUsed, pinPrompt, savePrompt, type SavedPrompt } from "@/server/prompts/service";
import { PROMPT_LIMITS } from "@/server/prompts/starters";
import { VERTICALS } from "@/server/sim/definition";
import { forkRun, restartRun, startRun } from "@/server/sim/service";

/**
 * Every mutation in the app goes through a server action or a route handler in src/app/api.
 * Each one re-derives the actor from the session and validates its input; nothing trusts the client.
 */

export type ActionResult<T = undefined> = { ok: true; data?: T; message?: string } | { ok: false; error: string };

const fail = (e: unknown): { ok: false; error: string } => {
  if (e instanceof AuthError) return { ok: false, error: e.message };
  if (e instanceof z.ZodError) return { ok: false, error: "Check the values you entered and try again." };
  console.error(JSON.stringify({ level: "error", msg: "action_failed", error: String(e) }));
  return { ok: false, error: "Something went wrong on our side. Try again." };
};

async function clientKey() {
  const h = await headers();
  return (h.get("x-forwarded-for") ?? "local").split(",")[0].trim();
}

/** The address the administrator is using, so a link works wherever this installation is reached. */
async function linkUrl(token: string) {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? (/^(localhost|127\.|\[::1\])/.test(host) ? "http" : "https");
  return `${process.env.APP_URL?.replace(/\/$/, "") ?? `${proto}://${host}`}/join/${token}`;
}

export async function signIn(_prev: { error: string } | null, form: FormData): Promise<{ error: string }> {
  const parsed = z.object({ email: z.string().email().max(200), password: z.string().min(1).max(200) }).safeParse({ email: form.get("email"), password: form.get("password") });
  if (!parsed.success) return { error: "Enter your work email and password." };
  if (!(await allow(`login:${await clientKey()}`, 10, 300))) return { error: "Too many attempts. Wait five minutes and try again." };
  const db = await getDb();
  const [user] = await db.select().from(schema.users).where(eq(schema.users.email, parsed.data.email.toLowerCase()));
  const ok = await verifyPassword(parsed.data.password, user?.passwordHash ?? null);
  if (!ok || !user || user.status !== "active") return { error: "That email and password do not match an active account." };
  await setSessionCookie(await createSession(db, user.id, "password"));
  const actor = await loadActor(db, user.id);
  redirect(actor ? homeFor(actor) : "/login");
}

/** Local demonstration only. Refuses outright in production builds. */
export async function demoSignIn(form: FormData) {
  if (!demoAccessEnabled()) redirect("/login");
  const userId = z.string().max(64).parse(form.get("userId"));
  const db = await getDb();
  const [user] = await db
    .select()
    .from(schema.users)
    .where(and(eq(schema.users.id, userId), eq(schema.users.status, "active")));
  if (!user) redirect("/login");
  await setSessionCookie(await createSession(db, user.id, "demo"));
  const actor = await loadActor(db, user.id, "demo");
  redirect(actor ? homeFor(actor) : "/login");
}

export async function signOut() {
  await destroySession();
  redirect("/");
}

export async function finishOnboarding(form: FormData) {
  const actor = await requireActorApi();
  const v = form.get("vertical");
  const vertical = typeof v === "string" && (VERTICALS as readonly string[]).includes(v) ? (v as (typeof VERTICALS)[number]) : null;
  await completeOnboarding(actor, vertical);
  const db = await getDb();
  const next = await loadActor(db, actor.userId, actor.sessionMethod);
  redirect(next ? homeFor(next) : "/home");
}

export async function beginRun(form: FormData) {
  const actor = await requireActorApi();
  const input = z
    .object({ scenarioId: z.string().max(64), mode: z.enum(["practice", "assessment"]), assignmentId: z.string().max(64).optional() })
    .parse({ scenarioId: form.get("scenarioId"), mode: form.get("mode") ?? "practice", assignmentId: form.get("assignmentId") || undefined });
  let assignmentId: string | undefined;
  if (input.assignmentId) {
    const db = await getDb();
    const [mine] = await db
      .select()
      .from(schema.assignmentLearners)
      .where(
        and(eq(schema.assignmentLearners.assignmentId, input.assignmentId), eq(schema.assignmentLearners.userId, actor.userId), eq(schema.assignmentLearners.orgId, actor.orgId)),
      );
    if (mine) assignmentId = input.assignmentId;
  }
  const run = await startRun(actor, input.scenarioId, input.mode, { assignmentId });
  redirect(`/run/${run.id}`);
}

export async function restart(form: FormData) {
  const actor = await requireActorApi();
  const run = await restartRun(actor, z.string().max(64).parse(form.get("runId")));
  redirect(`/run/${run.id}`);
}

/** Starts a what-if copy of a completed session from the chosen step. The original is never modified. */
export async function exploreFrom(form: FormData) {
  const actor = await requireActorApi();
  const input = z.object({ runId: z.string().max(64), seq: z.coerce.number().int().positive() }).parse({ runId: form.get("runId"), seq: form.get("seq") });
  const run = await forkRun(actor, input.runId, input.seq);
  redirect(`/run/${run.id}`);
}

export async function assign(input: {
  scenarioId: string;
  mode: "practice" | "assessment";
  targetType: "department" | "team" | "role" | "user";
  targetId: string;
  dueAt: string;
}): Promise<ActionResult<{ learners: number }>> {
  try {
    const actor = await requireActorApi();
    const parsed = z
      .object({
        scenarioId: z.string().max(64),
        mode: z.enum(["practice", "assessment"]),
        targetType: z.enum(["department", "team", "role", "user"]),
        targetId: z.string().min(1).max(120),
        dueAt: z.string().max(40),
      })
      .parse(input);
    const due = parsed.dueAt ? new Date(parsed.dueAt) : null;
    if (due && (Number.isNaN(+due) || +due < Date.now() - 86_400_000)) return { ok: false, error: "Choose a due date in the future." };
    const out = await createAssignment(actor, { ...parsed, dueAt: due });
    revalidatePath("/manager");
    revalidatePath("/admin");
    return { ok: true, data: { learners: out.learners }, message: `Assigned to ${out.learners} ${out.learners === 1 ? "person" : "people"}.` };
  } catch (e) {
    return fail(e);
  }
}

export async function changeRole(userId: string, roleKey: string, enabled: boolean, departmentId: string | null): Promise<ActionResult> {
  try {
    await setRole(await requireActorApi(), z.string().max(64).parse(userId), z.string().max(40).parse(roleKey), enabled, departmentId);
    revalidatePath("/people");
    return { ok: true, message: enabled ? "Role granted." : "Role removed." };
  } catch (e) {
    return fail(e);
  }
}

export async function changeVertical(userId: string, vertical: string, enabled: boolean): Promise<ActionResult> {
  try {
    await setExtraVertical(await requireActorApi(), userId, vertical, enabled);
    revalidatePath("/people");
    return { ok: true, message: "Workspace access updated." };
  } catch (e) {
    return fail(e);
  }
}

export async function changeStatus(userId: string, status: "active" | "suspended"): Promise<ActionResult> {
  try {
    await setStatus(await requireActorApi(), userId, status);
    revalidatePath("/people");
    return { ok: true, message: status === "active" ? "Account reactivated." : "Account suspended and signed out." };
  } catch (e) {
    return fail(e);
  }
}

export async function saveRetention(input: {
  minCohortSize: number;
  traceRetentionDays: number;
  learnerMemoryRetentionDays: number;
  conversationRetentionDays: number;
}): Promise<ActionResult> {
  try {
    await updateRetention(
      await requireActorApi(),
      z.object({ minCohortSize: z.number(), traceRetentionDays: z.number(), learnerMemoryRetentionDays: z.number(), conversationRetentionDays: z.number() }).parse(input),
    );
    revalidatePath("/people");
    return { ok: true, message: "Privacy settings saved." };
  } catch (e) {
    return fail(e);
  }
}

export async function exportMyData(userId?: string): Promise<ActionResult<string>> {
  try {
    const actor = await requireActorApi();
    return { ok: true, data: JSON.stringify(await exportLearnerData(actor, userId ?? actor.userId), null, 2) };
  } catch (e) {
    return fail(e);
  }
}

export async function forgetMemory(userId?: string): Promise<ActionResult> {
  try {
    const actor = await requireActorApi();
    const removed = await forgetLearnerMemory(actor, userId ?? actor.userId);
    revalidatePath("/progress");
    return {
      ok: true,
      message: `Removed ${removed.notes} coaching ${removed.notes === 1 ? "note" : "notes"} and ${removed.conversations} conversation ${removed.conversations === 1 ? "turn" : "turns"}.`,
    };
  } catch (e) {
    return fail(e);
  }
}

const briefSchema = z.object({
  vertical: z.enum(VERTICALS),
  moduleCode: z.string().max(12),
  title: z.string().trim().min(4).max(120),
  objective: z.string().trim().min(10).max(400),
  learnerRole: z.string().trim().min(2).max(120),
  competencies: z.array(z.string().max(60)).max(8),
  aiBehaviour: z.enum(["safe", "unsafe", "conditional"]),
});

export async function createScenario(input: z.input<typeof briefSchema>): Promise<ActionResult<string>> {
  try {
    const id = await createDraft(await requireActorApi(), briefSchema.parse(input));
    revalidatePath("/studio");
    return { ok: true, data: id };
  } catch (e) {
    return fail(e);
  }
}

export async function saveScenario(versionId: string, json: string) {
  try {
    let definition: unknown;
    try {
      definition = JSON.parse(json);
    } catch (e) {
      return { ok: false as const, error: `The definition is not valid JSON: ${(e as Error).message}` };
    }
    const report = await saveDraft(await requireActorApi(), versionId, definition);
    revalidatePath("/studio");
    return { ok: true as const, report };
  } catch (e) {
    return fail(e);
  }
}

export async function checkScenario(versionId: string) {
  try {
    return { ok: true as const, report: await runQa(await requireActorApi(), versionId) };
  } catch (e) {
    return fail(e);
  }
}

export async function submitScenario(versionId: string, note: string) {
  try {
    const report = await submitForReview(await requireActorApi(), versionId, z.string().max(500).parse(note));
    revalidatePath("/studio");
    return report.ok ? { ok: true as const, report, message: "Submitted for review." } : { ok: false as const, error: "Fix the validation errors before submitting.", report };
  } catch (e) {
    return fail(e);
  }
}

export async function reviewScenario(versionId: string, decision: "publish" | "request_changes", note: string) {
  try {
    const out = await review(await requireActorApi(), versionId, decision, z.string().max(1000).parse(note));
    revalidatePath("/studio");
    revalidatePath("/library");
    return out.ok ? { ok: true as const, message: out.message, report: out.report } : { ok: false as const, error: out.message, report: out.report };
  } catch (e) {
    return fail(e);
  }
}

export async function startNewVersion(scenarioId: string): Promise<ActionResult<string>> {
  try {
    const id = await newVersion(await requireActorApi(), scenarioId);
    revalidatePath("/studio");
    return { ok: true, data: id };
  } catch (e) {
    return fail(e);
  }
}

export async function retireScenario(scenarioId: string): Promise<ActionResult> {
  try {
    await retire(await requireActorApi(), scenarioId);
    revalidatePath("/studio");
    revalidatePath("/library");
    return { ok: true, message: "Scenario retired. Completed attempts are unaffected." };
  } catch (e) {
    return fail(e);
  }
}

/* Accounts */

const passwordSchema = z.string().min(1).max(200);

export async function inviteSomeone(input: InviteInput): Promise<ActionResult<{ link: string; expiresAt: string }>> {
  try {
    const actor = await requireActorApi();
    const parsed = z
      .object({
        name: z.string().trim().min(2, "Enter the person's name.").max(120),
        email: z.string().trim().email("Enter a work email address.").max(200),
        title: z.string().trim().max(120),
        departmentId: z.string().max(64).nullable(),
        roleKey: z.string().max(40),
      })
      .safeParse(input);
    if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
    const out = await invitePerson(actor, parsed.data);
    revalidatePath("/people");
    return { ok: true, data: { link: await linkUrl(out.token), expiresAt: out.expiresAt.toISOString() } };
  } catch (e) {
    return fail(e);
  }
}

export async function createSignInLink(userId: string): Promise<ActionResult<{ link: string; expiresAt: string; purpose: "invite" | "reset" }>> {
  try {
    const out = await issueLink(await requireActorApi(), z.string().max(64).parse(userId));
    revalidatePath("/people");
    return { ok: true, data: { link: await linkUrl(out.token), expiresAt: out.expiresAt.toISOString(), purpose: out.purpose } };
  } catch (e) {
    return fail(e);
  }
}

export async function withdrawInvite(userId: string): Promise<ActionResult> {
  try {
    await cancelInvite(await requireActorApi(), z.string().max(64).parse(userId));
    revalidatePath("/people");
    return { ok: true, message: "Invitation cancelled. Its link no longer works." };
  } catch (e) {
    return fail(e);
  }
}

export async function updateProfile(userId: string, input: { name: string; title: string; departmentId: string | null; teamId: string | null }): Promise<ActionResult> {
  try {
    const parsed = z
      .object({ name: z.string().trim().min(2).max(120), title: z.string().trim().max(120), departmentId: z.string().max(64).nullable(), teamId: z.string().max(64).nullable() })
      .parse(input);
    await setProfile(await requireActorApi(), z.string().max(64).parse(userId), parsed);
    revalidatePath("/people");
    return { ok: true, message: "Details saved." };
  } catch (e) {
    return fail(e);
  }
}

export async function addTeam(departmentId: string, name: string): Promise<ActionResult> {
  try {
    await createTeam(await requireActorApi(), z.string().max(64).parse(departmentId), z.string().trim().min(2).max(80).parse(name));
    revalidatePath("/people");
    return { ok: true, message: "Team added." };
  } catch (e) {
    return fail(e);
  }
}

export async function addDepartment(vertical: string, name: string): Promise<ActionResult> {
  try {
    await createDepartment(await requireActorApi(), z.enum(VERTICALS).parse(vertical), z.string().trim().min(2).max(80).parse(name));
    revalidatePath("/people");
    return { ok: true, message: "Department added." };
  } catch (e) {
    return fail(e);
  }
}

/** Sets a password from a one-time link and signs the person in. */
export async function acceptLink(_prev: { error: string } | null, form: FormData): Promise<{ error: string }> {
  const parsed = z.object({ token: z.string().min(20).max(100), password: passwordSchema, again: passwordSchema }).safeParse({
    token: form.get("token"),
    password: form.get("password"),
    again: form.get("again"),
  });
  if (!parsed.success) return { error: "Enter the new password twice." };
  if (parsed.data.password !== parsed.data.again) return { error: "The two passwords are not the same." };
  if (!(await allow(`link:${await clientKey()}`, 20, 300))) return { error: "Too many attempts. Wait five minutes and try again." };
  const out = await redeemLink(parsed.data.token, parsed.data.password);
  if (!out.ok) return { error: out.error };
  const db = await getDb();
  await setSessionCookie(await createSession(db, out.userId, "password"));
  const actor = await loadActor(db, out.userId);
  redirect(actor ? homeFor(actor) : "/login");
}

export async function updatePassword(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  try {
    const actor = await requireActorApi();
    const parsed = z.object({ current: passwordSchema, next: passwordSchema, again: passwordSchema }).safeParse(Object.fromEntries(form));
    if (!parsed.success) return { ok: false, error: "Fill in all three fields." };
    if (parsed.data.next !== parsed.data.again) return { ok: false, error: "The two new passwords are not the same." };
    if (!(await allow(`password:${actor.userId}`, 10, 300))) return { ok: false, error: "Too many attempts. Wait five minutes and try again." };
    await changePassword(actor, parsed.data.current, parsed.data.next, await currentSessionId());
    revalidatePath("/settings");
    return { ok: true, message: "Password changed. Your other devices were signed out." };
  } catch (e) {
    return fail(e);
  }
}

export async function endOtherSessions(): Promise<ActionResult> {
  try {
    const n = await signOutOthers(await requireActorApi(), await currentSessionId());
    revalidatePath("/settings");
    return { ok: true, message: n ? `Signed out ${n} other ${n === 1 ? "device" : "devices"}.` : "You are not signed in anywhere else." };
  } catch (e) {
    return fail(e);
  }
}

export async function erasePerson(userId: string, account: boolean): Promise<ActionResult> {
  try {
    const out = await eraseLearnerData(await requireActorApi(), z.string().max(64).parse(userId), { account: z.boolean().parse(account) });
    revalidatePath("/people");
    const sessions = `${out.sessions} ${out.sessions === 1 ? "session" : "sessions"}`;
    return { ok: true, message: account ? `Account closed and ${sessions} erased.` : `Erased ${sessions} with their results and notes.` };
  } catch (e) {
    return fail(e);
  }
}

export async function runRetention(): Promise<ActionResult> {
  try {
    assertCan(await requireActorApi(), "privacy.manage");
    const n = await purgeExpired();
    revalidatePath("/people");
    return { ok: true, message: `Removed ${n.traces} trace records, ${n.conversations} conversation turns and ${n.notes} coaching notes that were past their date.` };
  } catch (e) {
    return fail(e);
  }
}

/* Saved prompts */

const promptSchema = z.object({ id: z.string().max(64).optional(), title: z.string().max(PROMPT_LIMITS.title), body: z.string().trim().min(1).max(PROMPT_LIMITS.body) });

export async function keepPrompt(input: z.input<typeof promptSchema>): Promise<ActionResult<{ id: string; prompts: SavedPrompt[] }>> {
  try {
    const actor = await requireActorApi();
    const parsed = promptSchema.safeParse(input);
    if (!parsed.success) return { ok: false, error: `Write a prompt of up to ${PROMPT_LIMITS.body.toLocaleString("en-US")} characters.` };
    const out = await savePrompt(actor, parsed.data);
    revalidatePath("/prompts");
    return {
      ok: true,
      data: { id: out.id, prompts: await listPrompts(actor) },
      message: out.created ? "Prompt saved." : parsed.data.id ? "Changes saved." : "You already have this prompt.",
    };
  } catch (e) {
    return fail(e);
  }
}

export async function togglePromptPin(id: string, pinned: boolean): Promise<ActionResult> {
  try {
    await pinPrompt(await requireActorApi(), z.string().max(64).parse(id), z.boolean().parse(pinned));
    revalidatePath("/prompts");
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function removePrompt(id: string): Promise<ActionResult> {
  try {
    await deletePrompt(await requireActorApi(), z.string().max(64).parse(id));
    revalidatePath("/prompts");
    return { ok: true, message: "Prompt deleted." };
  } catch (e) {
    return fail(e);
  }
}

export async function usedPrompt(id: string): Promise<void> {
  const actor = await requireActorApi().catch(() => null);
  if (actor) await markPromptUsed(actor, z.string().max(64).parse(id));
}
