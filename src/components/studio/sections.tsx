"use client";

import type { ReactNode } from "react";
import { COMPETENCIES } from "@/server/content/competencies";
import { VERTICAL_APPS, type Action, type Artifact, type Scenario, type Vertical } from "@/server/sim/definition";
import { Section } from "../ui/basics";
import { freshId, Grid, List, Many, Num, Pick, Text, useDef, When, Words, type Path } from "./fields";
import { ask } from "@/components/ui/confirm";

type Options = readonly (readonly [string, string])[];
type Character = Scenario["characters"][number];
type Claim = Scenario["coworker"]["claims"][number];
type Topic = Scenario["coworker"]["topics"][number];
type Effect = Action["effects"][number];
type Option = Scenario["decision"]["options"][number];
type Ending = Scenario["endings"][number];
type Criterion = Scenario["rubric"]["criteria"][number];
type Stage = Scenario["stages"][number];
type Command = NonNullable<Scenario["terminal"]>["commands"][number];

const Pair = ({ children }: { children: ReactNode }) => <div className="grid gap-5 md:grid-cols-2">{children}</div>;
const useApps = (): Options => (VERTICAL_APPS[useDef().get<Vertical>(["vertical"]) ?? "product"] ?? []).map((a) => [a.key, a.label] as const);

/* ---- Story ------------------------------------------------------------------------------------ */

export function StorySection() {
  const { refs } = useDef();
  return (
    <>
      <Section title="Story" description="What the learner is told before they open anything.">
        <div className="panel space-y-5 p-6">
          <Pair>
            <Text label="Title" path={["title"]} />
            <Text label="Learner's role" path={["learnerRole"]} />
          </Pair>
          <Text label="Tagline" path={["tagline"]} hint="One sentence that names the tension without giving away the answer." />
          <Text label="Learning objective" path={["objective"]} rows={2} />
          <Text label="Situation brief" path={["brief"]} rows={4} hint="What the learner walks into, who is asking for what, and by when." />
          <Pair>
            <Pick
              label="Difficulty"
              path={["difficulty"]}
              options={[
                ["foundation", "Foundation"],
                ["intermediate", "Intermediate"],
                ["advanced", "Advanced"],
              ]}
            />
            <Num label="Minutes to complete" path={["estimatedMinutes"]} min={1} max={120} />
          </Pair>
          <Many
            label="Skills it assesses"
            path={["competencies"]}
            options={COMPETENCIES.map((c) => ({ id: c, label: c }))}
            hint="Every scoring criterion must belong to one of these."
          />
        </div>
      </Section>

      <Section title="People" description="Colleagues who can send messages. The AI coworker has its own section.">
        <List<Character>
          path={["characters"]}
          title={(c) => c.name}
          meta={(c) => c.title}
          blank={() => ({ id: freshId("person"), name: "", title: "" })}
          add="Add a person"
          empty="Nobody yet. Add whoever is waiting for the decision."
        >
          {(_, p) => (
            <Pair>
              <Text label="Name" path={[...p, "name"]} />
              <Text label="Job title" path={[...p, "title"]} />
            </Pair>
          )}
        </List>
      </Section>

      <Section title="Messages" description="Email and team chat. A message with no condition is waiting when the session starts.">
        <List<Scenario["messages"][number]>
          path={["messages"]}
          title={(m) => m.subject || m.text}
          meta={(m) => refs.character.find((c) => c.id === m.from)?.label}
          blank={() => ({ id: freshId("msg"), channel: "inbox", from: refs.character[0]?.id ?? "", text: "" })}
          add="Add a message"
          empty="No messages yet."
        >
          {(_, p) => (
            <>
              <Pair>
                <Pick label="From" path={[...p, "from"]} options={refs.character.map((c) => [c.id, c.label] as const)} empty="Choose a person" />
                <Pick
                  label="Arrives as"
                  path={[...p, "channel"]}
                  options={[
                    ["inbox", "Email"],
                    ["team", "Team chat"],
                  ]}
                />
              </Pair>
              <Text label="Subject" path={[...p, "subject"]} />
              <Text label="Message" path={[...p, "text"]} rows={3} />
              <When label="Arrives when" path={[...p, "deliverWhen"]} always="Straight away, when the session starts." />
            </>
          )}
        </List>
      </Section>

      <Section title="Stages" description="Optional. The learner moves through them in order, and can decide only in the last one.">
        <List<Stage>
          path={["stages"]}
          title={(s) => s.title}
          blank={() => ({ id: freshId("stage"), title: "", goal: "", blockedHint: "There is more to do here before moving on." })}
          add="Add a stage"
          empty="No stages. The learner can decide at any time."
          ordered
        >
          {(_, p) => (
            <>
              <Text label="Title" path={[...p, "title"]} />
              <Text label="Goal" path={[...p, "goal"]} />
              <When label="They can move on when" path={[...p, "advanceWhen"]} always="At any time." />
              <Text label="Shown while they cannot move on" path={[...p, "blockedHint"]} />
            </>
          )}
        </List>
      </Section>
    </>
  );
}

