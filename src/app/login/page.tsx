import { inArray } from "drizzle-orm";
import Link from "next/link";
import { redirect } from "next/navigation";
import { demoSignIn } from "@/app/actions";
import { Mark } from "@/components/ui/basics";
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
    <main className="mx-auto grid min-h-dvh max-w-[1040px] items-start gap-10 px-5 py-12 md:grid-cols-[minmax(0,380px)_1fr] md:py-20">
      <div>
        <Link href="/" className="inline-flex items-center gap-2.5">
          <Mark />
          <span className="text-[17px] font-semibold">SecondLook</span>
        </Link>
        <h1 className="mt-8 font-display text-[34px] leading-[1.1] tracking-[-0.015em]">Sign in</h1>
        <p className="mt-2 text-ink-2">One sign-in for every department. What you see after it depends on your role.</p>
        <PasswordForm />
        <p className="mt-5 text-[13px] text-ink-2">Single sign-on is configured per organization by an administrator.</p>
      </div>

      {demo ? (
        <section aria-labelledby="demo-h" className="panel p-5 md:mt-[84px]">
          <h2 id="demo-h" className="text-[16px] font-semibold">
            Local demo access
          </h2>
          <p className="mt-2">
            <span className="tag tag-warn">Development builds only</span>
          </p>
          <p className="mt-2 text-[13px] text-ink-2">
            Signs you in as a seeded employee of Atlas, a fictional company, without a password. This panel is removed when NODE_ENV is production. Every person listed is
            synthetic: the names, job titles and <span className="num">.example</span> addresses belong to nobody.
          </p>
          <ul className="mt-4 divide-y divide-line">
            {DEMO.map(([email, what]) => {
              const p = people.find((x) => x.email === email);
              if (!p) return null;
              return (
                <li key={email} className="flex items-center justify-between gap-3 py-2.5">
                  <div className="min-w-0">
                    <p className="truncate font-semibold">{p.name}</p>
                    <p className="truncate text-[12.5px] text-ink-2">
                      {what} · {p.title}
                    </p>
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
