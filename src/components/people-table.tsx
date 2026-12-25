"use client";

import * as Dialog from "@radix-ui/react-dialog";
import { Check, Copy, Search, UserPlus } from "lucide-react";
import { Fragment, useMemo, useState, useTransition, type FormEvent } from "react";
import {
  addDepartment,
  addTeam,
  changeRole,
  changeStatus,
  changeVertical,
  createSignInLink,
  erasePerson,
  inviteSomeone,
  runRetention,
  saveRetention,
  updateProfile,
  withdrawInvite,
} from "@/app/actions";
import { Avatar, Field, fmtDate, VERTICAL_LABEL } from "./ui/basics";
import { ask } from "@/components/ui/confirm";
import { Sheet } from "@/components/ui/sheet";

type Person = {
  id: string;
  name: string;
  email: string;
  title: string;
  status: string;
  departmentId: string | null;
  teamId: string | null;
  primaryVertical: string | null;
  roles: { key: string; name: string; departmentId: string | null }[];
  extraVerticals: string[];
};
type Role = { key: string; name: string; description: string; permissions: string[] };
type Dept = { id: string; name: string };
type Team = { id: string; name: string; departmentId: string };
type Link = { name: string; url: string; expiresAt: string; purpose: "invite" | "reset" };
type Result = { ok: boolean; message?: string; error?: string };

const STATUS: Record<string, [label: string, tone: string]> = { active: ["Active", "tag-good"], invited: ["Invited", "tag-primary"], suspended: ["Suspended", "tag-warn"] };

function Message({ msg }: { msg: { ok: boolean; text: string } | null }) {
  return msg ? (
    <p role={msg.ok ? "status" : "alert"} className={`text-[14px] ${msg.ok ? "text-good" : "text-bad"}`}>
      {msg.text}
    </p>
  ) : null;
}

/** The link is shown once. SecondLook sends no email, so the administrator passes it on. */
function LinkCard({ link, onDone }: { link: Link; onDone: () => void }) {
  const [copied, setCopied] = useState(false);
  return (
    <div>
      <p className="text-ink-2">
        {link.purpose === "invite"
          ? `Send this link to ${link.name} through a channel you trust. They choose a password and can start straight away.`
          : `Send this link to ${link.name} through a channel you trust. Their current password works until they choose a new one.`}
      </p>
      <label htmlFor="link-url" className="mb-1.5 mt-5 block text-[13px] font-semibold">
        One-time link
      </label>
      <div className="flex gap-2">
        <input id="link-url" readOnly value={link.url} className="field min-w-0 flex-1 font-mono !text-[13px]" onFocus={(e) => e.currentTarget.select()} />
        <button
          type="button"
          className="btn btn-primary"
          onClick={() =>
            navigator.clipboard.writeText(link.url).then(
              () => setCopied(true),
              () => document.querySelector<HTMLInputElement>("#link-url")?.select(),
            )
          }
        >
          {copied ? <Check size={16} aria-hidden="true" /> : <Copy size={16} aria-hidden="true" />}
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
      <p className="mt-3 text-[13px] text-ink-3">
        It works once and expires on {fmtDate(link.expiresAt, true)} UTC. You will not be able to see it again, but you can always create a new one.
      </p>
      <div className="mt-6 flex justify-end">
        <button type="button" className="btn btn-secondary" onClick={onDone}>
          Done
        </button>
      </div>
    </div>
  );
}

