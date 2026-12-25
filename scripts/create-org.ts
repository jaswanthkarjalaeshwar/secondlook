/**
 * Creates an organization and its first administrator, for a real installation.
 *   pnpm org:create "Example Ltd" "Alex Doe" alex@example.com
 * It adds one department for each workspace, publishes the scenarios that ship with SecondLook,
 * and prints a one-time link with which the administrator chooses a password. Everyone else is
 * invited from People and roles. Stop the dev server first when using the embedded database.
 */
import { eq } from "drizzle-orm";
import { z } from "zod";
import { mintLink } from "../src/server/auth/accounts";
import { getHandle, schema } from "../src/server/db/client";
import { installScenarios } from "../src/server/db/seed";
import { newId } from "../src/server/ids";
import { VERTICAL_META, VERTICALS } from "../src/server/sim/definition";

// A real installation does not want the fictional demo company next to its own data.
process.env.SEED_DEMO ??= "0";

async function main() {
  const parsed = z.tuple([z.string().trim().min(2).max(80), z.string().trim().min(2).max(120), z.email().max(200)]).safeParse(process.argv.slice(2, 5));
  if (!parsed.success) throw new Error('Usage: pnpm org:create "Organization name" "Administrator name" admin@example.com');
  const [name, adminName, rawEmail] = parsed.data;
  const email = rawEmail.toLowerCase();
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  const { db, close } = await getHandle();
  try {
    if ((await db.select().from(schema.organizations).where(eq(schema.organizations.slug, slug))).length) throw new Error(`There is already an organization called "${name}".`);
    if ((await db.select().from(schema.users).where(eq(schema.users.email, email))).length) throw new Error("That email address already has an account.");
    const orgId = newId("org");
    const adminId = newId("usr");
    const out = await db.transaction(async (transaction) => {
      const tx = transaction as unknown as typeof db;
      await tx.insert(schema.organizations).values({
        id: orgId,
        name,
        slug,
        settings: { minCohortSize: 5, traceRetentionDays: 30, learnerMemoryRetentionDays: 180, conversationRetentionDays: 90, synthetic: false },
      });
      await tx.insert(schema.departments).values(VERTICALS.map((vertical) => ({ id: newId("dep"), orgId, name: VERTICAL_META[vertical].department, vertical })));
      await tx.insert(schema.users).values({ id: adminId, orgId, email, name: adminName, title: "Administrator", status: "invited" });
      await tx.insert(schema.roleGrants).values({ id: newId("grt"), orgId, userId: adminId, roleId: "role_org_admin" });
      const scenarios = await installScenarios(tx, orgId, {
        authorId: adminId,
        reviewerId: adminId,
        reviewNote: "Shipped with SecondLook and published on setup. Nobody in this organization has reviewed it yet.",
        publishedAt: new Date(),
      });
      const link = await mintLink(tx, { orgId, userId: adminId, purpose: "invite", createdBy: null });
      return { scenarios: scenarios.length, link };
    });
    const base = (process.env.APP_URL ?? "http://localhost:3000").replace(/\/$/, "");
    console.log(`Created ${name} with ${VERTICALS.length} departments and ${out.scenarios} scenarios.`);
    console.log(`Send this one-time link to ${adminName}. It expires on ${out.link.expiresAt.toUTCString()}.`);
    console.log(`  ${base}/join/${out.link.token}`);
  } finally {
    await close();
  }
}

main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
