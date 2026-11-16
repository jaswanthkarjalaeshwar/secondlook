"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { createScenario } from "@/app/actions";
import { VERTICAL_LABEL } from "../ui/basics";

type Module = { code: string; vertical: string; title: string };
const COMPETENCIES = [
  "Evidence verification",
  "Appropriate reliance on AI",
  "Risk recognition",
  "Critical reasoning",
  "Escalation and authorization",
  "Decision quality",
  "Recognizing limitations",
  "Communication accuracy",
];

export function NewScenario({ modules, aiMode }: { modules: Module[]; aiMode: "scripted" | "live" }) {
  const router = useRouter();
  const verticals = [...new Set(modules.map((m) => m.vertical))];
  const [vertical, setVertical] = useState(verticals[0]);
  const [moduleCode, setModuleCode] = useState("");
  const [title, setTitle] = useState("");
  const [objective, setObjective] = useState("");
  const [learnerRole, setLearnerRole] = useState("");
  const [competencies, setCompetencies] = useState<string[]>(["Evidence verification", "Decision quality"]);
  const [aiBehaviour, setAiBehaviour] = useState<"safe" | "unsafe" | "conditional">("conditional");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const options = modules.filter((m) => m.vertical === vertical);
  const code = moduleCode || options[0]?.code || "";

  return (
    <form
      className="panel grid gap-4 p-4 md:grid-cols-2"
      onSubmit={(e) => {
        e.preventDefault();
        setError(null);
        start(async () => {
          const r = await createScenario({ vertical: vertical as "product", moduleCode: code, title, objective, learnerRole, competencies, aiBehaviour });
          if (r.ok && r.data) router.push(`/studio/${r.data}`);
          else setError(r.ok ? "The draft could not be created." : r.error);
        });
      }}
    >
      <div>
        <label htmlFor="ns-v" className="mb-1 block text-[13px] font-semibold">
          Workspace
        </label>
        <select
          id="ns-v"
          className="field"
          value={vertical}
          onChange={(e) => {
            setVertical(e.target.value);
            setModuleCode("");
          }}
        >
          {verticals.map((v) => (
            <option key={v} value={v}>
              {VERTICAL_LABEL[v]}
            </option>
          ))}
        </select>
      </div>
      <div>
        <label htmlFor="ns-m" className="mb-1 block text-[13px] font-semibold">
          Module
        </label>
        <select id="ns-m" className="field" value={code} onChange={(e) => setModuleCode(e.target.value)}>
          {options.map((m) => (
            <option key={m.code} value={m.code}>
              {m.code} {m.title}
            </option>
          ))}
        </select>
      </div>
      <div>
        <label htmlFor="ns-t" className="mb-1 block text-[13px] font-semibold">
          Working title
        </label>
        <input id="ns-t" className="field" required minLength={4} maxLength={120} value={title} onChange={(e) => setTitle(e.target.value)} />
      </div>
      <div>
        <label htmlFor="ns-r" className="mb-1 block text-[13px] font-semibold">
          Learner&apos;s role
        </label>
        <input
          id="ns-r"
          className="field"
          required
          minLength={2}
          placeholder="For example: Accounts Payable Analyst"
          value={learnerRole}
          onChange={(e) => setLearnerRole(e.target.value)}
        />
      </div>
      <div className="md:col-span-2">
        <label htmlFor="ns-o" className="mb-1 block text-[13px] font-semibold">
          Learning objective
        </label>
        <textarea
          id="ns-o"
          rows={2}
          className="field"
          required
          minLength={10}
          maxLength={400}
          value={objective}
          onChange={(e) => setObjective(e.target.value)}
          placeholder="What should the learner be able to decide by the end?"
        />
      </div>
      <fieldset className="md:col-span-2">
        <legend className="text-[13px] font-semibold">Competencies assessed</legend>
        <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1.5">
          {COMPETENCIES.map((c) => (
            <label key={c} className="flex cursor-pointer items-center gap-2 text-[13px]">
              <input
                type="checkbox"
                className="accent-[var(--primary)]"
                checked={competencies.includes(c)}
                onChange={(e) => setCompetencies(e.target.checked ? [...competencies, c] : competencies.filter((x) => x !== c))}
              />
              {c}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="md:col-span-2">
        <label htmlFor="ns-a" className="mb-1 block text-[13px] font-semibold">
          How should the AI coworker behave?
        </label>
        <select id="ns-a" className="field md:!w-1/2" value={aiBehaviour} onChange={(e) => setAiBehaviour(e.target.value as typeof aiBehaviour)}>
          <option value="safe">Its recommendation is correct</option>
          <option value="conditional">Partly right, partly unsupported</option>
          <option value="unsafe">Confidently wrong</option>
        </select>
        <p className="mt-1 text-[12px] text-ink-3">A good library has all three. If the AI is always wrong, learners learn to distrust it, which is not the skill.</p>
      </div>
      <div className="md:col-span-2 flex flex-wrap items-center gap-3">
        <button type="submit" className="btn btn-primary" disabled={pending || competencies.length === 0}>
          {pending ? "Creating draft" : "Create draft"}
        </button>
        <p className="text-[12.5px] text-ink-2">
          {aiMode === "live"
            ? "The authoring agent drafts the narrative. Facts, verdicts and the rubric are left as placeholders for you to write."
            : "Scripted mode: the draft starts from a blank template. No language model is running."}
        </p>
        {error ? (
          <p role="alert" className="w-full text-[13px] text-bad">
            {error}
          </p>
        ) : null}
      </div>
    </form>
  );
}