function InviteForm({ roles, departments, onLink }: { roles: Role[]; departments: Dept[]; onLink: (l: Link) => void }) {
  const [v, setV] = useState({ name: "", email: "", title: "", departmentId: departments[0]?.id ?? "", roleKey: "learner" });
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const set = (patch: Partial<typeof v>) => setV({ ...v, ...patch });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    start(async () => {
      const r = await inviteSomeone({ ...v, departmentId: v.departmentId || null });
      if (r.ok && r.data) onLink({ name: v.name, url: r.data.link, expiresAt: r.data.expiresAt, purpose: "invite" });
      else setError(r.ok ? "The invitation could not be created." : r.error);
    });
  };
  return (
    <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
      <Field id="iv-name" label="Name">
        <input id="iv-name" className="field" required minLength={2} maxLength={120} value={v.name} onChange={(e) => set({ name: e.target.value })} />
      </Field>
      <Field id="iv-email" label="Work email">
        <input id="iv-email" type="email" className="field" required maxLength={200} value={v.email} onChange={(e) => set({ email: e.target.value })} />
      </Field>
      <Field id="iv-title" label="Job title (optional)">
        <input id="iv-title" className="field" maxLength={120} value={v.title} onChange={(e) => set({ title: e.target.value })} />
      </Field>
      <Field id="iv-role" label="Role">
        <select id="iv-role" className="field" value={v.roleKey} onChange={(e) => set({ roleKey: e.target.value })}>
          {roles.map((r) => (
            <option key={r.key} value={r.key}>
              {r.name}
            </option>
          ))}
        </select>
      </Field>
      <Field id="iv-dept" label="Department" className="sm:col-span-2" hint="The department decides which workspace and which simulations they see.">
        <select id="iv-dept" className="field" value={v.departmentId} onChange={(e) => set({ departmentId: e.target.value })}>
          {departments.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name}
            </option>
          ))}
          <option value="">No department</option>
        </select>
      </Field>
      {error ? (
        <p role="alert" className="text-[14px] text-bad sm:col-span-2">
          {error}
        </p>
      ) : null}
      <div className="flex justify-end gap-2 sm:col-span-2">
        <Dialog.Close className="btn btn-secondary">Cancel</Dialog.Close>
        <button type="submit" className="btn btn-primary" disabled={pending}>
          {pending ? "Creating" : "Create invitation"}
        </button>
      </div>
    </form>
  );
}

function ProfileForm({ user, departments, teams, run, pending }: { user: Person; departments: Dept[]; teams: Team[]; run: (fn: () => Promise<Result>) => void; pending: boolean }) {
  const [v, setV] = useState({ name: user.name, title: user.title, departmentId: user.departmentId ?? "", teamId: user.teamId ?? "" });
  const mine = teams.filter((t) => t.departmentId === v.departmentId);
  const id = (k: string) => `pf-${k}-${user.id}`;
  return (
    <form
      className="grid gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        run(() => updateProfile(user.id, { name: v.name, title: v.title, departmentId: v.departmentId || null, teamId: v.teamId || null }));
      }}
    >
      <p className="text-[14px] font-semibold">Details</p>
      <Field id={id("name")} label="Name">
        <input id={id("name")} className="field" required minLength={2} value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} />
      </Field>
      <Field id={id("title")} label="Job title">
        <input id={id("title")} className="field" value={v.title} onChange={(e) => setV({ ...v, title: e.target.value })} />
      </Field>
      <Field id={id("dept")} label="Department">
        <select id={id("dept")} className="field" value={v.departmentId} onChange={(e) => setV({ ...v, departmentId: e.target.value, teamId: "" })}>
          <option value="">No department</option>
          {departments.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name}
            </option>
          ))}
        </select>
      </Field>
      <Field id={id("team")} label="Team">
        <select id={id("team")} className="field" value={v.teamId} disabled={!mine.length} onChange={(e) => setV({ ...v, teamId: e.target.value })}>
          <option value="">No team</option>
          {mine.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </select>
      </Field>
      <button type="submit" className="btn btn-secondary btn-sm justify-self-start" disabled={pending}>
        Save details
      </button>
    </form>
  );
}

