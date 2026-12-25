import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { assertCan, AuthError, can, managedDepartments, type Actor } from "../auth/permissions";
import { audit } from "../content/service";
import { getDb, schema } from "../db/client";
import { newId } from "../ids";
import { postgresMemory } from "../memory/learner";
import { forgetConversationMemory } from "../memory/session";
import { VERTICALS, type Vertical } from "../sim/definition";

/** Assignments, people and privacy operations. All scoped to the actor's organization. */

export type AssignmentInput = { scenarioId: string; mode: "practice" | "assessment"; targetType: "department" | "team" | "role" | "user"; targetId: string; dueAt: Date | null };

export async function assignmentTargets(actor: Actor) {
  assertCan(actor, "assignment.manage");
  const db = await getDb();
  const managed = managedDepartments(actor);
  const inScope = (d: string | null) => managed === null || (d !== null && managed.includes(d));
  const departments = (await db.select().from(schema.departments).where(eq(schema.departments.orgId, actor.orgId))).filter((d) => inScope(d.id));
  const teams = (await db.select().from(schema.teams).where(eq(schema.teams.orgId, actor.orgId))).filter((t) => inScope(t.departmentId));
  const users = (
    await db
      .select({ id: schema.users.id, name: schema.users.name, title: schema.users.title, departmentId: schema.users.departmentId })
      .from(schema.users)
      .where(and(eq(schema.users.orgId, actor.orgId), eq(schema.users.status, "active")))
  ).filter((u) => inScope(u.departmentId));
  const scenarios = (await db.select().from(schema.scenarios).where(eq(schema.scenarios.orgId, actor.orgId))).filter(
    (s) => s.publishedVersionId && !s.retiredAt && departments.some((d) => d.vertical === s.vertical),
  );
  const titles = [...new Set(users.map((u) => u.title))].sort();
  scenarios.sort((a, b) => a.vertical.localeCompare(b.vertical) || a.title.localeCompare(b.title));
  return { departments, teams, users, scenarios, titles };
}

export async function createAssignment(actor: Actor, input: AssignmentInput): Promise<{ id: string; learners: number }> {
  assertCan(actor, "assignment.manage");
  const db = await getDb();
  const t = await assignmentTargets(actor);
  const scenario = t.scenarios.find((s) => s.id === input.scenarioId);
  if (!scenario) throw new AuthError(404, "Choose a published scenario from a department you manage.");

  let learners: typeof t.users;
  let label: string;
  if (input.targetType === "department") {
    const d = t.departments.find((x) => x.id === input.targetId);
    if (!d) throw new AuthError(403, "That department is outside your scope.");
    learners = t.users.filter((u) => u.departmentId === d.id);
    label = d.name;
  } else if (input.targetType === "team") {
    const team = t.teams.find((x) => x.id === input.targetId);
    if (!team) throw new AuthError(403, "That team is outside your scope.");
    const members = await db
      .select({ id: schema.users.id })
      .from(schema.users)
      .where(and(eq(schema.users.orgId, actor.orgId), eq(schema.users.teamId, team.id)));
    learners = t.users.filter((u) => members.some((m) => m.id === u.id));
    label = team.name;
  } else if (input.targetType === "role") {
    learners = t.users.filter((u) => u.title === input.targetId);
    label = input.targetId;
  } else {
    learners = t.users.filter((u) => u.id === input.targetId);
    label = learners[0]?.name ?? "";
  }
  // A scenario only goes to people whose department matches its vertical.
  const deptVertical = new Map(t.departments.map((d) => [d.id, d.vertical]));
  learners = learners.filter((u) => u.departmentId && deptVertical.get(u.departmentId) === scenario.vertical);
  if (learners.length === 0) throw new AuthError(403, "Nobody in that selection can take this scenario.");

  const id = newId("asg");
  await db.transaction(async (tx) => {
    await tx.insert(schema.assignments).values({
      id,
      orgId: actor.orgId,
      scenarioId: scenario.id,
      mode: input.mode,
      targetType: input.targetType,
      targetId: input.targetId,
      targetLabel: label,
      assignedBy: actor.userId,
      dueAt: input.dueAt,
    });
    await tx.insert(schema.assignmentLearners).values(learners.map((u) => ({ assignmentId: id, userId: u.id, orgId: actor.orgId })));
  });
  await audit(actor, "assignment.create", id, { scenarioId: scenario.id, targetType: input.targetType, learners: learners.length });
  return { id, learners: learners.length };
}

