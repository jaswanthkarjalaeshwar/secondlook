import Link from "next/link";
import { notFound } from "next/navigation";
import { StudioEditor } from "@/components/studio/editor";
import { fmtDate, PageHeader, Section, VerticalTag } from "@/components/ui/basics";
import { AuthError, can } from "@/server/auth/permissions";
import { requireActor } from "@/server/auth/session";
import { studioScenario } from "@/server/content/service";

export const metadata = { title: "Scenario" };

const STATUS: Record<string, string> = {
  draft: "Draft",
  in_review: "Waiting for review",
  changes_requested: "Changes requested",
  published: "Published",
  superseded: "Superseded",
  retired: "Retired",
};

const REVIEW_STEP: Record<string, string> = { submitted: "Submitted for review", changes_requested: "Changes requested", published: "Approved and published" };

export default async function StudioScenarioPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ v?: string }> }) {
  const { id } = await params;
  const { v } = await searchParams;
  const actor = await requireActor();
  const data = await studioScenario(actor, id).catch((e) => {
    if (e instanceof AuthError) notFound();
    throw e;
  });
  const working = data.versions.find((x) => ["draft", "in_review", "changes_requested"].includes(x.status));
  const selected = data.versions.find((x) => String(x.version) === v) ?? working ?? data.versions[0];

  return (
    <>
      <PageHeader
        title={data.scenario.title}
        description={
          <span className="flex flex-wrap items-center gap-2">
            <VerticalTag vertical={data.scenario.vertical} />
            <span className="num">{data.scenario.moduleCode}</span>
            <span>
              Version {selected.version}: {STATUS[selected.status]}
            </span>
            {data.scenario.retiredAt ? <span className="tag tag-warn">Retired {fmtDate(data.scenario.retiredAt)}</span> : null}
          </span>
        }
        actions={
          <Link href="/studio" className="btn btn-secondary">
            All scenarios
          </Link>
        }
      />
      <div className="px-6 py-7 lg:px-8">
        <StudioEditor
          key={selected.id}
          scenarioId={id}
          version={{
            id: selected.id,
            version: selected.version,
            status: selected.status,
            definition: selected.definition,
            reviewNote: selected.reviewNote,
            changeNote: selected.changeNote,
          }}
          canAuthor={can(actor, "content.author")}
          canReview={can(actor, "content.review")}
          isAuthorOfVersion={selected.createdBy === actor.userId}
          hasWorkingVersion={!!working}
          retired={!!data.scenario.retiredAt}
        />

        <Section title="Version history" description="Published versions are never edited. Completed attempts keep the version and rubric they were played on.">
          <div className="panel overflow-x-auto">
            <table className="table-base">
              <thead>
                <tr>
                  <th scope="col">Version</th>
                  <th scope="col">Status</th>
                  <th scope="col">Author</th>
                  <th scope="col">Created</th>
                  <th scope="col">Published</th>
                  <th scope="col">Change note</th>
                  <th scope="col">
                    <span className="sr-only">Open</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {data.versions.map((x) => (
                  <tr key={x.id}>
                    <td className="num">v{x.version}</td>
                    <td>{STATUS[x.status]}</td>
                    <td>{x.authorName ?? "Unknown"}</td>
                    <td className="num whitespace-nowrap">{fmtDate(x.createdAt)}</td>
                    <td className="num whitespace-nowrap">{fmtDate(x.publishedAt) || "Not published"}</td>
                    <td className="text-ink-2">{x.changeNote || "None"}</td>
                    <td className="text-right">
                      {x.id === selected.id ? (
                        <span className="text-[12.5px] text-ink-3">Open above</span>
                      ) : (
                        <Link className="underline" href={`/studio/${id}?v=${x.version}`}>
                          Open
                        </Link>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Section>

        <Section title="Review history" description="Every submission and decision on this scenario, newest first, with the state of the automated checks at that moment.">
          {data.reviews.length ? (
            <div className="panel overflow-x-auto">
              <table className="table-base">
                <thead>
                  <tr>
                    <th scope="col">When (UTC)</th>
                    <th scope="col">Version</th>
                    <th scope="col">Who</th>
                    <th scope="col">Step</th>
                    <th scope="col">Checks</th>
                    <th scope="col">Note</th>
                  </tr>
                </thead>
                <tbody>
                  {data.reviews.map((r) => (
                    <tr key={r.id}>
                      <td className="num whitespace-nowrap">{fmtDate(r.at, true)}</td>
                      <td className="num">v{r.version}</td>
                      <td>{r.actorName}</td>
                      <td>{REVIEW_STEP[r.decision]}</td>
                      <td className="num whitespace-nowrap">{r.decision === "changes_requested" ? "Not run" : `${r.checks.errors} errors, ${r.checks.warnings} warnings`}</td>
                      <td className="text-ink-2">{r.note || "None"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="text-ink-2">
              No review steps recorded yet. Submitting a draft, requesting changes and publishing each add a row here. Scenarios created by the seed script were published directly
              and have none.
            </p>
          )}
        </Section>
      </div>
    </>
  );
}