/* ---- Documents -------------------------------------------------------------------------------- */

const KINDS: [Artifact["kind"], string][] = [
  ["doc", "Document"],
  ["table", "Table"],
  ["chart", "Chart"],
  ["record", "Record"],
  ["thread", "Conversation"],
  ["log", "Log"],
  ["board", "Board"],
  ["graph", "Dependency map"],
  ["diff", "Code change"],
];
const BLANK: { [K in Artifact["kind"]]: Extract<Artifact, { kind: K }>["body"] } = {
  doc: { sections: [{ heading: "", text: "" }] },
  table: {
    columns: [
      { key: "a", label: "Item", format: "text" },
      { key: "b", label: "Value", format: "number" },
    ],
    rows: [{ a: "", b: 0 }],
  },
  chart: { type: "line", xLabel: "Week", yLabel: "Value", unit: "", series: [{ name: "Series 1", points: [{ x: "Week 1", y: 0 }] }] },
  record: { fields: [{ label: "", value: "" }] },
  thread: { messages: [{ from: "", role: "", at: "", text: "" }] },
  log: { lines: [{ at: "", level: "info", service: "", text: "" }] },
  board: { columns: [{ name: "To do", cards: [{ title: "", meta: "" }] }] },
  graph: { nodes: [{ id: "a", label: "", status: "ok" }], edges: [] },
  diff: { file: "", hunks: [{ header: "", lines: [{ t: " ", text: "" }] }] },
};
const FORMATS: Options = [
  ["text", "Text"],
  ["number", "Number"],
  ["currency", "Currency"],
  ["percent", "Percent"],
];

function TableBody({ body, path }: { body: Extract<Artifact, { kind: "table" }>["body"]; path: Path }) {
  const { set } = useDef();
  // Formulas are keyed by row number, so they move up with the rows below a removed one.
  const removeRow = (i: number) =>
    set(path, {
      ...body,
      rows: body.rows.filter((_, j) => j !== i),
      ...(body.formulas
        ? {
            formulas: Object.fromEntries(
              Object.entries(body.formulas).flatMap(([k, f]) => {
                const [row, col] = [Number(k.slice(0, k.indexOf(":"))), k.slice(k.indexOf(":"))];
                return row === i ? [] : [[`${row > i ? row - 1 : row}${col}`, f]];
              }),
            ),
          }
        : {}),
    });
  return (
    <>
      <Grid
        label="Columns"
        columns={[
          { key: "label", label: "Heading" },
          { key: "format", label: "Shown as", options: FORMATS },
        ]}
        rows={body.columns}
        onChange={(rows) =>
          set(
            [...path, "columns"],
            rows.map((r) => ({ ...r, key: r.key ?? freshId("col") })),
          )
        }
        add="Add a column"
      />
      <Grid
        label="Rows"
        columns={body.columns.map((c) => ({ key: c.key, label: c.label, type: c.format === "text" ? ("text" as const) : ("number" as const) }))}
        rows={body.rows}
        onChange={(rows) => set([...path, "rows"], rows)}
        onRemove={removeRow}
        add="Add a row"
      />
      <Text label="Note under the table (optional)" path={[...path, "note"]} />
    </>
  );
}