export async function listAssignments(actor: Actor) {
  assertCan(actor, "assignment.manage");
  const db = await getDb();
  const t = await assignmentTargets(actor);
  const scopeUsers = new Set(t.users.map((u) => u.id));
  const rows = await db
    .select({ a: schema.assignments, title: schema.scenarios.title, vertical: schema.scenarios.vertical })
    .from(schema.assignments)
    .innerJoin(schema.scenarios, eq(schema.scenarios.id, schema.assignments.scenarioId))
    .where(eq(schema.assignments.orgId, actor.orgId))
    .orderBy(desc(schema.assignments.createdAt));
  const learners = rows.length
    ? await db
        .select()
        .from(schema.assignmentLearners)
        .where(
          inArray(
            schema.assignmentLearners.assignmentId,
            rows.map((r) => r.a.id),
          ),
        )
    : [];
  return rows
    .map((r) => {
      const mine = learners.filter((l) => l.assignmentId === r.a.id && scopeUsers.has(l.userId));
      return {
        ...r.a,
        title: r.title,
        vertical: r.vertical,
        total: mine.length,
        completed: mine.filter((l) => l.status === "completed").length,
        inProgress: mine.filter((l) => l.status === "in_progress").length,
        learners: mine.map((l) => ({ name: t.users.find((u) => u.id === l.userId)?.name ?? "", status: l.status })),
      };
    })
    .filter((r) => r.total > 0);
}

export async function myAssignments(actor: Actor) {
  const db = await getDb();
  return db
    .select({
      assignmentId: schema.assignments.id,
      scenarioId: schema.assignments.scenarioId,
      mode: schema.assignments.mode,
      dueAt: schema.assignments.dueAt,
      status: schema.assignmentLearners.status,
      title: schema.scenarios.title,
      vertical: schema.scenarios.vertical,
      completedRunId: schema.assignmentLearners.completedRunId,
    })
    .from(schema.assignmentLearners)
    .innerJoin(schema.assignments, eq(schema.assignments.id, schema.assignmentLearners.assignmentId))
    .innerJoin(schema.scenarios, eq(schema.scenarios.id, schema.assignments.scenarioId))
    .where(and(eq(schema.assignmentLearners.userId, actor.userId), eq(schema.assignmentLearners.orgId, actor.orgId)));
}

export async function people(actor: Actor) {
  assertCan(actor, "users.manage");
  const db = await getDb();
  const users = await db.select().from(schema.users).where(eq(schema.users.orgId, actor.orgId));
  const grants = await db
    .select({ g: schema.roleGrants, key: schema.roles.key, name: schema.roles.name })
    .from(schema.roleGrants)
    .innerJoin(schema.roles, eq(schema.roles.id, schema.roleGrants.roleId))
    .where(eq(schema.roleGrants.orgId, actor.orgId));
  const extra = await db
    .select()
    .from(schema.userVerticals)
    .where(
      inArray(
        schema.userVerticals.userId,
        users.map((u) => u.id),
      ),
    );
  const departments = await db.select().from(schema.departments).where(eq(schema.departments.orgId, actor.orgId));
  const roles = await db.select().from(schema.roles);
  const permissions = await db.select().from(schema.rolePermissions);
  return {
    users: users
      .map((u) => ({
        id: u.id,
        name: u.name,
        email: u.email,
        title: u.title,
        status: u.status,
        departmentId: u.departmentId,
        teamId: u.teamId,
        primaryVertical: u.primaryVertical,
        roles: grants.filter((g) => g.g.userId === u.id).map((g) => ({ key: g.key, name: g.name, departmentId: g.g.departmentId })),
        extraVerticals: extra.filter((e) => e.userId === u.id).map((e) => e.vertical),
      }))
      .sort((a, b) => a.name.localeCompare(b.name)),
    departments,
    teams: await db.select().from(schema.teams).where(eq(schema.teams.orgId, actor.orgId)),
    roles: roles.map((r) => ({ ...r, permissions: permissions.filter((p) => p.roleId === r.id).map((p) => p.permission) })),
  };
}

async function targetUser(actor: Actor, userId: string) {
  const db = await getDb();
  const [u] = await db
    .select()
    .from(schema.users)
    .where(and(eq(schema.users.id, userId), eq(schema.users.orgId, actor.orgId)));
  if (!u) throw new AuthError(404, "User not found.");
  return u;
}

