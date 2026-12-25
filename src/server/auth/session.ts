import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { and, eq, gt, inArray, lt } from "drizzle-orm";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { getDb, schema, type Db } from "../db/client";
import { VERTICALS, type Vertical } from "../sim/definition";
import { AuthError, type Actor, type Permission, type Scope } from "./permissions";

const scryptAsync = promisify(scrypt) as (pw: string, salt: Buffer, len: number) => Promise<Buffer>;

export const SESSION_COOKIE = "sl_session";
const SESSION_HOURS = 12;

const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await scryptAsync(password, salt, 64);
  return `scrypt$${salt.toString("hex")}$${key.toString("hex")}`;
}

export async function verifyPassword(password: string, stored: string | null): Promise<boolean> {
  // Always run the derivation so a missing account and a wrong password take the same time.
  const [, saltHex, keyHex] = (stored ?? `scrypt$${"00".repeat(16)}$${"00".repeat(64)}`).split("$");
  const key = await scryptAsync(password, Buffer.from(saltHex, "hex"), 64);
  const expected = Buffer.from(keyHex, "hex");
  return stored !== null && key.length === expected.length && timingSafeEqual(key, expected);
}

/**
 * Demo sign-in lets a local evaluator enter as a seeded Atlas employee without a password.
 * It exists only outside production builds and can also be switched off with DEMO_ACCESS=0.
 */
export function demoAccessEnabled(): boolean {
  return process.env.NODE_ENV !== "production" && process.env.DEMO_ACCESS !== "0";
}

export async function createSession(db: Db, userId: string, method: "password" | "demo" | "sso"): Promise<string> {
  const token = randomBytes(32).toString("base64url");
  await db.delete(schema.sessions).where(lt(schema.sessions.expiresAt, new Date()));
  await db.insert(schema.sessions).values({
    id: hashToken(token),
    userId,
    method,
    expiresAt: new Date(Date.now() + SESSION_HOURS * 3600_000),
  });
  return token;
}

export async function setSessionCookie(token: string) {
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_HOURS * 3600,
  });
}

/** The stored id of the session making this request. */
export async function currentSessionId(): Promise<string | null> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  return token ? hashToken(token) : null;
}

export async function destroySession() {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token) await (await getDb()).delete(schema.sessions).where(eq(schema.sessions.id, hashToken(token)));
  jar.delete(SESSION_COOKIE);
}

/** Builds the actor from database rows. Every authorization decision starts from this object. */
export async function loadActor(db: Db, userId: string, sessionMethod: Actor["sessionMethod"] = "password"): Promise<Actor | null> {
  const [user] = await db.select().from(schema.users).where(eq(schema.users.id, userId));
  if (!user || user.status !== "active") return null;

  const grantRows = await db
    .select({ roleId: schema.roleGrants.roleId, departmentId: schema.roleGrants.departmentId, key: schema.roles.key, name: schema.roles.name })
    .from(schema.roleGrants)
    .innerJoin(schema.roles, eq(schema.roles.id, schema.roleGrants.roleId))
    .where(and(eq(schema.roleGrants.userId, userId), eq(schema.roleGrants.orgId, user.orgId)));
  const roleIds = [...new Set(grantRows.map((g) => g.roleId))];
  const perms = roleIds.length ? await db.select().from(schema.rolePermissions).where(inArray(schema.rolePermissions.roleId, roleIds)) : [];

  const grants: Partial<Record<Permission, Scope>> = {};
  for (const g of grantRows) {
    for (const p of perms.filter((x) => x.roleId === g.roleId)) {
      const scope = (grants[p.permission as Permission] ??= { orgWide: false, departmentIds: [] });
      if (g.departmentId) scope.departmentIds.push(g.departmentId);
      else scope.orgWide = true;
    }
  }

  const extra = await db.select().from(schema.userVerticals).where(eq(schema.userVerticals.userId, userId));
  const isVertical = (v: string | null): v is Vertical => !!v && (VERTICALS as readonly string[]).includes(v);
  const verticals = [...new Set([user.primaryVertical, ...extra.map((e) => e.vertical)].filter(isVertical))];

  return {
    userId: user.id,
    orgId: user.orgId,
    name: user.name,
    email: user.email,
    title: user.title,
    departmentId: user.departmentId,
    teamId: user.teamId,
    primaryVertical: isVertical(user.primaryVertical) ? user.primaryVertical : null,
    verticals,
    roles: grantRows.map((g) => ({ key: g.key, name: g.name, departmentId: g.departmentId })),
    grants,
    onboarded: user.onboardedAt !== null,
    sessionMethod,
  };
}

/** Current actor for this request, or null. Cached per request. */
export const getActor = cache(async (): Promise<Actor | null> => {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const db = await getDb();
  const [session] = await db
    .select()
    .from(schema.sessions)
    .where(and(eq(schema.sessions.id, hashToken(token)), gt(schema.sessions.expiresAt, new Date())));
  if (!session) return null;
  if (session.method === "demo" && !demoAccessEnabled()) return null;
  return loadActor(db, session.userId, session.method);
});

/** For pages: redirects to sign-in when there is no session. */
export async function requireActor(): Promise<Actor> {
  const actor = await getActor();
  if (!actor) redirect("/login");
  return actor;
}

/** For route handlers and server actions: throws instead of redirecting. */
export async function requireActorApi(): Promise<Actor> {
  const actor = await getActor();
  if (!actor) throw new AuthError(401, "Sign in to continue.");
  return actor;
}

export function homeFor(actor: Actor): string {
  if (!actor.onboarded) return "/welcome";
  if (actor.grants["analytics.view_org"]?.orgWide) return "/admin";
  if (actor.grants["team.view"]) return "/manager";
  if (actor.grants["content.review"] || actor.grants["content.author"]) return actor.primaryVertical ? "/home" : "/studio";
  return "/home";
}