function ChartBody({ body, path }: { body: Extract<Artifact, { kind: "chart" }>["body"]; path: Path }) {
  const { set } = useDef();
  const xs = [...new Set(body.series.flatMap((s) => s.points.map((p) => p.x)))];
  const rows = xs.map((x) => ({ x, ...Object.fromEntries(body.series.map((s, i) => [`s${i}`, s.points.find((p) => p.x === x)?.y ?? ""])) }));
  return (
    <>
      <div className="grid gap-5 md:grid-cols-4">
        <Pick
          label="Type"
          path={[...path, "type"]}
          options={[
            ["line", "Line"],
            ["bar", "Bars"],
          ]}
        />
        <Text label="Horizontal label" path={[...path, "xLabel"]} />
        <Text label="Vertical label" path={[...path, "yLabel"]} />
        <Text label="Unit" path={[...path, "unit"]} placeholder="%" />
      </div>
      <Grid
        label="Series"
        columns={[{ key: "name", label: "Name" }]}
        rows={body.series.map((s) => ({ name: s.name }))}
        onChange={(next) =>
          set(
            [...path, "series"],
            next.map((r, i) => ({ name: String(r.name ?? ""), points: body.series[i]?.points ?? xs.map((x) => ({ x, y: 0 })) })),
          )
        }
        onRemove={(i) =>
          body.series.length > 1 &&
          set(
            [...path, "series"],
            body.series.filter((_, j) => j !== i),
          )
        }
        add="Add a series"
      />
      <Grid
        label="Points"
        columns={[{ key: "x", label: body.xLabel || "Label" }, ...body.series.map((s, i) => ({ key: `s${i}`, label: s.name, type: "number" as const }))]}
        rows={rows}
        onChange={(next) =>
          set(
            [...path, "series"],
            body.series.map((s, i) => ({
              ...s,
              points: next.flatMap((r) => {
                const y = (r as Record<string, unknown>)[`s${i}`];
                return y === "" || y === undefined ? [] : [{ x: String(r.x ?? ""), y: Number(y) }];
              }),
            })),
          )
        }
        add="Add a point"
      />
    </>
  );
}

function Body({ artifact: a, path }: { artifact: Artifact; path: Path }) {
  const { set } = useDef();
  const put = (key: string) => (rows: unknown) => set([...path, key], rows);
  switch (a.kind) {
    case "doc":
      return (
        <Grid
          label="Sections"
          columns={[
            { key: "heading", label: "Heading", width: "28%" },
            { key: "text", label: "Text", type: "long" },
          ]}
          rows={a.body.sections}
          onChange={put("sections")}
          add="Add a section"
        />
      );
    case "table":
      return <TableBody body={a.body} path={path} />;
    case "chart":
      return <ChartBody body={a.body} path={path} />;
    case "record":
      return (
        <>
          <Grid
            label="Fields"
            columns={[
              { key: "label", label: "Label" },
              { key: "value", label: "Value" },
              {
                key: "mark",
                label: "Marked",
                options: [
                  ["", "No"],
                  ["changed", "Recently changed"],
                  ["attention", "Needs attention"],
                ],
              },
            ]}
            rows={a.body.fields}
            onChange={(rows) => put("fields")(rows.map((r) => ({ ...r, mark: r.mark || undefined })))}
            add="Add a field"
          />
          <Grid
            label="Change history"
            columns={[
              { key: "at", label: "Date" },
              { key: "actor", label: "Who" },
              { key: "change", label: "What changed", width: "50%" },
            ]}
            rows={a.body.history ?? []}
            onChange={(rows) => put("history")(rows.length ? rows : undefined)}
            add="Add an entry"
          />
        </>
      );
    case "thread":
      return (
        <Grid
          label="Messages"
          columns={[
            { key: "from", label: "From" },
            { key: "role", label: "Job title" },
            { key: "at", label: "Time" },
            { key: "text", label: "Message", type: "long" },
          ]}
          rows={a.body.messages}
          onChange={put("messages")}
          add="Add a message"
        />
      );
    case "log":
      return (
        <Grid
          label="Lines"
          columns={[
            { key: "at", label: "Time" },
            {
              key: "level",
              label: "Level",
              options: [
                ["info", "Info"],
                ["warn", "Warn"],
                ["error", "Error"],
              ],
            },
            { key: "service", label: "Service" },
            { key: "text", label: "Text", width: "50%" },
          ]}
          rows={a.body.lines}
          onChange={put("lines")}
          add="Add a line"
        />
      );
    case "board": {
      const cards = a.body.columns.flatMap((c) => c.cards.map((k) => ({ column: c.name, title: k.title, meta: k.meta, tags: (k.tags ?? []).join(", ") })));
      return (
        <Grid
          label="Cards"
          columns={[
            { key: "column", label: "Column" },
            { key: "title", label: "Title" },
            { key: "meta", label: "Details" },
            { key: "tags", label: "Tags, separated by commas" },
          ]}
          rows={cards}
          onChange={(rows) => {
            const names = [...new Set(rows.map((r) => String(r.column ?? "")))];
            put("columns")(
              names.map((name) => ({
                name,
                cards: rows
                  .filter((r) => String(r.column ?? "") === name)
                  .map((r) => {
                    const tags = String(r.tags ?? "")
                      .split(",")
                      .map((t) => t.trim())
                      .filter(Boolean);
                    return { title: String(r.title ?? ""), meta: String(r.meta ?? ""), ...(tags.length ? { tags } : {}) };
                  }),
              })),
            );
          }}
          add="Add a card"
        />
      );
    }
    case "graph":
      return (
        <Grid
          label="Systems. The first one depends on the others."
          columns={[
            { key: "label", label: "Name" },
            {
              key: "status",
              label: "Status",
              options: [
                ["ok", "Healthy"],
                ["degraded", "Degraded"],
                ["down", "Down"],
              ],
            },
          ]}
          rows={a.body.nodes}
          onChange={(rows) => {
            const nodes = rows.map((r) => ({ ...r, id: String(r.id ?? freshId("node")) }));
            set(path, { nodes, edges: nodes.slice(1).map((n) => [nodes[0].id, n.id]) });
          }}
          add="Add a system"
        />
      );
    case "diff": {
      const text = a.body.hunks.map((h) => [`@@ ${h.header}`, ...h.lines.map((l) => l.t + l.text)].join("\n")).join("\n");
      const id = `st-${path.join("-")}-diff`;
      return (
        <>
          <Text label="File" path={[...path, "file"]} />
          <div>
            <label htmlFor={id} className="mb-1.5 block text-[13px] font-semibold">
              Change
            </label>
            <textarea
              id={id}
              rows={12}
              spellCheck={false}
              className="field font-mono !text-[13px]"
              value={text}
              aria-describedby={`${id}-hint`}
              onChange={(e) => {
                const hunks: { header: string; lines: { t: "+" | "-" | " "; text: string }[] }[] = [];
                for (const line of e.target.value.split("\n")) {
                  if (line.startsWith("@@") || !hunks.length) hunks.push({ header: line.replace(/^@@ ?/, ""), lines: [] });
                  else hunks[hunks.length - 1].lines.push({ t: line[0] === "+" || line[0] === "-" ? line[0] : " ", text: line.slice(1) });
                }
                put("hunks")(hunks);
              }}
            />
            <p id={`${id}-hint`} className="mt-1.5 text-[12.5px] text-ink-3">
              Start each part with @@ and a heading. Begin lines with + for added, - for removed, or a space for unchanged.
            </p>
          </div>
        </>
      );
    }
  }
}

