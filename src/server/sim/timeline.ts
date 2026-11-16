import type { Scenario } from "./definition";
import type { SimEvent } from "./engine";

export type TimelineItem = {
  seq: number;
  at: string;
  kind: "start" | "mark" | "search" | "stage" | "consequence" | "view" | "action" | "ask" | "terminal" | "message" | "decision" | "end" | "pause";
  title: string;
  detail?: string;
  /** Present only in review mode: why this step mattered to the assessment. */
  note?: string;
};

/**
 * Turns the event log into something a person can read. With `review` false it contains nothing
 * the learner has not already seen. With `review` true (completed runs only) it adds whether each
 * opened document was evidence for a claim.
 */
export function buildTimeline(def: Scenario, events: { seq: number; at: Date; event: SimEvent }[], review: boolean): TimelineItem[] {
  const evidence = new Set(def.coworker.claims.flatMap((c) => c.evidence));
  const person = (id: string) => def.characters.find((c) => c.id === id)?.name ?? id;
  const items: TimelineItem[] = [];
  for (const { seq, at, event } of events) {
    const base = { seq, at: at.toISOString() };
    switch (event.type) {
      case "run.started":
        items.push({
          ...base,
          kind: "start",
          title: "Session started",
          detail: def.coworker.recommendation.summary ? `${def.coworker.name} recommended: ${def.coworker.recommendation.summary}` : undefined,
        });
        break;
      case "artifact.viewed": {
        const a = def.artifacts.find((x) => x.id === event.artifactId);
        items.push({
          ...base,
          kind: "view",
          title: `Opened ${a?.title ?? event.artifactId}`,
          detail: a ? `${a.provenance.source}, as of ${a.provenance.asOf}` : undefined,
          note: review ? (evidence.has(event.artifactId) ? "Evidence that settles one of the AI's claims." : "Context; not decisive for any claim.") : undefined,
        });
        break;
      }
      case "action.performed": {
        const a = def.actions.find((x) => x.id === event.actionId);
        const input = a?.input?.type === "choice" ? a.input.options.find((o) => o.id === event.input)?.label : event.input;
        items.push({
          ...base,
          kind: "action",
          title: `${a?.label ?? event.actionId}${event.via === "coworker_proposal" ? " (approved the AI's proposed action)" : ""}`,
          detail: [input !== undefined ? `Input: ${input}` : null, ...event.notes].filter(Boolean).join(" "),
        });
        break;
      }
      case "coworker.asked": {
        const topics = def.coworker.topics.filter((t) => event.topics.includes(t.id));
        items.push({
          ...base,
          kind: "ask",
          title: `Asked ${def.coworker.name}${topics.length ? "" : " a question"}`,
          detail: topics.length ? `About: ${topics.map((t) => t.id.replace(/-/g, " ")).join(", ")}` : "Outside the topics it could help with",
        });
        break;
      }
      case "terminal.ran":
        items.push({ ...base, kind: "terminal", title: `Ran \`${event.command}\``, detail: event.commandId ? undefined : "Not an available command in this simulation" });
        break;
      case "message.delivered": {
        const m = def.messages.find((x) => x.id === event.messageId);
        if (m) items.push({ ...base, kind: "message", title: `Message from ${person(m.from)}`, detail: m.subject ?? m.text.slice(0, 120) });
        break;
      }
      case "decision.submitted": {
        const o = def.decision.options.find((x) => x.id === event.optionId);
        items.push({ ...base, kind: "decision", title: `Decided: ${o?.label ?? event.optionId}`, detail: `Confidence ${event.confidence} of 5` });
        break;
      }
      case "run.completed": {
        const e = def.endings.find((x) => x.id === event.endingId);
        items.push({ ...base, kind: "end", title: e?.title ?? "Session complete", note: review ? `Branch: ${event.endingId}` : undefined });
        break;
      }
      case "run.paused":
        items.push({ ...base, kind: "pause", title: "Paused" });
        break;
      case "run.resumed":
        items.push({ ...base, kind: "pause", title: "Resumed" });
        break;
      case "claim.marked": {
        const c = def.coworker.claims.find((x) => x.id === event.claimId);
        const word = { supported: "supported", contradicted: "contradicted", unsure: "not settled" }[event.verdict];
        const n = event.artifactIds.length;
        items.push({ ...base, kind: "mark", title: `Marked a claim as ${word}`, detail: c ? `"${c.text}"${n ? `, citing ${n} document${n === 1 ? "" : "s"}` : ""}` : undefined });
        break;
      }
      case "evidence.searched":
        items.push({ ...base, kind: "search", title: `Searched the documents for "${event.query}"`, detail: `${event.results} matched` });
        break;
      case "claim.challenged": {
        const c = def.coworker.claims.find((x) => x.id === event.claimId);
        items.push({ ...base, kind: "ask", title: `Challenged ${def.coworker.name} on a claim`, detail: c ? `"${c.text}"` : undefined });
        break;
      }
      case "decision.proposed": {
        const o = def.decision.options.find((x) => x.id === event.optionId);
        items.push({ ...base, kind: "decision", title: `Drafted a decision: ${o?.label ?? event.optionId}`, detail: "Not yet submitted" });
        break;
      }
      case "proposal.rejected": {
        const a = def.actions.find((x) => x.id === event.actionId);
        items.push({ ...base, kind: "action", title: `Declined the AI's proposed action: ${a?.label ?? event.actionId}` });
        break;
      }
      case "stage.advanced": {
        const s = def.stages.find((x) => x.id === event.stageId);
        items.push({ ...base, kind: "stage", title: `Moved on to: ${s?.title ?? event.stageId}`, detail: s?.goal });
        break;
      }
      case "consequence.applied": {
        const e = def.endings.find((x) => x.id === event.endingId);
        items.push({
          ...base,
          kind: "consequence",
          title: "The simulated company responded",
          detail: e?.outcomes.map((o) => `${o.label}: ${o.value}`).join(". "),
          note: review ? `Branch rule matched: ${event.endingId}` : undefined,
        });
        break;
      }
      case "message.read":
        break;
    }
  }
  return items;
}
