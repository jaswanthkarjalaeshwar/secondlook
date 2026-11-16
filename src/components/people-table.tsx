"use client";

import { Fragment, useMemo, useState, useTransition } from "react";
import { changeRole, changeStatus, changeVertical, saveRetention } from "@/app/actions";
import { VERTICAL_LABEL } from "./ui/basics";

type Person = {
  id: string;
  name: string;
  email: string;
  title: string;
  status: string;
  departmentId: string | null;
  primaryVertical: string | null;
  roles: { key: string; name: string; departmentId: string | null }[];
  extraVerticals: string[];
};
type Role = { key: string; name: string; description: string; permissions: string[] };
type Dept = { id: string; name: string };

export function PeopleTable({
  users,
  roles,
  departments,
  selfId,
  canGrantPlatform,
}: {
  users: Person[];
  roles: Role[];
  departments: Dept[];
  selfId: string;
  canGrantPlatform: boolean;
}) {
  const [q, setQ] = useState("");
  const [dept, setDept] = useState("all");
  const [role, setRole] = useState("all");
  const [openId, setOpenId] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const deptName = (id: string | null) => departments.find((d) => d.id === id)?.name ?? "No department";

  const shown = useMemo(
    () =>
      users.filter(
        (u) =>
          (dept === "all" || u.departmentId === dept) &&
          (role === "all" || u.roles.some((r) => r.key === role)) &&
          `${u.name} ${u.email} ${u.title}`.toLowerCase().includes(q.trim().toLowerCase()),
      ),
    [users, q, dept, role],
  );
  const run = (fn: () => Promise<{ ok: boolean; message?: string; error?: string }>) =>
    start(async () => {
      const r = await fn();
      setMsg({ ok: r.ok, text: r.ok ? (r.message ?? "Saved.") : (r.error ?? "That did not work.") });
    });

  return (
    <div>
      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-[220px] flex-1">
          <label htmlFor="pp-q" className="mb-1 block text-[12.5px] font-semibold">
            Search
          </label>
          <input id="pp-q" className="field" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Name, email or job title" />
        </div>
        <div>
          <label htmlFor="pp-d" className="mb-1 block text-[12.5px] font-semibold">
            Department
          </label>
          <select id="pp-d" className="field !w-60" value={dept} onChange={(e) => setDept(e.target.value)}>
            <option value="all">All departments</option>
            {departments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="pp-r" className="mb-1 block text-[12.5px] font-semibold">
            Role
          </label>
          <select id="pp-r" className="field !w-56" value={role} onChange={(e) => setRole(e.target.value)}>
            <option value="all">Any role</option>
            {roles.map((r) => (
              <option key={r.key} value={r.key}>
                {r.name}
              </option>
            ))}
          </select>
        </div>
        <p className="pb-2 text-[12.5px] text-ink-3" aria-live="polite">
          {shown.length} of {users.length} people
        </p>
      </div>
      {msg ? (
        <p role={msg.ok ? "status" : "alert"} className={`mt-3 text-[13px] ${msg.ok ? "text-good" : "text-bad"}`}>
          {msg.text}
        </p>
      ) : null}

      <div className="panel mt-4 overflow-x-auto">
        <table className="table-base">
          <thead>
            <tr>
              <th scope="col">Person</th>
              <th scope="col">Department</th>
              <th scope="col">Roles</th>
              <th scope="col">Workspaces</th>
              <th scope="col">Status</th>
              <th scope="col">
                <span className="sr-only">Edit</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {shown.length === 0 ? (
              <tr>
                <td colSpan={6} className="py-6 text-center text-ink-2">
                  Nobody matches those filters.
                </td>
              </tr>
            ) : null}
            {shown.map((u) => {
              const open = openId === u.id;
              return (
                <Fragment key={u.id}>
                  <tr>
                    <td>
                      <p className="font-semibold">{u.name}</p>
                      <p className="text-[12.5px] text-ink-2">
                        {u.title} · {u.email}
                      </p>
                    </td>
                    <td>{deptName(u.departmentId)}</td>
                    <td>
                      <div className="flex flex-wrap gap-1">
                        {u.roles.map((r) => (
                          <span key={r.key + r.departmentId} className="tag">
                            {r.name}
                            {r.departmentId ? `: ${deptName(r.departmentId)}` : ""}
                          </span>
                        ))}
                      </div>
                    </td>
                    <td className="text-ink-2">
                      {[u.primaryVertical, ...u.extraVerticals]
                        .filter(Boolean)
                        .map((v) => VERTICAL_LABEL[v as string])
                        .join(", ") || "None"}
                    </td>
                    <td>
                      <span className={u.status === "active" ? "tag tag-good" : "tag tag-warn"}>{u.status === "active" ? "Active" : "Suspended"}</span>
                    </td>
                    <td className="text-right">
                      <button type="button" className="btn btn-secondary btn-sm" aria-expanded={open} onClick={() => setOpenId(open ? null : u.id)}>
                        {open ? "Close" : "Edit access"}
                      </button>
                    </td>
                  </tr>
                  {open ? (
                    <tr key={`${u.id}-edit`}>
                      <td colSpan={6} className="!bg-sunken">
                        <div className="grid gap-6 py-2 md:grid-cols-3">
                          <fieldset disabled={pending}>
                            <legend className="text-[13px] font-semibold">Roles</legend>
                            <div className="mt-2 space-y-1.5">
                              {roles
                                .filter((r) => r.key !== "platform_admin" || canGrantPlatform)
                                .map((r) => {
                                  const has = u.roles.some((x) => x.key === r.key);
                                  return (
                                    <label key={r.key} className="flex cursor-pointer items-start gap-2 text-[13px]">
                                      <input
                                        type="checkbox"
                                        className="mt-1 accent-[var(--primary)]"
                                        checked={has}
                                        onChange={(e) => run(() => changeRole(u.id, r.key, e.target.checked, null))}
                                      />
                                      <span>
                                        <span className="font-semibold">{r.name}</span>
                                        <span className="block text-[12px] text-ink-2">
                                          {r.description}
                                          {r.key === "dept_manager" ? " Scoped to the person's own department." : ""}
                                        </span>
                                      </span>
                                    </label>
                                  );
                                })}
                            </div>
                          </fieldset>
                          <fieldset disabled={pending}>
                            <legend className="text-[13px] font-semibold">Additional workspaces</legend>
                            <p className="mt-0.5 text-[12px] text-ink-2">Their primary workspace comes from their department. Grant others here.</p>
                            <div className="mt-2 space-y-1.5">
                              {Object.keys(VERTICAL_LABEL)
                                .filter((v) => v !== u.primaryVertical)
                                .map((v) => (
                                  <label key={v} className="flex cursor-pointer items-center gap-2 text-[13px]">
                                    <input
                                      type="checkbox"
                                      className="accent-[var(--primary)]"
                                      checked={u.extraVerticals.includes(v)}
                                      onChange={(e) => run(() => changeVertical(u.id, v, e.target.checked))}
                                    />
                                    {VERTICAL_LABEL[v]}
                                  </label>
                                ))}
                            </div>
                          </fieldset>
                          <div>
                            <p className="text-[13px] font-semibold">Account</p>
                            <p className="mt-0.5 text-[12px] text-ink-2">Suspending signs the person out and blocks sign-in. Their results are kept.</p>
                            <button
                              type="button"
                              className={u.status === "active" ? "btn btn-danger btn-sm mt-2" : "btn btn-secondary btn-sm mt-2"}
                              disabled={pending || u.id === selfId}
                              onClick={() => run(() => changeStatus(u.id, u.status === "active" ? "suspended" : "active"))}
                            >
                              {u.status === "active" ? "Suspend account" : "Reactivate account"}
                            </button>
                            {u.id === selfId ? <p className="mt-1 text-[12px] text-ink-3">You cannot suspend yourself.</p> : null}
                          </div>
                        </div>
                      </td>
                    </tr>
                  ) : null}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function RetentionForm({
  initial,
}: {
  initial: { minCohortSize: number; traceRetentionDays: number; learnerMemoryRetentionDays: number; conversationRetentionDays: number };
}) {
  const [v, setV] = useState(initial);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const field = (key: keyof typeof v, label: string, hint: string, min: number, max: number) => (
    <div>
      <label htmlFor={`rt-${key}`} className="mb-1 block text-[12.5px] font-semibold">
        {label}
      </label>
      <input
        id={`rt-${key}`}
        type="number"
        min={min}
        max={max}
        className="field num !w-32"
        value={v[key]}
        onChange={(e) => setV({ ...v, [key]: Number(e.target.value) })}
        aria-describedby={`rt-${key}-h`}
      />
      <p id={`rt-${key}-h`} className="mt-1 max-w-[34ch] text-[12px] text-ink-3">
        {hint}
      </p>
    </div>
  );
  return (
    <form
      className="panel p-4"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const r = await saveRetention(v);
          setMsg({ ok: r.ok, text: r.ok ? (r.message ?? "Saved.") : r.error });
        });
      }}
    >
      <div className="flex flex-wrap gap-8">
        {field("minCohortSize", "Minimum group size", "Group results are hidden below this many learners. 3 to 50.", 3, 50)}
        {field("traceRetentionDays", "AI trace retention (days)", "How long model call records are kept for the operations console. 1 to 365.", 1, 365)}
        {field("learnerMemoryRetentionDays", "Coaching note retention (days)", "How long a learner's practice notes are kept. 7 to 730.", 7, 730)}
        {field("conversationRetentionDays", "Conversation retention (days)", "How long a learner's coworker chat turns are kept. 1 to 365.", 1, 365)}
      </div>
      <div className="mt-4 flex items-center gap-3">
        <button type="submit" className="btn btn-primary" disabled={pending}>
          Save privacy settings
        </button>
        {msg ? (
          <p role={msg.ok ? "status" : "alert"} className={`text-[13px] ${msg.ok ? "text-good" : "text-bad"}`}>
            {msg.text}
          </p>
        ) : null}
      </div>
    </form>
  );
}