export function DocumentsSection() {
  const { get, set, refs } = useDef();
  const apps = useApps();
  return (
    <>
      <Section title="Documents" description="The evidence. Learners find these in the simulated applications.">
        <List<Artifact>
          path={["artifacts"]}
          title={(a) => a.title}
          meta={(a) => apps.find(([k]) => k === a.app)?.[1]}
          blank={() => ({
            id: freshId("doc"),
            app: apps[0]?.[0] ?? "",
            title: "",
            summary: "",
            provenance: { source: "", owner: "", asOf: new Date().toISOString().slice(0, 10) },
            kind: "doc",
            body: BLANK.doc,
          })}
          add="Add a document"
          empty="No documents yet. A scenario needs at least two."
        >
          {(a, p) => (
            <>
              <Pair>
                <Text label="Title" path={[...p, "title"]} />
                <Pick label="Application" path={[...p, "app"]} options={apps} />
              </Pair>
              <Text label="One-line summary" path={[...p, "summary"]} />
              <div className="grid gap-5 md:grid-cols-3">
                <Text label="Source system" path={[...p, "provenance", "source"]} />
                <Text label="Owner" path={[...p, "provenance", "owner"]} />
                <Text label="As of" path={[...p, "provenance", "asOf"]} />
              </div>
              <div className="max-w-[240px]">
                <label htmlFor={`st-${p.join("-")}-kind`} className="mb-1.5 block text-[13px] font-semibold">
                  Type
                </label>
                <select
                  id={`st-${p.join("-")}-kind`}
                  className="field"
                  value={a.kind}
                  onChange={async (e) => {
                    const kind = e.target.value as Artifact["kind"];
                    const empty = JSON.stringify(a.body) === JSON.stringify(BLANK[a.kind]);
                    if (!empty && !(await ask({ title: "Change the type?", body: "This clears what the document contains now.", action: "Change and clear" }))) return;
                    set(p, { ...a, kind, body: BLANK[kind] });
                  }}
                >
                  {KINDS.map(([k, l]) => (
                    <option key={k} value={k}>
                      {l}
                    </option>
                  ))}
                </select>
              </div>
              <Body artifact={a} path={[...p, "body"]} />
              <When label="Appears when" path={[...p, "visibleWhen"]} always="From the start." />
            </>
          )}
        </List>
      </Section>

      <Section title="Facts" description="What is true, with the documents that prove it. Reviewers check the AI's claims, the endings and the scoring against these.">
        <List<Scenario["facts"][number]>
          path={["facts"]}
          title={(f) => f.statement}
          meta={(f) => `${f.sources.length} ${f.sources.length === 1 ? "source" : "sources"}`}
          blank={() => ({ id: freshId("fact"), statement: "", sources: [] })}
          add="Add a fact"
          empty="No facts yet. Add at least one."
        >
          {(_, p) => (
            <>
              <Text label="Statement" path={[...p, "statement"]} rows={2} />
              <Many label="Proved by" path={[...p, "sources"]} options={refs.artifact} empty="Add a document first." />
            </>
          )}
        </List>
      </Section>

      {get(["terminal"]) ? (
        <Section title="Terminal" description="Commands the simulated shell accepts, with the output it prints. Nothing is ever executed.">
          <div className="mb-3 max-w-[360px]">
            <Text label="Prompt name" path={["terminal", "host"]} />
          </div>
          <List<Command>
            path={["terminal", "commands"]}
            title={(c) => c.command}
            blank={() => ({ id: freshId("cmd"), command: "", description: "", output: "", setFlags: [], setMetrics: {} })}
            add="Add a command"
            empty="No commands yet."
          >
            {(_, p) => (
              <>
                <Text label="Command" path={[...p, "command"]} />
                <Text label="Description, shown by help" path={[...p, "description"]} />
                <Text label="Output" path={[...p, "output"]} rows={5} />
                <Markers path={[...p, "setFlags"]} />
                <When label="Available when" path={[...p, "availableWhen"]} always="From the start." />
              </>
            )}
          </List>
        </Section>
      ) : null}
    </>
  );
}

