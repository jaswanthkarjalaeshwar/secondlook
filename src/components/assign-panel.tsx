"use client";

import { useState, useTransition } from "react";
import { assign } from "@/app/actions";
import { VERTICAL_LABEL } from "./ui/basics";

type Targets = {
  departments: { id: string; name: string; vertical: string }[];
  teams: { id: string; name: string; departmentId: string }[];
  users: { id: string; name: string; title: string }[];
  scenarios: { id: string; title: string; vertical: string }[];
  titles: string[];
};

export function AssignPanel({ targets }: { targets: Targets }) {
  const [scenarioId, setScenarioId] = useState(targets.scenarios[0]?.id ?? "");
  const [mode, setMode] = useState<"practice" | "assessment">("practice");
  const [targetType, setTargetType] = useState<"department" | "team" | "role" | "user">("department");
  const [targetId, setTargetId] = useState("");
  const [dueAt, setDueAt] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();

  const options =
    targetType === "department"
      ? targets.departments.map((d) => [d.id, d.name])
      : targetType === "team"
        ? targets.teams.map((t) => [t.id, `${t.name} (${targets.departments.find((d) => d.id === t.departmentId)?.name ?? ""})`])
        : targetType === "role"
          ? targets.titles.map((t) => [t, t])
          : targets.users.map((u) => [u.id, `${u.name}, ${u.title}`]);
  const chosen = targetId || options[0]?.[0] || "";

  if (!targets.scenarios.length) return <p className="text-ink-2">There are no published scenarios for the departments you manage.</p>;
  return (
    <form
      className="panel grid gap-4 p-4 md:grid-cols-2 xl:grid-cols-[1.4fr_0.8fr_0.8fr_1.2fr_0.9fr_auto] xl:items-end"
      onSubmit={(e) => {
        e.preventDefault();
        setMsg(null);
        start(async () => {
          const r = await assign({ scenarioId, mode, targetType, targetId: chosen, dueAt });
          setMsg({ ok: r.ok, text: r.ok ? (r.message ?? "Assigned.") : r.error });
        });
      }}
    >
      <div>
        <label htmlFor="as-s" className="mb-1 block text-[12.5px] font-semibold">
          Scenario
        </label>
        <select id="as-s" className="field" value={scenarioId} onChange={(e) => setScenarioId(e.target.value)}>
          {targets.scenarios.map((s) => (
            <option key={s.id} value={s.id}>
              {s.title} ({VERTICAL_LABEL[s.vertical]})
            </option>
          ))}
        </select>
      </div>
      <div>
        <label htmlFor="as-m" className="mb-1 block text-[12.5px] font-semibold">
          Type
        </label>
        <select id="as-m" className="field" value={mode} onChange={(e) => setMode(e.target.value as "practice" | "assessment")}>
          <option value="practice">Practice</option>
          <option value="assessment">Scored assessment</option>
        </select>
      </div>
      <div>
        <label htmlFor="as-t" className="mb-1 block text-[12.5px] font-semibold">
          Assign by
        </label>
        <select
          id="as-t"
          className="field"
          value={targetType}
          onChange={(e) => {
            setTargetType(e.target.value as typeof targetType);
            setTargetId("");
          }}
        >
          <option value="department">Department</option>
          <option value="team">Team</option>
          <option value="role">Job title</option>
          <option value="user">Individual</option>
        </select>
      </div>
      <div>
        <label htmlFor="as-id" className="mb-1 block text-[12.5px] font-semibold">
          Who
        </label>
        <select id="as-id" className="field" value={chosen} onChange={(e) => setTargetId(e.target.value)}>
          {options.map(([id, label]) => (
            <option key={id} value={id}>
              {label}
            </option>
          ))}
        </select>
      </div>
      <div>
        <label htmlFor="as-d" className="mb-1 block text-[12.5px] font-semibold">
          Due date (optional)
        </label>
        <input id="as-d" type="date" className="field" value={dueAt} onChange={(e) => setDueAt(e.target.value)} />
      </div>
      <button type="submit" className="btn btn-primary" disabled={pending || !chosen}>
        {pending ? "Assigning" : "Assign"}
      </button>
      {msg ? (
        <p role={msg.ok ? "status" : "alert"} className={`md:col-span-2 xl:col-span-6 text-[13px] ${msg.ok ? "text-good" : "text-bad"}`}>
          {msg.text}
        </p>
      ) : null}
    </form>
  );
}
