import { createHash, randomBytes } from "node:crypto";
import { and, count, eq, gt, isNull, ne } from "drizzle-orm";
import { audit } from "../content/service";
import { getDb, schema, type Db } from "../db/client";
import { newId } from "../ids";
import { assertCan, AuthError, type Actor } from "./permissions";
import { hashPassword, verifyPassword } from "./session";

/**
 * Invitations, password links and password changes.
 *
 * There is no mail service, so SecondLook never sends a link itself. An administrator creates one
 * and passes it on through a channel they already trust. A link works once, expires, and is stored
 * only as a hash. Creating a new link for a person cancels the ones before it.
 */

const HOUR = 3_600_000;
export const LINK_HOURS = { invite: 7 * 24, reset: 24 } as const;
export const PASSWORD_MIN = 12;

const hash = (token: string) => createHash("sha256").update(token).digest("hex");

export function passwordProblem(password: string, email: string): string | null {
  if (password.length < PASSWORD_MIN) return `Use at least ${PASSWORD_MIN} characters.`;
  if (password.length > 200) return "Use at most 200 characters.";
  if (new Set(password).size < 5) return "Use a less repetitive password.";
  if (password.toLowerCase() === email.toLowerCase()) return "Do not use your email address as the password.";
  return null;
}

/** Creates the link row and returns the token. Exported for the script that sets up a new organization. */
export async function mintLink(db: Db, args: { orgId: string; userId: string; purpose: "invite" | "reset"; createdBy: string | null }) {
  const token = randomBytes(32).toString("base64url");
  await db.delete(schema.accountLinks).where(and(eq(schema.accountLinks.userId, args.userId), isNull(schema.accountLinks.usedAt)));
  const expiresAt = new Date(Date.now() + LINK_HOURS[args.purpose] * HOUR);
  await db.insert(schema.accountLinks).values({ id: hash(token), ...args, expiresAt });
  return { token, expiresAt };
}

/** The person, if the actor may manage their sign-in. Only a platform administrator may do that for another one. */
async function manageable(actor: Actor, userId: string) {
  assertCan(actor, "users.manage");
  const db = await getDb();
  const [user] = await db
    .select()
    .from(schema.users)
    .where(and(eq(schema.users.id, userId), eq(schema.users.orgId, actor.orgId)));
  if (!user) throw new AuthError(404, "User not found.");
  const [platform] = await db
    .select({ id: schema.roleGrants.id })
    .from(schema.roleGrants)
    .innerJoin(schema.roles, eq(schema.roles.id, schema.roleGrants.roleId))
    .where(and(eq(schema.roleGrants.userId, userId), eq(schema.roles.key, "platform_admin")));
  if (platform && !actor.roles.some((r) => r.key === "platform_admin")) throw new AuthError(403, "Only a platform administrator can do this for another platform administrator.");
  return user;
}

export type InviteInput = { name: string; email: string; title: string; departmentId: string | null; roleKey: string };

export async function invitePerson(actor: Actor, input: InviteInput) {
  assertCan(actor, "users.manage");
  const db = await getDb();
  const email = input.email.trim().toLowerCase();
  const [role] = await db.select().from(schema.roles).where(eq(schema.roles.key, input.roleKey));
  if (!role) throw new AuthError(404, "Choose a role.");
  if (role.key === "platform_admin" && !actor.roles.some((r) => r.key === "platform_admin")) throw new AuthError(403, "Only a platform administrator can grant that role.");
  const [department] = input.departmentId
    ? await db
        .select()
        .from(schema.departments)
        .where(and(eq(schema.departments.id, input.departmentId), eq(schema.departments.orgId, actor.orgId)))
    : [];
  if (input.departmentId && !department) throw new AuthError(404, "Department not found.");
  if (!department && (role.key === "learner" || role.key === "dept_manager")) throw new AuthError(403, "Choose a department. It decides which workspace they see.");
  const [taken] = await db.select({ id: schema.users.id }).from(schema.users).where(eq(schema.users.email, email));
  // Deliberately vague: the address may belong to someone in another organization.
  if (taken) throw new AuthError(403, "That address cannot be invited. It may already have an account.");

  const id = newId("usr");
  const link = await db.transaction(async (tx) => {
    await tx.insert(schema.users).values({
      id,
      orgId: actor.orgId,
      email,
      name: input.name.trim(),
      title: input.title.trim(),
      status: "invited",
      departmentId: department?.id ?? null,
      primaryVertical: department?.vertical ?? null,
    });
    await tx
      .insert(schema.roleGrants)
      .values({ id: newId("grt"), orgId: actor.orgId, userId: id, roleId: role.id, departmentId: role.key === "dept_manager" ? department!.id : null });
    return mintLink(tx as unknown as Db, { orgId: actor.orgId, userId: id, purpose: "invite", createdBy: actor.userId });
  });
  await audit(actor, "user.invite", id, { role: role.key });
  return { userId: id, ...link };
}

/** A fresh link: an invitation for someone who has not joined yet, otherwise a password reset. */
export async function issueLink(actor: Actor, userId: string) {
  const user = await manageable(actor, userId);
  if (user.status === "suspended") throw new AuthError(403, "Reactivate the account first.");
  const purpose: "invite" | "reset" = user.status === "invited" ? "invite" : "reset";
  const link = await mintLink(await getDb(), { orgId: actor.orgId, userId, purpose, createdBy: actor.userId });
  await audit(actor, purpose === "invite" ? "user.invite_link" : "user.reset_link", userId);
  return { purpose, ...link };
}