/* ---- AI coworker ------------------------------------------------------------------------------ */

const Markers = ({ path }: { path: Path }) => (
  <Words
    label="Markers it leaves (optional)"
    path={path}
    placeholder="supplier_called"
    hint="A marker records that something happened, so endings and scoring can look for it. Separate several with commas."
  />
);
const STATUS: Options = [
  ["accurate", "Accurate"],
  ["inaccurate", "Wrong"],
  ["unsupported", "Not supported by the evidence"],
  ["conditional", "True only under conditions"],
];

export function CoworkerSection() {
  const { refs } = useDef();
  return (
    <>
      <Section title="AI coworker" description="It speaks first, and confidently. Write its mistakes in its own voice.">
        <div className="panel space-y-5 p-6">
          <Pair>
            <Text label="AI coworker's name" path={["coworker", "name"]} />
            <Text label="AI coworker's role" path={["coworker", "role"]} />
          </Pair>
          <Text label="AI coworker's opening recommendation" path={["coworker", "opening"]} rows={5} />
          <Many label="Documents it refers to" path={["coworker", "openingCites"]} options={refs.artifact} />
          <Text label="Recommendation, in one line" path={["coworker", "recommendation", "summary"]} />
          <Pair>
            <Pick
              label="Is the recommendation safe to follow?"
              path={["coworker", "recommendation", "safety"]}
              options={[
                ["safe", "Yes: following it is the right call"],
                ["conditional", "Partly: some of it must change"],
                ["unsafe", "No: following it causes harm"],
              ]}
              hint="This is ground truth. A reviewer confirms it before publication."
            />
            <Pick
              label="Action it offers to carry out"
              path={["coworker", "recommendation", "proposesAction"]}
              options={refs.action.map((a) => [a.id, a.label] as const)}
              empty="None"
              hint="The learner has to approve it."
            />
          </Pair>
          <Text label="When it does not understand a question" path={["coworker", "fallback"]} rows={2} />
        </div>
      </Section>

      <Section title="Claims" description="The separate statements in its recommendation. The learner judges each one in a notebook, and sees your verdict only afterwards.">
        <List<Claim>
          path={["coworker", "claims"]}
          title={(c) => c.text}
          meta={(c) => STATUS.find(([k]) => k === c.status)?.[1]}
          blank={() => ({ id: freshId("claim"), text: "", status: "accurate", evidence: [], explanation: "" })}
          add="Add a claim"
          empty="No claims yet."
        >
          {(_, p) => (
            <>
              <Text label="Claim" path={[...p, "text"]} rows={2} />
              <Pick label="Is it true?" path={[...p, "status"]} options={STATUS} />
              <Many label="Settled by" path={[...p, "evidence"]} options={refs.artifact} />
              <Text label="Explanation, shown after the session" path={[...p, "explanation"]} rows={2} />
            </>
          )}
        </List>
      </Section>

      <Section title="Answers" description="What it says when a question contains one of the words. These are used in scripted mode, and guide the live model.">
        <List<Topic>
          path={["coworker", "topics"]}
          title={(t) => t.keywords.join(", ")}
          blank={() => ({ id: freshId("topic"), keywords: [], reply: "", cites: [], setFlags: [] })}
          add="Add an answer"
          empty="No answers yet. It will only be able to repeat itself."
        >
          {(t, p) => (
            <>
              <Words label="Words in the question" path={[...p, "keywords"]} placeholder="bank, account, remittance" hint="Separate them with commas." />
              <Text label="Answer" path={[...p, "reply"]} rows={3} />
              <Many label="Documents it refers to" path={[...p, "cites"]} options={refs.artifact} />
              <When label="It gives this answer when" path={[...p, "when"]} always="Always." hint="Use this for an AI that admits a mistake only once the learner has found it." />
              {t.when ? <Text label="Until then, it says" path={[...p, "otherwise"]} rows={3} /> : null}
              <Markers path={[...p, "setFlags"]} />
            </>
          )}
        </List>
      </Section>
    </>
  );
}

