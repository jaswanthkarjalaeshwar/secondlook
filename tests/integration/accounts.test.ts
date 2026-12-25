import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eraseLearnerData, purgeExpired } from "@/server/admin/lifecycle";
import { createDepartment, createTeam, exportLearnerData, people, setProfile, setStatus, updateRetention } from "@/server/admin/service";
import {
  accountSecurity,
  cancelInvite,
  changePassword,
  invitePerson,
  issueLink,
  passwordProblem,
  readLink,
  redeemLink,
  signOutOthers,
  type InviteInput,
} from "@/server/auth/accounts";
import type { Actor } from "@/server/auth/permissions";
import { createSession, loadActor, verifyPassword } from "@/server/auth/session";
import { createPgliteDb, getDb, schema, setDbForTests } from "@/server/db/client";
import { ensureSeeded } from "@/server/db/seed";
import { deletePrompt, listPrompts, markPromptUsed, pinPrompt, savePrompt } from "@/server/prompts/service";
import { PROMPT_LIMITS, STARTER_PROMPTS } from "@/server/prompts/starters";

/** Joining, signing in, saved prompts and removal of data, against a real PostgreSQL engine. */

let close: () => Promise<void>;
let admin: Actor, otherAdmin: Actor, learner: Actor, colleague: Actor, manager: Actor;
const GOOD = "correct horse battery";
const denied = (status: number) => expect.objectContaining({ status });

async function actorFor(email: string): Promise<Actor> {
  const db = await getDb();
  const [u] = await db.select().from(schema.users).where(eq(schema.users.email, email));
  return (await loadActor(db, u.id, "password"))!;
}
const invite = (over: Partial<InviteInput> = {}) =>
  invitePerson(admin, { name: "Lena Ortiz", email: "lena.ortiz@atlas.example", title: "Analyst", departmentId: "dept_finance", roleKey: "learner", ...over });

beforeAll(async () => {
  const handle = await createPgliteDb();
  setDbForTests(handle);
  close = handle.close;
  await ensureSeeded(handle.db);
  admin = await actorFor("morgan.ellis@atlas.example");
  otherAdmin = await actorFor("ingrid.solberg@borealis.example");
  learner = await actorFor("sam.rivera@atlas.example");
  colleague = await actorFor("priya.nair@atlas.example");
  manager = await actorFor("gregor.voss@atlas.example");
});
afterAll(async () => {
  setDbForTests(null);
  await close();
});

