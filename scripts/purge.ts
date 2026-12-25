/**
 * Applies every organization's retention settings once.   pnpm retention:purge
 * The server does this by itself a few times a day; use the script from your own scheduler when
 * RETENTION_JOB=0. Stop the dev server first when using the embedded database.
 */
import { purgeExpired } from "../src/server/admin/lifecycle";
import { getHandle } from "../src/server/db/client";

async function main() {
  const { close } = await getHandle();
  const n = await purgeExpired();
  await close();
  console.log(`Removed ${n.traces} trace records, ${n.conversations} conversation turns, ${n.notes} coaching notes, ${n.sessions} expired sessions and ${n.links} old links.`);
}

main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