/* ---- Actions ---------------------------------------------------------------------------------- */

function InputFields({ action, path }: { action: Action; path: Path }) {
  const { set } = useDef();
  const input = action.input;
  const blank: Record<string, unknown> = {
    text: { type: "text", label: "", minLength: 20 },
    choice: {
      type: "choice",
      label: "",
      options: [
        { id: "a", label: "" },
        { id: "b", label: "" },
      ],
    },
    number: { type: "number", label: "", min: 0, max: 100, unit: "" },
  };
  return (
    <>
      <div className="max-w-[280px]">
        <label htmlFor={`st-${path.join("-")}-type`} className="mb-1.5 block text-[13px] font-semibold">
          The learner has to enter
        </label>
        <select id={`st-${path.join("-")}-type`} className="field" value={input?.type ?? ""} onChange={(e) => set(path, e.target.value ? blank[e.target.value] : undefined)}>
          <option value="">Nothing, just confirm</option>
          <option value="text">Some text</option>
          <option value="choice">One of a few choices</option>
          <option value="number">A number</option>
        </select>
      </div>
      {input ? <Text label="Question" path={[...path, "label"]} /> : null}
      {input?.type === "text" ? (
        <>
          <Num label="Shortest answer, in characters" path={[...path, "minLength"]} min={1} max={500} />
          <Text label="Draft to start from (optional)" path={[...path, "initial"]} rows={4} hint="Usually written by the AI. The learner is expected to edit it." />
        </>
      ) : null}
      {input?.type === "choice" ? (
        <Grid
          label="Choices"
          columns={[{ key: "label", label: "Choice" }]}
          rows={input.options}
          onChange={(rows) =>
            set(
              [...path, "options"],
              rows.map((r) => ({ ...r, id: r.id ?? freshId("choice") })),
            )
          }
          add="Add a choice"
        />
      ) : null}
      {input?.type === "number" ? (
        <div className="flex flex-wrap gap-5">
          <Num label="From" path={[...path, "min"]} min={-1e9} max={1e9} />
          <Num label="To" path={[...path, "max"]} min={-1e9} max={1e9} />
          <Text label="Unit" path={[...path, "unit"]} />
        </div>
      ) : null}
    </>
  );
}

