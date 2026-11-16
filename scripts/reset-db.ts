/**
 * Deletes the local embedded database so the next start reseeds it.
 * Refuses to do anything when DATABASE_URL is set: it never touches a real server.
 */
import { rmSync } from "node:fs";
import path from "node:path";

if (process.env.DATABASE_URL) {
  console.error("DATABASE_URL is set. This script only resets the embedded local database; drop a real database yourself.");
  process.exit(1);
}
const dir = process.env.PGLITE_DIR ?? path.join(process.cwd(), ".data", "pglite");
rmSync(dir, { recursive: true, force: true });
console.log(`Removed ${dir}. Stop the dev server first if it is running, then start it again to reseed.`);
