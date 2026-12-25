import { Search } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { NewScenario } from "@/components/studio/new-scenario";
import { AutoForm, SegmentedRadio } from "@/components/ui/auto-form";
import { Empty, fmtDate, PageBody, PageHeader, Section, VerticalTag } from "@/components/ui/basics";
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
        description="Write, review and publish scenarios. A draft becomes playable only after someone other than its author approves it."
        actions={
          can(actor, "content.author") ? (
            <a href="#new" className="btn btn-primary">
              New scenario
            </a>
          ) : null
        }
      />
      <PageBody>
        {can(actor, "content.review") && waiting ? (
          <div className="mb-8 flex flex-wrap items-center justify-between gap-3 rounded-[14px] bg-primary-soft px-5 py-3.5">
            <p className="font-medium">
              {waiting} {waiting === 1 ? "scenario is" : "scenarios are"} waiting for review.
            </p>
            <Link className="btn btn-link" href="/studio?status=in_review">
              Show them
            </Link>
          </div>
        ) : null}

        <Section title="Scenarios" description={`${all.length} in this organization.`}>
          <AutoForm action="/studio" className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <SegmentedRadio name="status" legend="Status" options={FILTERS.map(([v, l]) => [v, l])} value={status} />
            <label className="relative">
              <span className="sr-only">Search titles</span>
              <Search size={16} className="pointer-events-none absolute left-3 top-[11px] text-ink-3" aria-hidden="true" />
              <input type="search" name="q" defaultValue={q} placeholder="Search titles" className="field search-field !w-64" />
            </label>
          </AutoForm>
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
                        <th scope="row">{s.title}</th>
                        <td>
                          <VerticalTag vertical={s.vertical} />
                        </td>
                        <td className="num whitespace-nowrap">{s.moduleCode}</td>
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
          <Section id="new" title="New scenario" description="Start from what the learner should be able to decide. You write the documents, facts and scoring in the editor.">
            <NewScenario
              modules={modules.map((m) => ({ code: m.code, vertical: m.vertical, title: m.title })).sort((a, b) => a.code.localeCompare(b.code, undefined, { numeric: true }))}
              aiMode={runtimeMode()}
            />
          </Section>
        ) : null}
      </PageBody>
    </>
  );
}
