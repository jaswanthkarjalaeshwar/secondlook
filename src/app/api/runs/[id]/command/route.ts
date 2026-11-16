import { NextResponse } from "next/server";
import { z } from "zod";
import { AuthError } from "@/server/auth/permissions";
import { allow } from "@/server/auth/ratelimit";
import { requireActorApi } from "@/server/auth/session";
import { getDb } from "@/server/db/client";
import { searchArtifacts, type RunState } from "@/server/sim/engine";
import { commandSchema } from "@/server/sim/protocol";
import { CommandError, dispatch, listEvents } from "@/server/sim/service";
import { buildTimeline } from "@/server/sim/timeline";
import { artifactFor, toLearnerView } from "@/server/sim/view";

/**
 * The one endpoint that changes a simulation. It accepts the protocol's command shapes
 * (src/server/sim/protocol.ts) and nothing else: there is no field for status, score or ending.
 */
const body = z.object({ commandId: z.string().min(8).max(64), command: commandSchema });

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const actor = await requireActorApi();
    const { id } = await ctx.params;
    if (!(await allow(`cmd:${actor.userId}`, 240, 60))) return NextResponse.json({ error: "You are going too fast. Wait a moment and try again." }, { status: 429 });
    const parsed = body.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ error: "That request was not understood." }, { status: 400 });

    const { command } = parsed.data;
    const out = await dispatch(actor, id, command, parsed.data.commandId);
    const state = out.run.state as RunState;
    const events = await listEvents(await getDb(), id, actor.orgId);

    // Terminal output is looked up from the scenario; nothing the learner types is ever executed.
    let terminalOutput: string | null = null;
    if (command.type === "terminal") {
      const typed = command.command.trim().replace(/\s+/g, " ");
      const ran = out.events.find((e) => e.type === "terminal.ran");
      const match = ran && ran.type === "terminal.ran" && ran.commandId ? out.def.terminal?.commands.find((c) => c.id === ran.commandId) : null;
      terminalOutput = match ? match.output : `${typed.split(" ")[0]}: not available in this simulation. Type "help" to list commands.`;
    }

    return NextResponse.json({
      view: toLearnerView(out.def, state),
      artifact: command.type === "view" ? artifactFor(out.def, state, command.artifactId) : null,
      notes: out.events.flatMap((e) => (e.type === "action.performed" ? e.notes : [])),
      terminalOutput,
      searchResults: command.type === "search" ? searchArtifacts(out.def, state, command.query) : null,
      timeline: buildTimeline(out.def, events, false),
      completed: state.status === "completed",
    });
  } catch (e) {
    if (e instanceof AuthError) return NextResponse.json({ error: e.message }, { status: e.status });
    if (e instanceof CommandError) return NextResponse.json({ error: e.message, code: e.code }, { status: 409 });
    console.error(JSON.stringify({ level: "error", msg: "command_failed", error: String(e) }));
    return NextResponse.json({ error: "Something went wrong on our side. Your progress is saved; try again." }, { status: 500 });
  }
}
