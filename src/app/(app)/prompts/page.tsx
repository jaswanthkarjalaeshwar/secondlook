import { notFound } from "next/navigation";
import { PromptLibrary } from "@/components/prompt-library";
import { PageBody, PageHeader } from "@/components/ui/basics";
import { can } from "@/server/auth/permissions";
import { requireActor } from "@/server/auth/session";
import { listPrompts } from "@/server/prompts/service";

export const metadata = { title: "Saved prompts" };

export default async function PromptsPage() {
  const actor = await requireActor();
  if (!can(actor, "sim.play")) notFound();
  return (
    <>
      <PageHeader
        title="Saved prompts"
        description="Questions worth asking an AI coworker again. Save them here or from any session, then use them with one click. Only you can see them."
      />
      <PageBody>
        <PromptLibrary initial={await listPrompts(actor)} />
      </PageBody>
    </>
  );
}
