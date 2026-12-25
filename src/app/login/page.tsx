import { inArray } from "drizzle-orm";
import Link from "next/link";
import { redirect } from "next/navigation";
import { demoSignIn } from "@/app/actions";
import { Avatar, Mark } from "@/components/ui/basics";
import { demoAccessEnabled, getActor, homeFor } from "@/server/auth/session";
import { getDb, schema } from "@/server/db/client";
import { PasswordForm } from "./password-form";

export const metadata = { title: "Sign in" };

const DEMO: [email: string, what: string][] = [
  ["maya.chen@atlas.example", "Product employee"],
  ["andre.baptiste@atlas.example", "Customer success employee"],
  ["priya.nair@atlas.example", "Finance employee"],
  ["sam.rivera@atlas.example", "Engineering employee"],
  ["rosa.jimenez@atlas.example", "New hire, not yet onboarded"],
  ["gregor.voss@atlas.example", "Department manager, Finance"],
  ["morgan.ellis@atlas.example", "Organization administrator"],
  ["nadia.rahman@atlas.example", "Content author"],
  ["victor.hale@atlas.example", "Content reviewer"],
  ["theo.lund@borealis.example", "Employee at a second organization"],
];

export default async function LoginPage() {
  const actor = await getActor();
  if (actor) redirect(homeFor(actor));
  const demo = demoAccessEnabled();
  const db = await getDb();
  const people = demo
    ? await db
        .select({ id: schema.users.id, name: schema.users.name, title: schema.users.title, email: schema.users.email })
        .from(schema.users)
        .where(
          inArray(
            schema.users.email,
            DEMO.map((d) => d[0]),
          ),
        )
    : [];

  return (
    <main
      className={`mx-auto grid min-h-dvh items-start gap-12 px-5 py-10 sm:py-16 ${demo ? "max-w-[980px] md:grid-cols-[minmax(0,380px)_1fr] md:items-center" : "max-w-[420px] content-center"}`}
    >
      <div>
        <Link href="/" className="inline-flex items-center gap-2.5">
          <Mark size={20} />
          <span className="text-[18px] font-semibold tracking-[-0.02em]">SecondLook</span>
        </Link>
        <h1 className="title-1 mt-10 !text-[40px]">Sign in</h1>
        <p className="mt-2 text-[17px] text-ink-2">One sign-in for every department. What you see after it depends on your role.</p>
        <PasswordForm />
        <p className="mt-6 text-[14px] text-ink-3">Forgot your password, or new here? Ask your administrator for a sign-in link. It lets you choose a password yourself.</p>
      </div>

      {demo ? (
        <section aria-labelledby="demo-h" className="panel overflow-hidden">
          <div className="px-6 pb-4 pt-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 id="demo-h" className="title-2">
                Try it as someone at Atlas
              </h2>
              <span className="tag tag-warn">Development builds only</span>
            </div>
            <p className="mt-1.5 text-[14px] text-ink-2">
              No password needed. Atlas is fictional and every person listed is synthetic. This panel does not exist in a production build.
            </p>
          </div>
          <ul className="rows border-t border-line [--row-inset:76px]">
            {DEMO.map(([email, what]) => {
              const p = people.find((x) => x.email === email);
              if (!p) return null;
              return (
                <li key={email} className="flex items-center gap-4 px-6 py-2.5">
                  <Avatar name={p.name} size={36} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[15px] font-semibold leading-tight">{p.name}</p>
                    <p className="truncate text-[13px] text-ink-3">{what}</p>
                  </div>
                  <form action={demoSignIn}>
                    <input type="hidden" name="userId" value={p.id} />
                    <button type="submit" className="btn btn-secondary btn-sm" aria-label={`Enter as ${p.name}, ${what}`}>
                      Enter
                    </button>
                  </form>
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}
    </main>
  );
}
