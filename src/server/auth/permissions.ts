import type { Vertical } from "../sim/definition";

/**
 * Permission keys. Roles are rows in the database that map to these keys (see seed), so a new
 * role or a changed role is a data change. Code checks permissions, never role names.
 */
export const PERMISSIONS = {
  "sim.play": "Play simulations in permitted verticals",
  "team.view": "See aggregate results for managed departments",
  "assignment.manage": "Assign simulations and track completion",
  "analytics.view_org": "See organization-wide analytics",
  "users.manage": "Manage users, departments and role grants",
  "content.author": "Create and edit scenario drafts",
  "content.review": "Approve, publish and retire scenarios",
  "aiops.view": "Inspect AI operations, traces and cost",
  "privacy.manage": "Export or delete learner data and set retention",
} as const;

export type Permission = keyof typeof PERMISSIONS;

export const ROLE_DEFS: { key: string; name: string; description: string; permissions: Permission[] }[] = [
  {
    key: "platform_admin",
    name: "Platform Administrator",
    description: "Operates the SecondLook installation.",
    permissions: Object.keys(PERMISSIONS) as Permission[],
  },
  {
    key: "org_admin",
    name: "Organization Administrator",
    description: "Runs the training programme across every department.",
    permissions: ["sim.play", "team.view", "assignment.manage", "analytics.view_org", "users.manage", "content.author", "content.review", "aiops.view", "privacy.manage"],
  },
  {
    key: "dept_manager",
    name: "Department Manager",
    description: "Assigns simulations and reviews aggregate results for their own department.",
    permissions: ["sim.play", "team.view", "assignment.manage"],
  },
  {
    key: "content_author",
    name: "Content Author",
    description: "Drafts scenarios and submits them for review.",
    permissions: ["sim.play", "content.author"],
  },
  {
    key: "content_reviewer",
    name: "Content Reviewer",
    description: "Approves ground truth and rubrics, then publishes.",
    permissions: ["sim.play", "content.review"],
  },
  { key: "learner", name: "Employee", description: "Completes assigned and optional simulations.", permissions: ["sim.play"] },
];

export type Scope = { orgWide: boolean; departmentIds: string[] };

export type Actor = {
  userId: string;
  orgId: string;
  name: string;
  email: string;
  title: string;
  departmentId: string | null;
  teamId: string | null;
  primaryVertical: Vertical | null;
  verticals: Vertical[];
  roles: { key: string; name: string; departmentId: string | null }[];
  grants: Partial<Record<Permission, Scope>>;
  onboarded: boolean;
  sessionMethod: "password" | "demo" | "sso";
};

export class AuthError extends Error {
  constructor(
    public status: 401 | 403 | 404,
    message: string,
  ) {
    super(message);
  }
}

export function can(actor: Actor, permission: Permission, target?: { departmentId?: string | null }): boolean {
  const scope = actor.grants[permission];
  if (!scope) return false;
  if (scope.orgWide) return true;
  if (!target || target.departmentId === undefined) return scope.departmentIds.length > 0;
  return target.departmentId !== null && scope.departmentIds.includes(target.departmentId);
}

export function assertCan(actor: Actor, permission: Permission, target?: { departmentId?: string | null }) {
  if (!can(actor, permission, target)) throw new AuthError(403, "You do not have access to this.");
}

/** Authors, reviewers and org admins work across verticals; everyone else sees their own. */
export function canAccessVertical(actor: Actor, vertical: Vertical): boolean {
  if (actor.grants["content.author"]?.orgWide || actor.grants["content.review"]?.orgWide || actor.grants["analytics.view_org"]?.orgWide) return true;
  return actor.verticals.includes(vertical);
}

/** Department ids an actor may see aggregates for; `null` means every department in the org. */
export function managedDepartments(actor: Actor): string[] | null {
  const scope = actor.grants["team.view"];
  if (!scope) return [];
  return scope.orgWide ? null : scope.departmentIds;
}