export async function setRole(actor: Actor, userId: string, roleKey: string, enabled: boolean, departmentId: string | null) {
  assertCan(actor, "users.manage");
  const db = await getDb();
  const user = await targetUser(actor, userId);
  const [role] = await db.select().from(schema.roles).where(eq(schema.roles.key, roleKey));
  if (!role) throw new AuthError(404, "Role not found.");
  if (role.key === "platform_admin" && !actor.roles.some((r) => r.key === "platform_admin")) throw new AuthError(403, "Only a platform administrator can grant that role.");
  if (!enabled && userId === actor.userId && role.key === "org_admin") throw new AuthError(403, "You cannot remove your own administrator role.");
  if (role.key === "dept_manager") {
    departmentId ??= user.departmentId;
    if (!departmentId) throw new AuthError(403, "A department manager must belong to a department.");
    const [dept] = await db
      .select()
      .from(schema.departments)
      .where(and(eq(schema.departments.id, departmentId), eq(schema.departments.orgId, actor.orgId)));
    if (!dept) throw new AuthError(404, "Department not found.");
  } else departmentId = null;

  await db.delete(schema.roleGrants).where(and(eq(schema.roleGrants.userId, userId), eq(schema.roleGrants.roleId, role.id), eq(schema.roleGrants.orgId, actor.orgId)));
  if (enabled) await db.insert(schema.roleGrants).values({ id: newId("grt"), orgId: actor.orgId, userId, roleId: role.id, departmentId });
  await audit(actor, enabled ? "role.grant" : "role.revoke", userId, { role: role.key, departmentId });
}

export async function setExtraVertical(actor: Actor, userId: string, vertical: string, enabled: boolean) {
  assertCan(actor, "users.manage");
  if (!(VERTICALS as readonly string[]).includes(vertical)) throw new AuthError(404, "Unknown vertical.");
  await targetUser(actor, userId);
  const db = await getDb();
  await db.delete(schema.userVerticals).where(and(eq(schema.userVerticals.userId, userId), eq(schema.userVerticals.vertical, vertical)));
  if (enabled) await db.insert(schema.userVerticals).values({ userId, vertical });
  await audit(actor, "vertical.set", userId, { vertical, enabled });
}

export async function setStatus(actor: Actor, userId: string, status: "active" | "suspended") {
  assertCan(actor, "users.manage");
  if (userId === actor.userId) throw new AuthError(403, "You cannot suspend your own account.");
  const user = await targetUser(actor, userId);
  if (user.status === "invited") throw new AuthError(403, "This person has not joined yet. Cancel the invitation instead.");
  const db = await getDb();
  await db.update(schema.users).set({ status }).where(eq(schema.users.id, userId));
  if (status === "suspended") await db.delete(schema.sessions).where(eq(schema.sessions.userId, userId));
  await audit(actor, "user.status", userId, { status });
}

/** Name, job title and place in the organization. The department decides the primary workspace. */
export async function setProfile(actor: Actor, userId: string, input: { name: string; title: string; departmentId: string | null; teamId: string | null }) {
  assertCan(actor, "users.manage");
  const user = await targetUser(actor, userId);
  const db = await getDb();
  let vertical: string | null = null;
  if (input.departmentId) {
    const [dept] = await db
      .select()
      .from(schema.departments)
      .where(and(eq(schema.departments.id, input.departmentId), eq(schema.departments.orgId, actor.orgId)));
    if (!dept) throw new AuthError(404, "Department not found.");
    vertical = dept.vertical;
  }
  if (input.teamId) {
    const [team] = await db
      .select()
      .from(schema.teams)
      .where(and(eq(schema.teams.id, input.teamId), eq(schema.teams.orgId, actor.orgId)));
    if (!team || team.departmentId !== input.departmentId) throw new AuthError(404, "Choose a team in that department.");
  }
  const moved = user.departmentId !== input.departmentId;
  await db
    .update(schema.users)
    .set({ name: input.name, title: input.title, departmentId: input.departmentId, teamId: input.teamId, ...(moved ? { primaryVertical: vertical } : {}) })
    .where(eq(schema.users.id, userId));
  await audit(actor, "user.profile", userId, { departmentId: input.departmentId, teamId: input.teamId });
}

export async function createDepartment(actor: Actor, vertical: Vertical, name: string) {
  assertCan(actor, "users.manage");
  const db = await getDb();
  const mine = await db.select().from(schema.departments).where(eq(schema.departments.orgId, actor.orgId));
  if (mine.some((d) => d.name.toLowerCase() === name.toLowerCase())) throw new AuthError(403, "There is already a department with that name.");
  const id = newId("dep");
  await db.insert(schema.departments).values({ id, orgId: actor.orgId, name, vertical });
  await audit(actor, "department.create", id, { vertical });
  return id;
}

export async function createTeam(actor: Actor, departmentId: string, name: string) {
  assertCan(actor, "users.manage");
  const db = await getDb();
  const [dept] = await db
    .select()
    .from(schema.departments)
    .where(and(eq(schema.departments.id, departmentId), eq(schema.departments.orgId, actor.orgId)));
  if (!dept) throw new AuthError(404, "Department not found.");
  const mine = await db.select().from(schema.teams).where(eq(schema.teams.departmentId, departmentId));
  if (mine.some((t) => t.name.toLowerCase() === name.toLowerCase())) throw new AuthError(403, "That department already has a team with this name.");
  const id = newId("tem");
  await db.insert(schema.teams).values({ id, orgId: actor.orgId, departmentId, name });
  await audit(actor, "team.create", id, { departmentId });
  return id;
}

