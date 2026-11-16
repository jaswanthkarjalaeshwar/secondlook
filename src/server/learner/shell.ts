import { and, desc, eq, inArray } from "drizzle-orm";
import { myAssignments } from "../admin/service";
import { can, type Actor } from "../auth/permissions";
import { getDb, schema } from "../db/client";
import { fmtDay } from "./format";

export type ShellNotification = { id: string; title: string; detail: string; href: string; kind: "assignment" | "session" | "review" | "result" };

/**
 * What the application shell shows around every page: where the person sits in the organization,
 * the session they have open, their assigned-work progress, and things waiting for them.
 * Everything is read from persisted rows for this actor; nothing is invented for display.
 */
export async function shellContext(actor: Actor) {
  const db = await getDb();
  const [org] = await db
    .select({ name: schema.organizations.name, settings: schema.organizations.settings })
    .from(schema.organizations)
    .where(eq(schema.organizations.id, actor.orgId));
  const [department] = actor.departmentId ? await db.select({ name: schema.departments.name }).from(schema.departments).where(eq(schema.departments.id, actor.departmentId)) : [];

  const open = await db
    .select({ id: schema.runs.id, status: schema.runs.status, mode: schema.runs.mode, title: schema.scenarios.title, startedAt: schema.runs.startedAt })
    .from(schema.runs)
    .innerJoin(schema.scenarios, eq(schema.scenarios.id, schema.runs.scenarioId))
    .where(and(eq(schema.runs.orgId, actor.orgId), eq(schema.runs.userId, actor.userId), inArray(schema.runs.status, ["active", "paused"])))
    .orderBy(desc(schema.runs.startedAt));

  const assignments = await myAssignments(actor);
  const notifications: ShellNotification[] = [];

  for (const r of open)
    notifications.push({
      id: `run:${r.id}`,
      kind: "session",
      title: `${r.status === "paused" ? "Paused" : "In progress"}: ${r.title}`,
      detail: r.mode === "assessment" ? "Scored assessment. Pick up where you left off." : "Practice session. Pick up where you left off.",
      href: `/run/${r.id}`,
    });

  for (const a of assignments.filter((x) => x.status === "assigned"))
    notifications.push({
      id: `asg:${a.assignmentId}`,
      kind: "assignment",
      title: `Assigned: ${a.title}`,
      detail: `${a.mode === "assessment" ? "Scored assessment" : "Practice"}${a.dueAt ? `, due ${fmtDay(a.dueAt)}` : ""}`,
      href: `/library?open=${a.scenarioId}`,
    });

  if (can(actor, "content.review") || can(actor, "content.author")) {
    const working = await db
      .select({
        id: schema.scenarioVersions.id,
        scenarioId: schema.scenarioVersions.scenarioId,
        status: schema.scenarioVersions.status,
        createdBy: schema.scenarioVersions.createdBy,
        version: schema.scenarioVersions.version,
        title: schema.scenarios.title,
      })
      .from(schema.scenarioVersions)
      .innerJoin(schema.scenarios, eq(schema.scenarios.id, schema.scenarioVersions.scenarioId))
      .where(and(eq(schema.scenarioVersions.orgId, actor.orgId), inArray(schema.scenarioVersions.status, ["in_review", "changes_requested"])));
    for (const v of working) {
      if (v.status === "in_review" && can(actor, "content.review") && v.createdBy !== actor.userId)
        notifications.push({ id: `rev:${v.id}`, kind: "review", title: `Waiting for your review: ${v.title}`, detail: `Version ${v.version}`, href: `/studio/${v.scenarioId}` });
      if (v.status === "changes_requested" && v.createdBy === actor.userId)
        notifications.push({
          id: `chg:${v.id}`,
          kind: "review",
          title: `Changes requested: ${v.title}`,
          detail: `Version ${v.version} was returned by the reviewer`,
          href: `/studio/${v.scenarioId}`,
        });
    }
  }

  const recent = await db
    .select({ runId: schema.assessments.runId, score: schema.assessments.score, at: schema.assessments.createdAt, title: schema.scenarios.title })
    .from(schema.assessments)
    .innerJoin(schema.scenarios, eq(schema.scenarios.id, schema.assessments.scenarioId))
    .where(and(eq(schema.assessments.orgId, actor.orgId), eq(schema.assessments.userId, actor.userId), eq(schema.assessments.exploration, false)))
    .orderBy(desc(schema.assessments.createdAt))
    .limit(1);
  for (const r of recent)
    if (Date.now() - +r.at < 7 * 86_400_000)
      notifications.push({
        id: `res:${r.runId}`,
        kind: "result",
        title: `Result ready: ${r.title}`,
        detail: `Score ${r.score} of 100. Open the replay to see why.`,
        href: `/run/${r.runId}/review`,
      });

  return {
    orgName: org?.name ?? "",
    synthetic: !!org?.settings.synthetic,
    department: department?.name ?? null,
    roleNames: [...new Set(actor.roles.map((r) => r.name))],
    activeRun: open[0] ? { id: open[0].id, title: open[0].title, status: open[0].status as "active" | "paused" } : null,
    progress: assignments.length ? { done: assignments.filter((a) => a.status === "completed").length, total: assignments.length } : null,
    notifications,
  };
}

export type ShellContext = Awaited<ReturnType<typeof shellContext>>;
