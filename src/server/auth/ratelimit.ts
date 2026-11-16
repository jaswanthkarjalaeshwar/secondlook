import { sql } from "drizzle-orm";
import { getDb, schema } from "../db/client";

/**
 * Fixed-window rate limit stored in PostgreSQL so it holds across server instances.
 * Returns false when the caller is over the limit.
 */
export async function allow(key: string, limit: number, windowSeconds: number): Promise<boolean> {
  const db = await getDb();
  const now = new Date();
  const [row] = await db
    .insert(schema.rateLimits)
    .values({ key, count: 1, windowStart: now })
    .onConflictDoUpdate({
      target: schema.rateLimits.key,
      set: {
        count: sql`case when ${schema.rateLimits.windowStart} < ${new Date(now.getTime() - windowSeconds * 1000)} then 1 else ${schema.rateLimits.count} + 1 end`,
        windowStart: sql`case when ${schema.rateLimits.windowStart} < ${new Date(now.getTime() - windowSeconds * 1000)} then ${now} else ${schema.rateLimits.windowStart} end`,
      },
    })
    .returning({ count: schema.rateLimits.count });
  return row.count <= limit;
}