describe("invitations and password links", () => {
  it("lets an invited person choose a password once, and gives them their department's workspace", async () => {
    const { token, userId } = await invite();
    const db = await getDb();
    expect(await loadActor(db, userId, "password")).toBeNull();
    // Only a hash is stored, so a copy of the table cannot be used to sign in.
    const links = await db.select().from(schema.accountLinks).where(eq(schema.accountLinks.userId, userId));
    expect(links).toHaveLength(1);
    expect(JSON.stringify(links)).not.toContain(token);

    // Looking at the page does not use the link up: chat apps open links to preview them.
    expect(await readLink(token)).toMatchObject({ purpose: "invite", email: "lena.ortiz@atlas.example", org: "Atlas" });
    expect(await readLink(token)).not.toBeNull();
    expect(await redeemLink(token, "short")).toMatchObject({ ok: false });
    expect(await redeemLink(token, GOOD)).toEqual({ ok: true, userId });
    expect(await redeemLink(token, GOOD)).toMatchObject({ ok: false });
    expect(await readLink(token)).toBeNull();
    const joined = (await loadActor(db, userId, "password"))!;
    expect(joined.verticals).toEqual(["finance"]);
    expect(joined.roles.map((r) => r.key)).toEqual(["learner"]);
  });

  it("replaces an older link, expires links, and withdraws an invitation completely", async () => {
    const db = await getDb();
    const first = await invite({ email: "temp.one@atlas.example" });
    const second = await issueLink(admin, first.userId);
    expect(second.purpose).toBe("invite");
    expect(await readLink(first.token)).toBeNull();
    expect(await readLink(second.token)).not.toBeNull();
    await db
      .update(schema.accountLinks)
      .set({ expiresAt: new Date(Date.now() - 1000) })
      .where(eq(schema.accountLinks.userId, first.userId));
    expect(await redeemLink(second.token, GOOD)).toMatchObject({ ok: false });
    await cancelInvite(admin, first.userId);
    expect(await db.select().from(schema.users).where(eq(schema.users.id, first.userId))).toHaveLength(0);
    await expect(cancelInvite(admin, learner.userId)).rejects.toEqual(denied(403));
  });

  it("resets a password, signs the person out everywhere, and refuses suspended accounts", async () => {
    const db = await getDb();
    await createSession(db, learner.userId, "password");
    const { token, purpose } = await issueLink(admin, learner.userId);
    expect(purpose).toBe("reset");
    expect(await redeemLink(token, GOOD)).toMatchObject({ ok: true });
    expect(await accountSecurity(learner)).toEqual({ hasPassword: true, sessions: 0 });
    const held = await issueLink(admin, colleague.userId);
    await setStatus(admin, colleague.userId, "suspended");
    expect(await readLink(held.token)).toBeNull();
    await expect(issueLink(admin, colleague.userId)).rejects.toEqual(denied(403));
    await setStatus(admin, colleague.userId, "active");
  });

  it("is limited to administrators, to one organization, and never grants a higher role", async () => {
    await expect(invitePerson(learner, { name: "No", email: "no@atlas.example", title: "", departmentId: null, roleKey: "org_admin" })).rejects.toEqual(denied(403));
    await expect(issueLink(manager, learner.userId)).rejects.toEqual(denied(403));
    await expect(issueLink(otherAdmin, learner.userId)).rejects.toEqual(denied(404));
    await expect(invite({ email: "a@atlas.example", roleKey: "platform_admin" })).rejects.toEqual(denied(403));
    await expect(invite({ email: "a@atlas.example", departmentId: null })).rejects.toEqual(denied(403));
    await expect(invite({ email: "PRIYA.NAIR@atlas.example" })).rejects.toEqual(denied(403));
    // An organization administrator may not take over a platform administrator's account.
    const db = await getDb();
    await db.insert(schema.roleGrants).values({ id: "grt_test_platform", orgId: admin.orgId, userId: manager.userId, roleId: "role_platform_admin" });
    await expect(issueLink(admin, manager.userId)).rejects.toEqual(denied(403));
    await db.delete(schema.roleGrants).where(eq(schema.roleGrants.id, "grt_test_platform"));
  });

  it("changes a password only with the current one, and keeps just this device signed in", async () => {
    const db = await getDb();
    await createSession(db, learner.userId, "password");
    await createSession(db, learner.userId, "password");
    const [keep] = await db.select().from(schema.sessions).where(eq(schema.sessions.userId, learner.userId));
    await expect(changePassword(learner, "wrong password", "another good phrase", keep.id)).rejects.toEqual(denied(403));
    await changePassword(learner, GOOD, "another good phrase", keep.id);
    const [user] = await db.select().from(schema.users).where(eq(schema.users.id, learner.userId));
    expect(await verifyPassword("another good phrase", user.passwordHash!)).toBe(true);
    expect((await accountSecurity(learner)).sessions).toBe(1);
    await createSession(db, learner.userId, "password");
    expect(await signOutOthers(learner, keep.id)).toBe(1);
    expect(passwordProblem("aaaaaaaaaaaaaa", "x@y.example")).toMatch(/repetitive/);
  });
});

describe("departments, teams and profiles", () => {
  it("moves a person and their primary workspace, inside the organization only", async () => {
    const dept = await createDepartment(admin, "engineering", "Data Platform");
    const team = await createTeam(admin, dept, "Pipelines");
    await expect(createTeam(admin, dept, "pipelines")).rejects.toEqual(denied(403));
    await expect(createTeam(otherAdmin, dept, "Elsewhere")).rejects.toEqual(denied(404));
    await setProfile(admin, colleague.userId, { name: "Priya Nair", title: "Data Analyst", departmentId: dept, teamId: team });
    expect((await actorFor("priya.nair@atlas.example")).verticals).toEqual(["engineering"]);
    await expect(setProfile(admin, colleague.userId, { name: "Priya Nair", title: "", departmentId: "dept_finance", teamId: team })).rejects.toEqual(denied(404));
    await expect(setProfile(otherAdmin, colleague.userId, { name: "X", title: "", departmentId: null, teamId: null })).rejects.toEqual(denied(404));
    await setProfile(admin, colleague.userId, { name: "Priya Nair", title: "Accounts Payable Analyst", departmentId: "dept_finance", teamId: null });
    expect((await people(admin)).teams.map((t) => t.name)).toContain("Pipelines");
  });
});

