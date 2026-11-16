import Link from "next/link";
import { notFound } from "next/navigation";
import { NewScenario } from "@/components/studio/new-scenario";
import { Empty, fmtDate, PageHeader, Section, VerticalTag } from "@/components/ui/basics";
import { runtimeMode } from "@/server/ai/gateway";
import { can } from "@/server/auth/permissions";
import { requireActor } from "@/server/auth/session";
import { studioList } from "@/server/content/service";
import { getDb, schema } from "@/server/db/client";

export const metadata = { title: "Scenario Studio" };

const STATUS: Record<string, [string, string]> = {
  draft: ["Draft", ""],
  in_review: ["Waiting for review", "tag-primary"],
  changes_requested: ["Changes requested", "tag-warn"],
  published: ["Published", "tag-good"],
  superseded: ["Superseded", ""],
  retired: ["Retired", "tag-warn"],
};
const FILTERS = [
  ["all", "All"],
  ["published", "Published"],
  ["in_review", "Waiting for review"],
  ["draft", "Drafts"],
  ["retired", "Retired"],
] as const;

export default async function StudioPage({ searchParams }: { searchParams: Promise<{ status?: string; q?: string }> }) {
  const actor = await requireActor();
  if (!can(actor, "content.author") && !can(actor, "content.review")) notFound();
  const { status = "all", q = "" } = await searchParams;
  const all = await studioList(actor);
  const state = (s: (typeof all)[number]) => (s.retiredAt ? "retired" : s.working ? (s.working.status === "in_review" ? "in_review" : "draft") : "published");
  const rows = all.filter((s) => (status === "all" || state(s) === status) && s.title.toLowerCase().includes(q.toLowerCase())).sort((a, b) => a.title.localeCompare(b.title));
  const modules = await (await getDb()).select().from(schema.modules);
  const waiting = all.filter((s) => state(s) === "in_review").length;

  return (
    <>
      <PageHeader
        title="Scenario Studio"
        description="Scenarios are versioned content. A draft becomes playable only after a reviewer who did not write it approves its facts, AI claim verdicts and rubric."
      />
      <div className="px-6 py-7 lg:px-8">
        {can(actor, "content.review") && waiting ? (
          <div className="mb-6 rounded-[8px] border border-line bg-primary-soft px-4 py-3">
            <span className="font-semibold">
              {waiting} {waiting === 1 ? "scenario is" : "scenarios are"} waiting for your review.
            </span>{" "}
            <Link className="underline" href="/studio?status=in_review">
              Show them
            </Link>
          </div>
        ) : null}

        <Section title="Scenarios" description={`${all.length} in this organization.`}>
          <form className="mb-3 flex flex-wrap items-end gap-3" action="/studio">
            <div>
              <label htmlFor="sq" className="mb-1 block text-[12.5px] font-semibold">
                Search titles
              </label>
              <input id="sq" name="q" defaultValue={q} className="field !w-64" />
            </div>
            <div>
              <label htmlFor="ss" className="mb-1 block text-[12.5px] font-semibold">
                Status
              </label>
              <select id="ss" name="status" defaultValue={status} className="field !w-52">
                {FILTERS.map(([v, l]) => (
                  <option key={v} value={v}>
                    {l}
                  </option>
                ))}
              </select>
            </div>
            <button type="submit" className="btn btn-secondary">
              Apply
            </button>
          </form>
          {rows.length ? (
            <div className="panel overflow-x-auto">
              <table className="table-base">
                <thead>
                  <tr>
                    <th scope="col">Scenario</th>
                    <th scope="col">Workspace</th>
                    <th scope="col">Module</th>
                    <th scope="col">Status</th>
                    <th scope="col">Live version</th>
                    <th scope="col">Last published</th>
                    <th scope="col">
                      <span className="sr-only">Open</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((s) => {
                    const st = state(s);
                    const live = s.publishedVersionId ? (s.latest && s.latest.status === "published" ? s.latest.version : s.versionCount - (s.working ? 1 : 0)) : null;
                    return (
                      <tr key={s.id}>
                        <th scope="row" className="!bg-transparent !text-[13px] !font-semibold !text-ink">
                          {s.title}
                        </th>
                        <td>
                          <VerticalTag vertical={s.vertical} />
                        </td>
                        <td className="num">{s.moduleCode}</td>
                        <td>
                          <span className={`tag ${STATUS[st === "draft" && s.working ? s.working.status : st]?.[1] ?? ""}`}>
                            {STATUS[st === "draft" && s.working ? s.working.status : st]?.[0]}
                          </span>
                          {s.working && s.publishedVersionId ? <span className="ml-1.5 text-[12px] text-ink-3">v{s.working.version} in progress</span> : null}
                        </td>
                        <td className="num">{live ? `v${live}` : "None"}</td>
                        <td className="num whitespace-nowrap">{fmtDate(s.latest?.publishedAt ?? null) || "Never"}</td>
                        <td className="text-right">
                          <Link href={`/studio/${s.id}`} className="btn btn-secondary btn-sm">
                            Open
                          </Link>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <Empty title="No scenarios match">Change the status filter or clear the search.</Empty>
          )}
        </Section>

        {can(actor, "content.author") ? (
          <Section title="New scenario" description="Start from learning objectives. You will write the documents, the authoritative facts and the rubric in the editor.">
            <NewScenario
              modules={modules.map((m) => ({ code: m.code, vertical: m.vertical, title: m.title })).sort((a, b) => a.code.localeCompare(b.code, undefined, { numeric: true }))}
              aiMode={runtimeMode()}
            />
          </Section>
        ) : null}
      </div>
    </>
  );
}