/** Withdraws an invitation nobody has used. The person never had an account, so nothing else refers to them. */
export async function cancelInvite(actor: Actor, userId: string) {
  const user = await manageable(actor, userId);
  if (user.status !== "invited") throw new AuthError(403, "This person has already joined. Suspend the account instead.");
  const db = await getDb();
  await db.transaction(async (tx) => {
    await tx.delete(schema.accountLinks).where(eq(schema.accountLinks.userId, userId));
    await tx.delete(schema.roleGrants).where(eq(schema.roleGrants.userId, userId));
    await tx.delete(schema.userVerticals).where(eq(schema.userVerticals.userId, userId));
    await tx.delete(schema.users).where(eq(schema.users.id, userId));
  });
  await audit(actor, "user.invite_cancelled", userId);
}

/** Who a link is for, without using it up. Null for a link that is wrong, used, expired or withdrawn. */
export async function readLink(token: string) {
  const db = await getDb();
  const [row] = await db
    .select({ purpose: schema.accountLinks.purpose, name: schema.users.name, email: schema.users.email, status: schema.users.status, org: schema.organizations.name })
    .from(schema.accountLinks)
    .innerJoin(schema.users, eq(schema.users.id, schema.accountLinks.userId))
    .innerJoin(schema.organizations, eq(schema.organizations.id, schema.accountLinks.orgId))
    .where(and(eq(schema.accountLinks.id, hash(token)), isNull(schema.accountLinks.usedAt), gt(schema.accountLinks.expiresAt, new Date())));
  return row && row.status !== "suspended" ? row : null;
}

/** Sets the password, activates an invited account, and ends every session the person had. Returns the user id. */
export async function redeemLink(token: string, password: string): Promise<{ ok: true; userId: string } | { ok: false; error: string }> {
  const link = await readLink(token);
  if (!link) return { ok: false, error: "This link has expired or was already used. Ask your administrator for a new one." };
  const problem = passwordProblem(password, link.email);
  if (problem) return { ok: false, error: problem };
  const passwordHash = await hashPassword(password);
  const db = await getDb();
  return db.transaction(async (tx) => {
    // The condition makes the link single use even when two requests arrive together.
    const [used] = await tx
      .update(schema.accountLinks)
      .set({ usedAt: new Date() })
      .where(and(eq(schema.accountLinks.id, hash(token)), isNull(schema.accountLinks.usedAt), gt(schema.accountLinks.expiresAt, new Date())))
      .returning({ userId: schema.accountLinks.userId, orgId: schema.accountLinks.orgId, purpose: schema.accountLinks.purpose });
    if (!used) return { ok: false as const, error: "This link was already used. Ask your administrator for a new one." };
    await tx.update(schema.users).set({ passwordHash, status: "active" }).where(eq(schema.users.id, used.userId));
    await tx.delete(schema.sessions).where(eq(schema.sessions.userId, used.userId));
    await tx.insert(schema.auditEvents).values({
      id: newId("aud"),
      orgId: used.orgId,
      actorId: used.userId,
      action: used.purpose === "invite" ? "user.joined" : "user.password_reset",
      target: used.userId,
      meta: {},
    });
    return { ok: true as const, userId: used.userId };
  });
}

/** Changes the actor's own password and signs out every other device. */
export async function changePassword(actor: Actor, current: string, next: string, keepSessionId: string | null) {
  const db = await getDb();
  const [user] = await db.select({ passwordHash: schema.users.passwordHash }).from(schema.users).where(eq(schema.users.id, actor.userId));
  if (!user?.passwordHash) throw new AuthError(403, "This account has no password yet. Ask your administrator for a sign-in link.");
  if (!(await verifyPassword(current, user.passwordHash))) throw new AuthError(403, "The current password is not right.");
  const problem = passwordProblem(next, actor.email);
  if (problem) throw new AuthError(403, problem);
  if (current === next) throw new AuthError(403, "The new password is the same as the current one.");
  await db
    .update(schema.users)
    .set({ passwordHash: await hashPassword(next) })
    .where(eq(schema.users.id, actor.userId));
  await signOutOthers(actor, keepSessionId);
  await audit(actor, "user.password_change", actor.userId);
}

export async function signOutOthers(actor: Actor, keepSessionId: string | null): Promise<number> {
  const db = await getDb();
  const rows = await db
    .delete(schema.sessions)
    .where(and(eq(schema.sessions.userId, actor.userId), keepSessionId ? ne(schema.sessions.id, keepSessionId) : undefined))
    .returning({ id: schema.sessions.id });
  return rows.length;
}

export async function accountSecurity(actor: Actor) {
  const db = await getDb();
  const [user] = await db.select({ passwordHash: schema.users.passwordHash }).from(schema.users).where(eq(schema.users.id, actor.userId));
  const [{ n }] = await db
    .select({ n: count() })
    .from(schema.sessions)
    .where(and(eq(schema.sessions.userId, actor.userId), gt(schema.sessions.expiresAt, new Date())));
  return { hasPassword: !!user?.passwordHash, sessions: n };
}