export function PeopleTable({
  users,
  roles,
  departments,
  teams,
  selfId,
  canGrantPlatform,
  canErase,
}: {
  users: Person[];
  roles: Role[];
  departments: Dept[];
  teams: Team[];
  selfId: string;
  canGrantPlatform: boolean;
  canErase: boolean;
}) {
  const [q, setQ] = useState("");
  const [dept, setDept] = useState("all");
  const [role, setRole] = useState("all");
  const [openId, setOpenId] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [sheet, setSheet] = useState<"invite" | Link | null>(null);
  const [erase, setErase] = useState<Person | null>(null);
  const [pending, start] = useTransition();
  const deptName = (id: string | null) => departments.find((d) => d.id === id)?.name ?? "No department";
  const grantable = roles.filter((r) => r.key !== "platform_admin" || canGrantPlatform);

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
  const run = (fn: () => Promise<Result>) =>
    start(async () => {
      const r = await fn();
      setMsg({ ok: r.ok, text: r.ok ? (r.message ?? "Saved.") : (r.error ?? "That did not work.") });
    });
  const newLink = (u: Person) =>
    start(async () => {
      const r = await createSignInLink(u.id);
      if (r.ok && r.data) setSheet({ name: u.name, url: r.data.link, expiresAt: r.data.expiresAt, purpose: r.data.purpose });
      else setMsg({ ok: false, text: r.ok ? "The link could not be created." : r.error });
    });

  return (
    <div>
      <div className="flex flex-wrap items-center gap-2">
        <label className="relative min-w-[220px] flex-1">
          <span className="sr-only">Search people</span>
          <Search size={16} className="pointer-events-none absolute left-3 top-[11px] text-ink-3" aria-hidden="true" />
          <input type="search" className="field search-field" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Name, email or job title" />
        </label>
        <select aria-label="Department" className="field !w-auto max-w-[230px]" value={dept} onChange={(e) => setDept(e.target.value)}>
          <option value="all">All departments</option>
          {departments.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name}
            </option>
          ))}
        </select>
        <select aria-label="Role" className="field !w-auto" value={role} onChange={(e) => setRole(e.target.value)}>
          <option value="all">Any role</option>
          {roles.map((r) => (
            <option key={r.key} value={r.key}>
              {r.name}
            </option>
          ))}
        </select>
        <button type="button" className="btn btn-primary" onClick={() => setSheet("invite")}>
          <UserPlus size={16} aria-hidden="true" />
          Invite someone
        </button>
      </div>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 px-1">
        <p className="text-[13px] text-ink-3" aria-live="polite">
          {shown.length} of {users.length} people
        </p>
        <Message msg={msg} />
      </div>

      <div className="panel mt-3 overflow-x-auto">
        <table className="table-base">
          <thead>
            <tr>
              <th scope="col">Person</th>
              <th scope="col">Department</th>
              <th scope="col">Roles</th>
              <th scope="col">Status</th>
              <th scope="col">
                <span className="sr-only">Edit</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {shown.length === 0 ? (
              <tr>
                <td colSpan={5} className="!py-8 text-center text-ink-2">
                  Nobody matches those filters.
                </td>
              </tr>
            ) : null}
            {shown.map((u) => {
              const open = openId === u.id;
              const [label, tone] = STATUS[u.status] ?? [u.status, ""];
              return (
                <Fragment key={u.id}>
                  <tr>
                    <td>
                      <div className="flex items-center gap-3">
                        <Avatar name={u.name} size={34} />
                        <div className="min-w-0">
                          <p className="font-medium leading-tight">{u.name}</p>
                          <p className="text-[13px] text-ink-3">{[u.title, u.email].filter(Boolean).join(" · ")}</p>
                        </div>
                      </div>
                    </td>
                    <td className="text-ink-2">
                      {deptName(u.departmentId)}
                      {u.extraVerticals.length ? <span className="block text-[13px] text-ink-3">Also {u.extraVerticals.map((v) => VERTICAL_LABEL[v]).join(", ")}</span> : null}
                    </td>
                    <td className="text-ink-2">{u.roles.map((r) => r.name).join(", ") || "None"}</td>
                    <td>
                      <span className={`tag ${tone}`}>{label}</span>
                    </td>
                    <td className="text-right">
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        aria-expanded={open}
                        aria-label={`${open ? "Close" : "Edit"} ${u.name}`}
                        onClick={() => setOpenId(open ? null : u.id)}
                      >
                        {open ? "Close" : "Edit"}
                      </button>
                    </td>
                  </tr>
                  {open ? (
                    <tr key={`${u.id}-edit`}>
                      <td colSpan={5} className="!bg-sunken !p-5">
                        <div className="grid gap-x-8 gap-y-7 md:grid-cols-3">
                          <ProfileForm user={u} departments={departments} teams={teams} run={run} pending={pending} />
                          <fieldset disabled={pending} className="min-w-0">
                            <legend className="text-[14px] font-semibold">Roles</legend>
                            <div className="mt-3 space-y-2.5">
                              {grantable.map((r) => {
                                const has = u.roles.find((x) => x.key === r.key);
                                return (
                                  <label key={r.key} className="flex cursor-pointer items-start gap-2.5">
                                    <input type="checkbox" className="check mt-0.5" checked={!!has} onChange={(e) => run(() => changeRole(u.id, r.key, e.target.checked, null))} />
                                    <span>
                                      <span className="block text-[14px] font-medium leading-tight">
                                        {r.name}
                                        {has?.departmentId ? `: ${deptName(has.departmentId)}` : ""}
                                      </span>
                                      <span className="block text-[13px] text-ink-3">
                                        {r.description}
                                        {r.key === "dept_manager" ? " Limited to the person's own department." : ""}
                                      </span>
                                    </span>
                                  </label>
                                );
                              })}
                            </div>
                          </fieldset>
                          <div className="space-y-6">
                            <fieldset disabled={pending}>
                              <legend className="text-[14px] font-semibold">Additional workspaces</legend>
                              <p className="mt-0.5 text-[13px] text-ink-3">The primary workspace comes from the department.</p>
                              <div className="mt-2.5 space-y-2">
                                {Object.keys(VERTICAL_LABEL)
                                  .filter((v) => v !== u.primaryVertical)
                                  .map((v) => (
                                    <label key={v} className="flex cursor-pointer items-center gap-2.5 text-[14px]">
                                      <input
                                        type="checkbox"
                                        className="check"
                                        checked={u.extraVerticals.includes(v)}
                                        onChange={(e) => run(() => changeVertical(u.id, v, e.target.checked))}
                                      />
                                      {VERTICAL_LABEL[v]}
                                    </label>
                                  ))}
                              </div>
                            </fieldset>
                            <div>
                              <p className="text-[14px] font-semibold">Sign-in</p>
                              {u.status === "invited" ? (
                                <>
                                  <p className="mt-0.5 text-[13px] text-ink-3">They have not joined yet.</p>
                                  <div className="mt-2.5 flex flex-wrap gap-2">
                                    <button type="button" className="btn btn-secondary btn-sm" disabled={pending} onClick={() => newLink(u)}>
                                      New invitation link
                                    </button>
                                    <button
                                      type="button"
                                      className="btn btn-danger btn-sm"
                                      disabled={pending}
                                      onClick={async () => {
                                        const yes = await ask({
                                          title: `Cancel the invitation for ${u.name}?`,
                                          body: "The link stops working. You can invite them again later.",
                                          action: "Cancel invitation",
                                          keep: "Keep it",
                                        });
                                        if (yes) run(() => withdrawInvite(u.id));
                                      }}
                                    >
                                      Cancel invitation
                                    </button>
                                  </div>
                                </>
                              ) : (
                                <>
                                  <p className="mt-0.5 text-[13px] text-ink-3">Suspending signs the person out and blocks sign-in. Their results are kept.</p>
                                  <div className="mt-2.5 flex flex-wrap gap-2">
                                    {u.status === "active" ? (
                                      <button type="button" className="btn btn-secondary btn-sm" disabled={pending} onClick={() => newLink(u)}>
                                        Password link
                                      </button>
                                    ) : null}
                                    <button
                                      type="button"
                                      className={u.status === "active" ? "btn btn-danger btn-sm" : "btn btn-secondary btn-sm"}
                                      disabled={pending || u.id === selfId}
                                      onClick={() => run(() => changeStatus(u.id, u.status === "active" ? "suspended" : "active"))}
                                    >
                                      {u.status === "active" ? "Suspend account" : "Reactivate account"}
                                    </button>
                                    {canErase && u.id !== selfId ? (
                                      <button type="button" className="btn btn-danger btn-sm" disabled={pending} onClick={() => setErase(u)}>
                                        Erase data
                                      </button>
                                    ) : null}
                                  </div>
                                  {u.id === selfId ? <p className="mt-1.5 text-[13px] text-ink-3">You cannot suspend or erase yourself.</p> : null}
                                </>
                              )}
                            </div>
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

      <Dialog.Root open={!!sheet} onOpenChange={(o) => !o && setSheet(null)}>
        <Dialog.Portal>
          <Dialog.Overlay className="scrim" />
          <Sheet className="sheet top-[10vh] w-[min(560px,calc(100vw-32px))] p-6" aria-describedby={undefined}>
            <Dialog.Title className="title-2 mb-5">{sheet === "invite" ? "Invite someone" : sheet?.purpose === "reset" ? "Password link" : "Invitation ready"}</Dialog.Title>
            {sheet === "invite" ? (
              <InviteForm roles={grantable} departments={departments} onLink={setSheet} />
            ) : sheet ? (
              <LinkCard link={sheet} onDone={() => setSheet(null)} />
            ) : null}
          </Sheet>
        </Dialog.Portal>
      </Dialog.Root>

      <Dialog.Root open={!!erase} onOpenChange={(o) => !o && setErase(null)}>
        <Dialog.Portal>
          <Dialog.Overlay className="scrim" />
          <Sheet className="sheet top-[16vh] w-[min(500px,calc(100vw-32px))] p-6">
            <Dialog.Title className="title-2">Erase data for {erase?.name}</Dialog.Title>
            <Dialog.Description className="mt-2 text-ink-2">
              This removes every session, result, conversation, coaching note and saved prompt. It cannot be undone. If they asked for a copy, let them download it from Settings
              first.
            </Dialog.Description>
            <div className="mt-6 grid gap-2">
              {(
                [
                  [false, "Erase their data", "The account stays. Assigned work goes back to not started."],
                  [true, "Erase their data and close the account", "The profile is anonymized and they can no longer sign in."],
                ] as const
              ).map(([account, title, note]) => (
                <button
                  key={title}
                  type="button"
                  className="option !block text-left"
                  disabled={pending}
                  onClick={() => {
                    const who = erase!;
                    setErase(null);
                    setOpenId(null);
                    run(() => erasePerson(who.id, account));
                  }}
                >
                  <span className="block font-semibold text-bad">{title}</span>
                  <span className="block text-[14px] text-ink-2">{note}</span>
                </button>
              ))}
            </div>
            <div className="mt-5 flex justify-end">
              <Dialog.Close className="btn btn-secondary">Cancel</Dialog.Close>
            </div>
          </Sheet>
        </Dialog.Portal>
      </Dialog.Root>
    </div>
  );
}

/** Departments decide the workspace people see. Teams are what a manager can assign work to. */
export function DepartmentList({ departments, teams, users }: { departments: (Dept & { vertical: string })[]; teams: Team[]; users: Person[] }) {
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const submit = (e: FormEvent<HTMLFormElement>, fn: (f: FormData) => Promise<Result>) => {
    e.preventDefault();
    const form = e.currentTarget;
    start(async () => {
      const r = await fn(new FormData(form));
      setMsg({ ok: r.ok, text: r.ok ? (r.message ?? "Saved.") : (r.error ?? "That did not work.") });
      if (r.ok) form.reset();
    });
  };
  return (
    <div>
      <ul className="panel rows">
        {departments.map((d) => (
          <li key={d.id} className="flex flex-wrap items-center gap-x-6 gap-y-3 px-5 py-4">
            <div className="min-w-[220px] flex-1">
              <p className="font-medium">{d.name}</p>
              <p className="text-[13px] text-ink-3">
                {VERTICAL_LABEL[d.vertical]} workspace · {users.filter((u) => u.departmentId === d.id).length} people ·{" "}
                {teams
                  .filter((t) => t.departmentId === d.id)
                  .map((t) => t.name)
                  .join(", ") || "no teams yet"}
              </p>
            </div>
            <form className="flex gap-2" onSubmit={(e) => submit(e, (f) => addTeam(d.id, String(f.get("team") ?? "")))}>
              <input name="team" required minLength={2} maxLength={80} aria-label={`New team in ${d.name}`} placeholder="New team" className="field field-sm !w-44" />
              <button type="submit" className="btn btn-secondary btn-sm" disabled={pending}>
                Add team
              </button>
            </form>
          </li>
        ))}
        <li className="px-5 py-4">
          <form className="flex flex-wrap items-center gap-2" onSubmit={(e) => submit(e, (f) => addDepartment(String(f.get("vertical")), String(f.get("name") ?? "")))}>
            <input
              name="name"
              required
              minLength={2}
              maxLength={80}
              aria-label="New department name"
              placeholder="New department"
              className="field field-sm min-w-[180px] flex-1"
            />
            <select name="vertical" aria-label="Workspace for the new department" className="field field-sm !w-auto">
              {Object.entries(VERTICAL_LABEL).map(([v, l]) => (
                <option key={v} value={v}>
                  {l} workspace
                </option>
              ))}
            </select>
            <button type="submit" className="btn btn-secondary btn-sm" disabled={pending}>
              Add department
            </button>
          </form>
        </li>
      </ul>
      <div className="mt-2 px-1">
        <Message msg={msg} />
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
    <Field id={`rt-${key}`} label={label} hint={hint}>
      <input
        id={`rt-${key}`}
        type="number"
        min={min}
        max={max}
        className="field num !w-28"
        value={v[key]}
        onChange={(e) => setV({ ...v, [key]: Number(e.target.value) })}
        aria-describedby={`rt-${key}-hint`}
      />
    </Field>
  );
  return (
    <form
      className="panel p-6"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const r = await saveRetention(v);
          setMsg({ ok: r.ok, text: r.ok ? (r.message ?? "Saved.") : r.error });
        });
      }}
    >
      <div className="grid gap-x-8 gap-y-6 sm:grid-cols-2 lg:grid-cols-4">
        {field("minCohortSize", "Minimum group size", "Group results are hidden below this many learners. 3 to 50.", 3, 50)}
        {field("traceRetentionDays", "AI trace retention (days)", "How long model call records are kept for the operations console. 1 to 365.", 1, 365)}
        {field("learnerMemoryRetentionDays", "Coaching note retention (days)", "How long a learner's practice notes are kept. 7 to 730.", 7, 730)}
        {field("conversationRetentionDays", "Conversation retention (days)", "How long a learner's coworker chat turns are kept. 1 to 365.", 1, 365)}
      </div>
      <div className="mt-6 flex flex-wrap items-center gap-3">
        <button type="submit" className="btn btn-primary" disabled={pending}>
          Save privacy settings
        </button>
        <button
          type="button"
          className="btn btn-secondary"
          disabled={pending}
          onClick={() =>
            start(async () => {
              const r = await runRetention();
              setMsg({ ok: r.ok, text: r.ok ? (r.message ?? "Done.") : r.error });
            })
          }
        >
          Remove expired data now
        </button>
        <Message msg={msg} />
      </div>
      <p className="mt-3 text-[13px] text-ink-3">Expired data is also removed automatically, a few times a day.</p>
    </form>
  );
}