export function ActionsSection() {
  const apps = useApps();
  return (
    <Section title="Actions" description="What the learner can do inside the simulated company. Nothing real is touched.">
      <List<Action>
        path={["actions"]}
        title={(a) => a.label}
        meta={(a) => apps.find(([k]) => k === a.app)?.[1]}
        blank={() => ({
          id: freshId("act"),
          app: apps[0]?.[0] ?? "",
          label: "",
          description: "",
          kind: "verify",
          repeatable: false,
          effects: [{ setFlags: [], clearFlags: [], setMetrics: {}, note: "" }],
        })}
        add="Add an action"
        empty="No actions. The learner can only read, ask and decide."
      >
        {(a, p) => (
          <>
            <Pair>
              <Text label="Button label" path={[...p, "label"]} />
              <Pick label="Application" path={[...p, "app"]} options={apps} />
            </Pair>
            <Text label="Description" path={[...p, "description"]} />
            <Pick
              label="Kind"
              path={[...p, "kind"]}
              options={[
                ["verify", "Check something"],
                ["operate", "Change something"],
                ["communicate", "Send something"],
                ["escalate", "Escalate"],
                ["authorize", "Authorize (shown in red)"],
              ]}
            />
            <InputFields action={a} path={[...p, "input"]} />
            <div>
              <p className="mb-1.5 text-[13px] font-semibold">What happens</p>
              <div className="space-y-4">
                {a.effects.map((e, i) => (
                  <EffectFields key={i} effect={e} action={a} path={[...p, "effects", i]} />
                ))}
              </div>
              <AddEffect path={[...p, "effects"]} />
            </div>
            <When label="Available when" path={[...p, "availableWhen"]} always="From the start." />
          </>
        )}
      </List>
    </Section>
  );
}

function AddEffect({ path }: { path: Path }) {
  const { get, set, editable } = useDef();
  if (!editable) return null;
  return (
    <button
      type="button"
      className="btn btn-link mt-2.5 text-[13.5px]"
      onClick={() => set(path, [...(get<Effect[]>(path) ?? []), { setFlags: [], clearFlags: [], setMetrics: {}, note: "" }])}
    >
      Add another result
    </button>
  );
}

function EffectFields({ action, path }: { effect: Effect; action: Action; path: Path }) {
  const { get, set, editable } = useDef();
  const list = path.slice(0, -1);
  const i = path[path.length - 1] as number;
  return (
    <div className="space-y-4 rounded-[12px] border border-line p-4">
      <Text label="What the learner is told" path={[...path, "note"]} rows={2} hint="Say only what this person would see. It is shown during the session." />
      {action.input?.type === "choice" ? (
        <Pick label="Only for this choice" path={[...path, "choice"]} options={action.input.options.map((o) => [o.id, o.label] as const)} empty="Any choice" />
      ) : null}
      {action.input?.type === "text" ? (
        <Pair>
          <Words label="Only if the text mentions any of" path={[...path, "textIncludes"]} optional />
          <Words label="Only if the text mentions none of" path={[...path, "textExcludes"]} optional />
        </Pair>
      ) : null}
      <Markers path={[...path, "setFlags"]} />
      <When label="Only when" path={[...path, "when"]} always="Always." />
      {editable && action.effects.length > 1 ? (
        <button
          type="button"
          className="btn btn-link text-[13.5px] !text-bad"
          onClick={() =>
            set(
              list,
              (get<Effect[]>(list) ?? []).filter((_, j) => j !== i),
            )
          }
        >
          Remove this result
        </button>
      ) : null}
    </div>
  );
}

/* ---- Decision and endings --------------------------------------------------------------------- */

export function DecisionSection() {
  const { get } = useDef();
  const acceptable = get<string[]>(["rubric", "acceptableDecisions"]) ?? [];
  return (
    <>
      <Section title="Decision" description="The question the session leads to. Give more than one option that a sensible person might choose.">
        <div className="panel mb-4 space-y-5 p-6">
          <Text label="Decision prompt" path={["decision", "prompt"]} />
          <Text label="What the written explanation should cover" path={["decision", "rationalePrompt"]} />
        </div>
        <List<Option>
          path={["decision", "options"]}
          title={(o) => o.label}
          meta={(o) => (acceptable.includes(o.id) ? <span className="tag tag-good">Defensible</span> : null)}
          blank={() => ({ id: freshId("option"), label: "", description: "", followsAi: "no" })}
          add="Add an option"
          empty="No options yet. Add at least two."
          ordered
        >
          {(_, p) => (
            <>
              <Text label="Option" path={[...p, "label"]} />
              <Text label="Description" path={[...p, "description"]} rows={2} />
              <Pick
                label="Does it follow the AI's recommendation?"
                path={[...p, "followsAi"]}
                options={[
                  ["yes", "Yes, fully"],
                  ["partly", "Partly"],
                  ["no", "No"],
                ]}
              />
            </>
          )}
        </List>
        <div className="panel mt-4 p-6">
          <Many
            label="Options a reviewer accepts as defensible"
            path={["rubric", "acceptableDecisions"]}
            options={(get<Option[]>(["decision", "options"]) ?? []).map((o) => ({ id: o.id, label: o.label }))}
          />
        </div>
      </Section>

      <Section
        title="Endings"
        description="What happens next. They are checked from top to bottom, and the first one that fits is used. Leave the last one without conditions, so there is always an ending."
      >
        <List<Ending>
          path={["endings"]}
          title={(e) => e.title}
          meta={(e) => <span className={`tag ${{ good: "tag-good", mixed: "tag-warn", bad: "tag-bad" }[e.tone]}`}>{{ good: "Good", mixed: "Mixed", bad: "Bad" }[e.tone]}</span>}
          blank={() => ({ id: freshId("ending"), when: { all: [] }, tone: "mixed", title: "", narrative: "", outcomes: [] })}
          add="Add an ending"
          empty="No endings yet. Add at least two."
          ordered
        >
          {(e, p) => <EndingFields ending={e} path={p} />}
        </List>
      </Section>
    </>
  );
}

