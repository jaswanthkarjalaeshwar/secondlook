# SecondLook: design system

Mode: **Operate** for every signed-in surface, **Persuade** for the public introduction.
Tokens live in `src/app/globals.css`; components in `src/components/ui`.

## Direction

Calm, bright and exact, in the manner of a well made desktop application. People use this at a
desk during working hours, next to their real tools, and read documents, tables and logs in it for
a long time. So the page is neutral, the type is the system's own, and one blue does the work of
showing what can be pressed. Everything else is content.

- **Content first.** Structure comes from space, type size and one rounded group per subject, not
  from boxes inside boxes.
- **One accent.** Blue means "you can press this" or "this is selected". Nothing decorative is blue
  except the orb, which has a meaning (below).
- **Familiar parts.** Grouped lists, segmented controls, sheets and pill buttons behave the way
  people know them. Layout and navigation are the standard ones for web software.
- **Light, dark or automatic.** Every page is designed in both. A person chooses in Settings or
  the account menu; the default follows their system.

Explicitly not: neon, gradient text, robot imagery, card grids as page structure, kickers above
headings, decoration without a meaning, celebration effects.

## The idea: a ring, and what is behind it

A hollow ring means *not looked at*. A filled ring means *looked at*. Two overlapping rings are the
mark. The ring appears wherever the product talks about evidence:

- next to every document in the evidence explorer,
- on each source the AI coworker cites (hollow until the learner opens it),
- along the timeline and the replay,
- in the review, beside each of the AI's claims.

It is the product's argument in one glyph: the difference between being told and checking.

### The orb on the landing page

The hero is the same argument made solid (`src/components/hero-orb.tsx`).

| Part | Stands for |
|---|---|
| The blue sphere | The AI's answer: smooth, complete and convincing from the outside |
| The lens | The second look. Where it rests, the surface gives way to the records underneath |
| The highlighted line | The bank account that changed three days ago, from the finance flagship |
| The card "The AI says" | What you are told: everything agrees, approve the payment |
| The card "You decide" | What you do about it: hold it, call the supplier first |

The lens follows the pointer. Left alone, it finds the flaw by itself. The orb also marks the AI
coworker inside a session, so the thing on the landing page is the thing the learner meets.
It is one WebGL pass. Without WebGL a still gradient sphere takes its place; with reduced motion
one frame is drawn and nothing moves. Do not use the orb for anything other than the AI.

## Color

Every color is a `light-dark()` pair in `globals.css`, so an appearance is a change of
`color-scheme` and nothing else. Contrast is measured against the page background.

| Token | Light | Dark | Use | Contrast (light, dark) |
|---|---|---|---|---|
| `--ground` | `#f5f5f7` | `#0e0e10` | Page background | |
| `--surface` | `#ffffff` | `#1c1c1e` | Panels, documents | |
| `--sunken` | `#eeeef1` | `#2a2a2d` | Wells, table headers, code | |
| `--line`, `--line-strong` | `#e2e2e7`, `#c9c9cf` | `#38383b`, `#56565b` | Hairlines, input borders | |
| `--ink` | `#1d1d1f` | `#f5f5f7` | Body text | 15.5, 17.7 |
| `--ink-2` | `#48484c` | `#c9c9ce` | Secondary text | 8.4, 11.7 |
| `--ink-3` | `#65656b` | `#a1a1a7` | Meta text | 5.3, 7.5 |
| `--primary` | `#0066cc` | `#4ba3ff` | Blue text, icons, borders, focus | 5.1, 7.3 |
| `--fill` | `#0071e3` | `#0071e3` | Blue behind white text | white on it: 4.7 |
| `--good` | `#1b7a34` | `#3fd463` | Outcome and state only | 5.0, 9.9 |
| `--warn` | `#a14a00` | `#ffb340` | Outcome and state only | 5.5, 10.8 |
| `--bad` | `#c8102e` | `#ff6961` | Outcome and state only | 5.4, 6.8 |

Use `--primary` for things that are blue and `--fill` for things that are blue underneath white
text. The two are different in dark mode for contrast.

Each department has one hue, used for its icon, its rings and its chart series, never for body
text:

| Department | Token | Light | Dark |
|---|---|---|---|
| Product | `--v-product` | `#7d3cab` | `#c98af5` |
| Customer | `--v-customer` | `#0a7285` | `#4fcbe0` |
| Finance | `--v-finance` | `#1b7a34` | `#3fd463` |
| Engineering | `--v-engineering` | `#b04a00` | `#ff9f43` |

Color never carries state alone: every status has a word and, where useful, an icon.

## Type

| Role | Face | Notes |
|---|---|---|
| Interface, headings and body | The system face (San Francisco on Apple devices), otherwise Inter | 15px base; body measure in reading views is capped at 68ch |
| Code, logs, file names | The system monospace, otherwise JetBrains Mono | Never as decoration |

Heading classes: `.title-hero` (landing only), `.title-band`, `.title-1` (one per page),
`.title-2` (sections), `.title-3` (groups). Large type is set tight; small type is not. Figures use
`.num`, which turns on tabular numerals. No eyebrow labels.

## Shape, depth, motion

- Radius: 10px for controls, 18px for panels, full for buttons, rings and pills.
- Depth: `--shadow-card` for groups on the page, `--shadow-float` for menus and sheets. No others.
- Bars are translucent material (`.material`). With "reduce transparency" they become solid.
- Motion uses one curve, `--ease`. See "Motion" below.

## Spacing

A 4px base. Use the Tailwind steps that map to 4, 8, 12, 16, 20, 24, 36 and 48px. Tight inside a
group (4 to 8), 12 to 16 between related controls, 36 between page sections, and more space above
a heading than below it.

