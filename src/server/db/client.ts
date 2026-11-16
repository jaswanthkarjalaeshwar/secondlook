import path from "node:path";
import fs from "node:fs";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import * as schema from "./schema";

/**
 * One database handle for the whole process.
 *
 * DATABASE_URL set   -> node-postgres against a real PostgreSQL server (production path).
 * DATABASE_URL unset -> PGlite, PostgreSQL compiled to WASM, persisted under .data/.
 *                       Same SQL dialect and the same migrations, no server to install.
 */
export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

type Handle = { db: Db; kind: "postgres" | "pglite"; close: () => Promise<void> };

const globalKey = Symbol.for("secondlook.db");
type GlobalWithDb = typeof globalThis & { [globalKey]?: Promise<Handle> };

const migrationsFolder = path.join(process.cwd(), "drizzle");

export async function createPgliteDb(dataDir?: string): Promise<Handle> {
  const { PGlite } = await import("@electric-sql/pglite");
  const { drizzle } = await import("drizzle-orm/pglite");
  const { migrate } = await import("drizzle-orm/pglite/migrator");
  if (dataDir) fs.mkdirSync(dataDir, { recursive: true });
  const client = new PGlite(dataDir);
  const db = drizzle(client, { schema });
  await migrate(db, { migrationsFolder });
  return { db: db as unknown as Db, kind: "pglite", close: () => client.close() };
}

async function createPostgresDb(url: string): Promise<Handle> {
  const { Pool } = await import("pg");
  const { drizzle } = await import("drizzle-orm/node-postgres");
  const { migrate } = await import("drizzle-orm/node-postgres/migrator");
  const pool = new Pool({ connectionString: url, max: 10 });
  const db = drizzle(pool, { schema });
  if (process.env.DB_MIGRATE_ON_BOOT !== "0") await migrate(db, { migrationsFolder });
  return { db: db as unknown as Db, kind: "postgres", close: () => pool.end() };
}

async function open(): Promise<Handle> {
  const url = process.env.DATABASE_URL;
  const handle = url
    ? await createPostgresDb(url)
    : await createPgliteDb(process.env.PGLITE_DIR ?? path.join(process.cwd(), ".data", "pglite"));
  const { ensureSeeded } = await import("./seed");
  await ensureSeeded(handle.db);
  return handle;
}

export function getHandle(): Promise<Handle> {
  const g = globalThis as GlobalWithDb;
  g[globalKey] ??= open();
  return g[globalKey];
}

export async function getDb(): Promise<Db> {
  return (await getHandle()).db;
}

/** Tests inject an isolated in-memory database here. */
export function setDbForTests(handle: Handle | null) {
  const g = globalThis as GlobalWithDb;
  g[globalKey] = handle ? Promise.resolve(handle) : undefined;
}

export { schema };