describe("saved prompts", () => {
  it("keeps a prompt once, pinned prompts first, and only for its owner", async () => {
    const a = await savePrompt(colleague, { title: "", body: "  What would change your mind?\nBe specific. " });
    expect(a.created).toBe(true);
    expect((await savePrompt(colleague, { title: "Again", body: "What would change your mind?\nBe specific." })).created).toBe(false);
    const b = await savePrompt(colleague, { title: STARTER_PROMPTS[0].title, body: STARTER_PROMPTS[0].body });
    await markPromptUsed(colleague, b.id);
    await pinPrompt(colleague, a.id, true);
    expect((await listPrompts(colleague)).map((p) => [p.title, p.pinned, p.uses])).toEqual([
      ["What would change your mind?", true, 0],
      [STARTER_PROMPTS[0].title, false, 1],
    ]);
    await savePrompt(colleague, { id: b.id, title: "Sources", body: "List your sources." });
    expect((await listPrompts(colleague)).map((p) => p.title)).toContain("Sources");

    expect(await listPrompts(manager)).toEqual([]);
    for (const stranger of [manager, otherAdmin]) {
      await expect(savePrompt(stranger, { id: b.id, title: "Mine now", body: "x" })).rejects.toBeTruthy();
      await expect(deletePrompt(stranger, b.id)).rejects.toEqual(denied(404));
    }
    expect((await exportLearnerData(colleague, colleague.userId)).savedPrompts).toHaveLength(2);
    await deletePrompt(colleague, b.id);
    expect(await listPrompts(colleague)).toHaveLength(1);
  });

  it("offers starters that fit the limits and can be saved as they are", () => {
    for (const s of STARTER_PROMPTS) {
      expect(s.title.length).toBeLessThanOrEqual(PROMPT_LIMITS.title);
      expect(s.body.length).toBeLessThanOrEqual(PROMPT_LIMITS.body);
    }
  });
});

describe("keeping and erasing data", () => {
  it("removes only what is past the organization's retention date", async () => {
    const db = await getDb();
    const day = 86_400_000;
    const span = (id: string, orgId: string, ageDays: number) => ({
      id,
      orgId,
      traceId: id,
      name: "test",
      kind: "llm" as const,
      status: "ok" as const,
      startedAt: new Date(Date.now() - ageDays * day),
      durationMs: 1,
      attrs: {},
    });
    await db.insert(schema.traceSpans).values([span("spn_old", admin.orgId, 40), span("spn_new", admin.orgId, 2), span("spn_other", otherAdmin.orgId, 40)]);
    await updateRetention(admin, { minCohortSize: 5, traceRetentionDays: 60, learnerMemoryRetentionDays: 180, conversationRetentionDays: 90 });
    await purgeExpired();
    const left = async () => (await db.select({ id: schema.traceSpans.id }).from(schema.traceSpans)).map((r) => r.id);
    expect(await left()).toEqual(expect.arrayContaining(["spn_old", "spn_new"]));
    expect(await left()).not.toContain("spn_other");
    await updateRetention(admin, { minCohortSize: 5, traceRetentionDays: 30, learnerMemoryRetentionDays: 180, conversationRetentionDays: 90 });
    expect((await purgeExpired()).traces).toBeGreaterThan(0);
    expect(await left()).toContain("spn_new");
    expect(await left()).not.toContain("spn_old");
  });

  it("erases everything a person produced, and with the account their identity too", async () => {
    const db = await getDb();
    const mine = (t: typeof schema.runs | typeof schema.savedPrompts | typeof schema.learnerMemory) => db.select().from(t).where(eq(t.userId, learner.userId));
    await savePrompt(learner, { title: "Keep", body: "Keep this one." });
    expect((await mine(schema.runs)).length).toBeGreaterThan(0);
    await expect(eraseLearnerData(manager, learner.userId, { account: false })).rejects.toEqual(denied(403));
    await expect(eraseLearnerData(otherAdmin, learner.userId, { account: false })).rejects.toEqual(denied(404));
    await expect(eraseLearnerData(admin, admin.userId, { account: false })).rejects.toEqual(denied(403));

    const before = (await mine(schema.runs)).map((r) => r.id);
    const out = await eraseLearnerData(admin, learner.userId, { account: false });
    expect(out.sessions).toBe(before.length);
    for (const t of [schema.runs, schema.savedPrompts, schema.learnerMemory]) expect(await mine(t)).toHaveLength(0);
    for (const t of [schema.runEvents, schema.assessments, schema.chatMessages]) {
      const rows = await db.select({ runId: t.runId }).from(t);
      expect(rows.some((r) => before.includes(r.runId))).toBe(false);
    }
    const assigned = await db.select().from(schema.assignmentLearners).where(eq(schema.assignmentLearners.userId, learner.userId));
    expect(assigned.length).toBeGreaterThan(0);
    expect(assigned.every((a) => a.status === "assigned" && a.completedRunId === null)).toBe(true);

    await eraseLearnerData(admin, learner.userId, { account: true });
    const [gone] = await db.select().from(schema.users).where(eq(schema.users.id, learner.userId));
    expect(gone).toMatchObject({ name: "Former employee", status: "suspended", passwordHash: null, departmentId: null });
    expect(JSON.stringify(gone)).not.toMatch(/rivera/i);
    expect(await loadActor(db, learner.userId, "password")).toBeNull();
    const [entry] = await db
      .select()
      .from(schema.auditEvents)
      .where(and(eq(schema.auditEvents.action, "privacy.erase_account"), eq(schema.auditEvents.target, learner.userId)));
    expect(entry.actorId).toBe(admin.userId);
  });
});
