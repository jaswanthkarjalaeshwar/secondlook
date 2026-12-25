/**
 * Brings the scenarios that ship with SecondLook to an organization that already exists.
 *   pnpm scenarios:install example-ltd
 * The argument is the organization's short name (its slug). Only scenarios the organization does
 * not have yet are added. Nothing it has edited, retired or replaced is touched. Safe to repeat.
 * Stop the dev server first when using the embedded database.
 */
import { and, asc, eq } from "drizzle-orm";
import { SEED_SCENARIOS } from "../src/server/content";
import { getHandle, schema } from "../src/server/db/client";
import { installScenarios } from "../src/server/db/seed";

async function main() {
  const slug = process.argv[2]?.trim();
  const { db, close } = await getHandle();
  try {
    const orgs = await db.select({ id: schema.organizations.id, name: schema.organizations.name, slug: schema.organizations.slug }).from(schema.organizations);
    const org = orgs.find((o) => o.slug === slug);
    if (!org) throw new Error(`Usage: pnpm scenarios:install <organization>. Organizations here: ${orgs.map((o) => o.slug).join(", ") || "none"}.`);
    const have = new Set((await db.select({ key: schema.scenarios.key }).from(schema.scenarios).where(eq(schema.scenarios.orgId, org.id))).map((s) => s.key));
    const missing = SEED_SCENARIOS.map((s) => s.key).filter((k) => !have.has(k));
    if (!missing.length) return console.log(`${org.name} already has all ${SEED_SCENARIOS.length} scenarios.`);
    const [admin] = await db
      .select({ id: schema.users.id })
      .from(schema.users)
      .innerJoin(schema.roleGrants, eq(schema.roleGrants.userId, schema.users.id))
      .where(and(eq(schema.users.orgId, org.id), eq(schema.roleGrants.roleId, "role_org_admin")))
      .orderBy(asc(schema.users.createdAt))
      .limit(1);
    if (!admin) throw new Error(`${org.name} has no administrator to publish them under.`);
    await db.transaction((tx) =>
      installScenarios(tx as unknown as typeof db, org.id, {
        authorId: admin.id,
        reviewerId: admin.id,
        keys: missing,
        reviewNote: "Shipped with SecondLook and published by the install command. Nobody in this organization has reviewed it yet.",
        publishedAt: new Date(),
      }),
    );
    console.log(`Published ${missing.length} new scenarios for ${org.name}. It had ${have.size} before.`);
  } finally {
    await close();
  }
}

main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
