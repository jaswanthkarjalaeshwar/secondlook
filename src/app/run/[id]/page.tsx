import { asc, eq } from "drizzle-orm";
import { notFound, redirect } from "next/navigation";
import { Workbench } from "@/components/sim/workbench";
import { runtimeMode } from "@/server/ai/gateway";
import { AuthError } from "@/server/auth/permissions";
import { requireActor } from "@/server/auth/session";
import { getDb, schema } from "@/server/db/client";
import type { RunState } from "@/server/sim/engine";
import { listPrompts } from "@/server/prompts/service";
import { getOwnRun, listEvents, loadDefinition } from "@/server/sim/service";
import { buildTimeline } from "@/server/sim/timeline";
import { toLearnerView } from "@/server/sim/view";

export const metadata = { title: "Simulation" };

export default async function RunPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const actor = await requireActor();
  const run = await getOwnRun(actor, id).catch((e) => {
    if (e instanceof AuthError) notFound();
    throw e;
  });
  if (run.status === "completed") redirect(`/run/${id}/review`);
  if (run.status === "abandoned") redirect("/home");

  const db = await getDb();
  const def = await loadDefinition(db, run.scenarioVersionId, actor.orgId);
  const events = await listEvents(db, id, actor.orgId);
  const chat = await db.select().from(schema.chatMessages).where(eq(schema.chatMessages.runId, id)).orderBy(asc(schema.chatMessages.createdAt));

  return (
    <Workbench
      key={id}
      runId={id}
      mode={run.mode}
      exploration={run.explorationOf !== null}
      aiMode={runtimeMode()}
      initialView={toLearnerView(def, run.state as RunState)}
      initialTimeline={buildTimeline(def, events, false)}
      prompts={await listPrompts(actor)}
      history={chat.map((m) => ({ role: m.role, text: m.text, cites: (m.meta as { cites?: string[] }).cites ?? [] }))}
    />
  );
}