## Layout

### Application shell

- A 256px sidebar from `lg` up; below that it becomes a drawer opened from the top bar. Items come
  from the server according to the person's permissions, grouped as Work, Manage, Operate and
  Company.
- A 60px top bar on every signed-in page: search (`Ctrl/Cmd+K`), the open session if there is one,
  help, notifications and the account menu. Each of these reads persisted data; none is decorative.
- Notifications list what is actually waiting: open sessions, assigned simulations, review
  requests, and the latest result. Which ones a browser has already shown is remembered locally.

### Saved prompts

A person's own questions for the AI coworker, kept under Saved prompts in the sidebar. The bookmark
in the chat box puts one into the message; "Save prompt" under a sent message keeps a good one. The
text always lands in the box first, so it can be edited before it is sent. Using a saved prompt has
no effect on scoring.

### Simulation workbench

The workbench replaces the shell so the simulated company fills the screen.

| Region | Holds | Notes |
|---|---|---|
| Header | Scenario, role, mode, live metrics, pause, restart | Metrics update as the world changes |
| Left | The department's applications and their documents, search across all documents | A ring beside each document |
| Center | The desk (assignment, who is waiting, where evidence lives), then documents, messages, terminal | Compare puts two documents side by side |
| Center, bottom | What you can do in this application | An action opens in place above this bar, never in a modal |
| Right | AI coworker, claims notebook, decision | The coworker stays mounted while other tabs are open |
| Bottom drawer | Activity log and session status | Collapsed to one line by default |

Side panels are resizable. Below `lg` the workbench shows one surface at a time with a four-tab
bar (Sources, Work, the coworker, Activity); every surface stays mounted, so switching loses
nothing.

Inside a session, modal dialogs are used only for submitting the final decision, starting over, the
command palette and help.

### Dashboards

A filter bar that states scope and time range, then sections with a plain heading, a chart and
its data table. Numbers are shown as `n of d (pct)`.

## Component conventions

- Component classes live in the `components` cascade layer of `globals.css`, so utilities such as
  `hidden` and `lg:flex` override them. Reuse these before writing a new one: `.btn` (with
  `-primary`, `-secondary`, `-quiet`, `-danger`, `-link`, `-sm`, `-lg`, `-icon`), `.field`, `.check`,
  `.segmented` and `.segment`, `.chip`, `.option`, `.tag`, `.panel` and `.well` with `.rows` for
  grouped lists, `.table-base`, `.menu-panel`, `.sheet`, `.ring-mark`, `.orb`, `.num`, `.kbd`.
- Buttons are pills. One `primary` per view. Labels are verbs.
- Tables: sortable headers are buttons; numerals are tabular and right-aligned.
- Empty states say what will appear and what action produces it.
- Loading: a short status line in place ("Opening the document"), never a full-page spinner.
  Buttons that started a request are disabled until it returns.
- Errors: the message says what failed and what to do, in an alert region near the control.
- Focus: a 3px `--primary` ring with 2px offset on every interactive element, including visually
  hidden radios, which show the ring on their label. The chat box draws its ring around the whole
  field.
- Dialogs use `Sheet` (`components/ui/sheet.tsx`), which returns the keyboard focus to the control
  the person came from. Before something that cannot be taken back, use `ask()` from
  `components/ui/confirm.tsx` and never the browser's own `confirm`. The title is the question, the
  text says what is lost and what is kept, and the button names the action.
- Selection, caret and scrollbars are themed from the palette.

## Data visualization

- SVG, drawn by `components/ui/charts.tsx`. One series takes the department hue; a second takes
  `--ink-3`. No more than four series.
- A legend only from two series up; with one, the caption says what is plotted. Pointing at the
  plot reads out the values. A dashed marker with a label for the moment something changed.
- Every chart has a caption stating measure, unit and dimension, and a "Show data" table. A chart
  is never the only way to read the numbers.
- Proportions are meters with the count written out: `9 of 50 unsafe recommendations`.
- State colors (`--good`, `--warn`, `--bad`) appear only where the value has a good or bad
  direction, and always with a word.

## Motion

- 180 to 280ms on `--ease` for hover, press and selection.
- 320ms `rise-in` (6px) for things that arrive: an action panel, a toast, a new chat message.
- The one authored moment: a ring fills, with a brief halo, the first time a document is opened.
- Consequences are stated in words in the toast and the activity log. Nothing shakes, flashes or
  celebrates.
- All of it is removed under `prefers-reduced-motion`. `prefers-contrast: more` strengthens
  hairlines and meta text.

## Responsive strategy

| Width | Shell | Workbench |
|---|---|---|
| `lg` and up (1024px) | Rail plus top bar | Three panels and the bottom drawer |
| `sm` to `lg` | Top bar, rail as a drawer | One surface at a time, tab bar at the bottom |
| Below `sm` | Top bar reduced to search, help, notifications, account | Same, with a two-row header |

Tables scroll inside their own container. Nothing scrolls the page sideways; an end-to-end test
checks this at 390px.

## Interaction principles

1. Opening a document is an act: it is recorded, and the ring fills.
2. Actions change the simulated world and say what happened, in the toast and the activity log.
3. A draft from the AI is a starting point. The editor says whether it has been changed, and the
   world reacts to what was actually sent.
4. The AI coworker can offer to act; only the learner can approve.
5. The claims notebook is the learner's own. It is never scored; the results page shows how it
   compared.
6. Nothing about scoring is visible until the session is complete.
7. Keyboard: `Ctrl/Cmd+K` search, `[` and `]` to move between documents, `g` then a letter for
   navigation, `?` for help, `Esc` to close an action panel.