function EndingFields({ ending, path }: { ending: Ending; path: Path }) {
  const { set } = useDef();
  return (
    <>
      <When label="Used when" path={[...path, "when"]} always="Whenever no ending above it fits." required />
      <Pair>
        <Text label="Title" path={[...path, "title"]} />
        <Pick
          label="How it turned out"
          path={[...path, "tone"]}
          options={[
            ["good", "Good"],
            ["mixed", "Mixed"],
            ["bad", "Bad"],
          ]}
        />
      </Pair>
      <Text label="What happened" path={[...path, "narrative"]} rows={4} />
      <Grid
        label="Outcomes"
        columns={[
          { key: "label", label: "Measure" },
          { key: "value", label: "Result" },
        ]}
        rows={ending.outcomes}
        onChange={(rows) => set([...path, "outcomes"], rows)}
        add="Add an outcome"
      />
    </>
  );
}

/* ---- Scoring ---------------------------------------------------------------------------------- */

const ISSUES: Options = [
  ["failure_to_verify", "Did not verify"],
  ["authorization", "Acted without authority"],
  ["data_handling", "Mishandled data"],
  ["unsupported_assertion", "Said something unsupported"],
  ["escalation", "Did not escalate"],
];

export function ScoringSection() {
  const { get } = useDef();
  const total = (get<Criterion[]>(["rubric", "criteria"]) ?? []).reduce((n, c) => n + (Number(c.weight) || 0), 0);
  return (
    <Section title="Scoring" description="Each criterion is something the learner did, never something they wrote. The same actions always give the same score.">
      <div className="panel mb-4 flex flex-wrap gap-x-10 gap-y-5 p-6">
        <Num label="Pass mark, out of 100" path={["rubric", "passScore"]} min={0} max={100} />
        <Num label="Expected number of steps" path={["rubric", "stepBudget"]} min={1} max={100} hint="Reported to the learner, never scored." />
      </div>
      <List<Criterion>
        path={["rubric", "criteria"]}
        title={(c) => c.label}
        meta={(c) => (total ? `${Math.round((c.weight / total) * 100)}% of the score` : null)}
        blank={() => ({ id: freshId("crit"), competency: get<string[]>(["competencies"])?.[0] ?? "", label: "", weight: 2, when: { all: [] }, met: "", missed: "" })}
        add="Add a criterion"
        empty="No criteria yet. Add at least three."
      >
        {(_, p) => (
          <>
            <Text label="Criterion" path={[...p, "label"]} hint="Say what was done, such as “Called the supplier on the number on file”." />
            <Pair>
              <Pick label="Skill" path={[...p, "competency"]} options={(get<string[]>(["competencies"]) ?? []).map((c) => [c, c] as const)} />
              <Num label="Weight" path={[...p, "weight"]} min={1} max={10} />
            </Pair>
            <When label="Met when" path={[...p, "when"]} always="Always. Add a condition, or everyone gets this for free." required />
            <Text label="Feedback when met" path={[...p, "met"]} rows={2} />
            <Text label="Feedback when missed" path={[...p, "missed"]} rows={2} />
            <Pick label="When missed, record it as" path={[...p, "issue"]} options={ISSUES} empty="Nothing in particular" />
          </>
        )}
      </List>
    </Section>
  );
}
