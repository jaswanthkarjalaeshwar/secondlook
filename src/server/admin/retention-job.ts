import { allow } from "../auth/ratelimit";
import { purgeExpired } from "./lifecycle";

const HOUR = 3_600_000;
const EVERY_HOURS = 6;

/**
 * Applies retention a few times a day inside the server process, so a deployment needs no separate
 * scheduler. Several servers may share one database: the window kept there lets one of them do the
 * work. Set RETENTION_JOB=0 to run `pnpm retention:purge` from your own scheduler instead.
 */
export function startRetentionJob() {
  if (process.env.RETENTION_JOB === "0") return;
  const run = async () => {
    try {
      if (!(await allow("job:retention", 1, EVERY_HOURS * 3600 - 300))) return;
      console.log(JSON.stringify({ level: "info", msg: "retention_purge", ...(await purgeExpired()) }));
    } catch (e) {
      console.error(JSON.stringify({ level: "error", msg: "retention_purge_failed", error: String(e) }));
    }
  };
  // Not at once: the first minutes after a start belong to the people waiting for a page.
  setTimeout(run, 5 * 60_000).unref();
  setInterval(run, EVERY_HOURS * HOUR).unref();
}
