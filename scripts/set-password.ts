/**
 * Sets a password for an existing user so they can use the normal sign-in form.
 *   pnpm user:set-password someone@example.com
 * The password is read from the SECONDLOOK_PASSWORD environment variable so it never lands in
 * shell history or process listings. Stop the dev server first when using the embedded database.
 */
import { eq } from "drizzle-orm";
import { hashPassword } from "../src/server/auth/session";
import { getHandle, schema } from "../src/server/db/client";

async function main() {
  const email = process.argv[2]?.toLowerCase();
  const password = process.env.SECONDLOOK_PASSWORD;
  if (!email || !password) throw new Error("Usage: SECONDLOOK_PASSWORD=... pnpm user:set-password user@example.com");
  if (password.length < 12) throw new Error("Use at least 12 characters.");
  const { db, close } = await getHandle();
  const rows = await db
    .update(schema.users)
    .set({ passwordHash: await hashPassword(password) })
    .where(eq(schema.users.email, email))
    .returning({ id: schema.users.id });
  await close();
  if (!rows.length) throw new Error(`No user with email ${email}.`);
  console.log(`Password set for ${email}.`);
}

main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