/** A learner may export or clear their own data; privacy.manage may do so for anyone in the org. */
function assertPrivacy(actor: Actor, userId: string) {
  if (userId !== actor.userId && !can(actor, "privacy.manage")) throw new AuthError(403, "You do not have access to this.");
}

export async function exportLearnerData(actor: Actor, userId: string) {
  assertPrivacy(actor, userId);
  const user = await targetUser(actor, userId);
  const db = await getDb();
  const runs = await db
    .select()
    .from(schema.runs)
    .where(and(eq(schema.runs.userId, userId), eq(schema.runs.orgId, actor.orgId)));
  const assessments = await db
    .select()
    .from(schema.assessments)
    .where(and(eq(schema.assessments.userId, userId), eq(schema.assessments.orgId, actor.orgId)));
  const memory = await postgresMemory.recall(actor.orgId, userId);
  const runIds = runs.map((r) => r.id);
  const conversations = runIds.length
    ? await db
        .select({
          runId: schema.chatMessages.runId,
          role: schema.chatMessages.role,
          text: schema.chatMessages.text,
          meta: schema.chatMessages.meta,
          at: schema.chatMessages.createdAt,
        })
        .from(schema.chatMessages)
        .where(and(eq(schema.chatMessages.orgId, actor.orgId), inArray(schema.chatMessages.runId, runIds)))
        .orderBy(asc(schema.chatMessages.createdAt))
    : [];
  const prompts = await db
    .select({ title: schema.savedPrompts.title, body: schema.savedPrompts.body, createdAt: schema.savedPrompts.createdAt })
    .from(schema.savedPrompts)
    .where(and(eq(schema.savedPrompts.orgId, actor.orgId), eq(schema.savedPrompts.userId, userId)));
  await audit(actor, "privacy.export", userId);
  return {
    exportedAt: new Date().toISOString(),
    user: { id: user.id, name: user.name, email: user.email, title: user.title },
    runs: runs.map((r) => ({
      id: r.id,
      scenarioId: r.scenarioId,
      mode: r.mode,
      status: r.status,
      startedAt: r.startedAt,
      endedAt: r.endedAt,
      decision: (r.state as { decision?: unknown }).decision ?? null,
    })),
    assessments: assessments.map((a) => ({ runId: a.runId, score: a.score, reliance: a.reliance, rubricVersion: a.rubricVersion, criteria: a.criteria, createdAt: a.createdAt })),
    learnerMemory: memory,
    conversations,
    savedPrompts: prompts,
  };
}

/** Removes both learner coaching notes and the learner's stored chat turns. Results are kept. */
export async function forgetLearnerMemory(actor: Actor, userId: string): Promise<{ notes: number; conversations: number }> {
  assertPrivacy(actor, userId);
  await targetUser(actor, userId);
  const notes = await postgresMemory.forget(actor.orgId, userId);
  const conversations = await forgetConversationMemory(actor.orgId, userId);
  await audit(actor, "privacy.forget_memory", userId, { notes, conversations });
  return { notes, conversations };
}

export async function updateRetention(
  actor: Actor,
  patch: { minCohortSize: number; traceRetentionDays: number; learnerMemoryRetentionDays: number; conversationRetentionDays: number },
) {
  assertCan(actor, "privacy.manage");
  const db = await getDb();
  const [org] = await db.select().from(schema.organizations).where(eq(schema.organizations.id, actor.orgId));
  const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, Math.round(v)));
  const settings = {
    ...org.settings,
    minCohortSize: clamp(patch.minCohortSize, 3, 50),
    traceRetentionDays: clamp(patch.traceRetentionDays, 1, 365),
    learnerMemoryRetentionDays: clamp(patch.learnerMemoryRetentionDays, 7, 730),
    conversationRetentionDays: clamp(patch.conversationRetentionDays, 1, 365),
  };
  await db.update(schema.organizations).set({ settings }).where(eq(schema.organizations.id, actor.orgId));
  await audit(actor, "org.settings", actor.orgId, settings);
  return settings;
}

export async function completeOnboarding(actor: Actor, vertical: Vertical | null) {
  const db = await getDb();
  // Only people without a department-assigned vertical may choose one, and only from those they were granted.
  const patch: { onboardedAt: Date; primaryVertical?: string } = { onboardedAt: new Date() };
  if (vertical && !actor.primaryVertical && actor.verticals.includes(vertical)) patch.primaryVertical = vertical;
  await db.update(schema.users).set(patch).where(eq(schema.users.id, actor.userId));
}
