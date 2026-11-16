# SecondLook: design system

Mode: **Operate** for every signed-in surface, **Persuade** for the public introduction.
Tokens live in `src/app/globals.css`; components in `src/components/ui`.

## Direction

A daylight workplace. People use this at a desk during working hours next to their real tools, so
the ground is light and cool and the type is set for long reading of documents, tables and logs.
The world lends four things and no more: type, palette, density and one signature move.
Layout, navigation and controls are the standard ones for web software.

Explicitly not: dark neon, glass panels, gradient text, glowing orbs, robot imagery, card grids as
page structure, a warm-beige "AI" ground, kickers above headings.

## Signature move: the ring

A hollow ring means *not looked at*. A filled ring means *looked at*. Two overlapping rings are the
mark. The ring appears wherever the product talks about evidence:

- next to every document in the evidence explorer,
- on each source the AI coworker cites (hollow until the learner opens it),
- along the timeline and the replay,
- in the review, beside each of the AI's claims.

It is the product's argument in one glyph: the difference between being told and checking.

## Colour (OKLCH)

| Token | Value | Use |
|---|---|---|
| `--ground` | `oklch(0.972 0.007 240)` | Page background |
| `--surface` | `oklch(0.995 0.003 240)` | Panels, documents |
| `--sunken` | `oklch(0.948 0.010 240)` | Wells, table headers, code |
| `--line` | `oklch(0.895 0.012 245)` | Hairlines |
| `--line-strong` | `oklch(0.80 0.02 250)` | Input borders |
| `--ink` | `oklch(0.24 0.035 258)` | Body text |
| `--ink-2` | `oklch(0.42 0.03 255)` | Secondary text (7.4:1 on ground) |
| `--ink-3` | `oklch(0.52 0.025 252)` | Meta text (4.9:1 on ground) |
| `--rail` | `oklch(0.255 0.05 262)` | Navigation rail |
| `--primary` | `oklch(0.47 0.17 262)` | Primary action, focus, selection |
| `--good` / `--warn` / `--bad` | `oklch(0.50 0.12 155)` / `oklch(0.52 0.12 70)` / `oklch(0.52 0.19 27)` | Outcome and state only |

Each department has one hue, used for its workspace header rule, its ring fill and its chart
series, never for body text:

| Department | Token | Value |
|---|---|---|
| Product | `--v-product` | `oklch(0.50 0.17 292)` |
| Customer | `--v-customer` | `oklch(0.52 0.10 200)` |
| Finance | `--v-finance` | `oklch(0.50 0.11 150)` |
| Engineering | `--v-engineering` | `oklch(0.56 0.15 48)` |

Colour never carries state alone: every status has a word and, where useful, an icon.

## Type

| Role | Face | Notes |
|---|---|---|
| Interface and body | Schibsted Grotesk | 14px base in the app, 16px in reading views |
| Display | Newsreader (roman only) | Public page, consequence and review headings |
| Data, code, logs, provenance | JetBrains Mono | Tabular numerals; used for measurement, never as costume |

Scale (px): 12, 13, 14, 16, 20, 26, 34, 48. Headings carry weight 600; no eyebrow labels.
Body measure in reading views is capped at 68ch.

## Shape, depth, motion

- Radius: 6px controls, 10px panels, full for rings and pills.
- Depth: hairlines first. One shadow, `0 1px 2px` + `0 8px 24px -12px`, for floating layers only.
- Motion: 160ms ease-out for state changes; one authored moment (a ring filling when a document is
  first opened). All motion is removed under `prefers-reduced-motion`.

## Spacing

A 4px base. Use the Tailwind steps that map to 4, 8, 12, 16, 20, 24, 36 and 48px. Tight inside a
group (4 to 8), 12 to 16 between related controls, 36 between page sections, and more space above
a heading than below it. Page gutters are 24px, 32px from the `lg` breakpoint, 16px on phones.

## Layout

### Application shell

- A 232px navigation rail in `--rail` from `lg` up; below that it becomes a drawer opened from
  the top bar. Items come from the server according to the person's permissions, grouped as Work,
  Manage, Operate and Company.
- A 56px top bar on every signed-in page. Left to right: department and role, search
  (`Ctrl/Cmd+K`), the open session if there is one, assigned-work progress, help, notifications,
  and the account menu. Each of these reads persisted data; none is decorative.
- Notifications list what is actually waiting: open sessions, assigned simulations, review
  requests, and the latest result. Which ones a browser has already shown is remembered locally.

### Simulation workbench

The workbench replaces the shell so the simulated company fills the screen.

| Region | Holds | Notes |
|---|---|---|
| Header | Scenario, role, mode, live metrics, pause, restart | Metrics update as the world changes |
| Left | The department's applications and their documents, search across all documents | A ring beside each document |
| Centre | The desk (assignment, who is waiting, where evidence lives), then documents, messages, terminal | Compare puts two documents side by side |
| Centre, bottom | What you can do in this application | An action opens in place above this bar, never in a modal |
| Right | AI coworker, claims notebook, decision | The coworker stays mounted while other tabs are open |
| Bottom drawer | Activity log and session status | Collapsed to one line by default |

Side panels are resizable. Below `lg` the workbench shows one surface at a time with a four-tab
bar (Sources, Work, the coworker, Activity); every surface stays mounted, so switching loses
nothing.

Modal dialogs are used only for submitting the final decision, the command palette and help.

### Dashboards

A filter bar that states scope and time range, then sections with a plain heading, a chart and
its data table. Numbers are shown as `n of d (pct)`.

## Component conventions

- Component classes (`.btn`, `.field`, `.panel`, `.tag`, `.table-base`, `.ring-mark`, `.num`) live
  in the `components` cascade layer so utilities such as `hidden` and `lg:flex` override them.
- Buttons: `primary` (one per view), `secondary`, `quiet`, `danger`. Labels are verbs.
- Tables: sortable headers are buttons; numerals are tabular and right-aligned.
- Empty states say what will appear and what action produces it.
- Loading: a short status line in place ("Opening the document"), never a full-page spinner.
  Buttons that started a request are disabled until it returns.
- Errors: the message says what failed and what to do, in an alert region near the control.
- Focus: 2px `--primary` ring with 2px offset on every interactive element, including visually
  hidden radios, which show the ring on their label.
- Selection, caret and scrollbars are themed from the palette.

## Data visualisation

- SVG, drawn by `components/ui/charts.tsx`. One series takes the department hue; a second takes
  `--ink-3`. No more than four series.
- Direct labels on lines; no separate legend. A dashed marker with a label for the moment
  something changed.
- Every chart has a caption stating measure, unit and dimension, and a "Show data" table. A chart
  is never the only way to read the numbers.
- Proportions are meters with the count written out: `9 of 50 unsafe recommendations`.
- State colours (`--good`, `--warn`, `--bad`) appear only where the value has a good or bad
  direction, and always with a word.

## Motion

- 160ms ease-out for hover, press and selection.
- 220ms `rise-in` (4px, exponential ease-out) for things that arrive: an action panel, a toast, a
  new chat message.
- The one authored moment: a ring fills, with a brief halo, the first time a document is opened.
- Consequences are stated in words in the toast and the activity log. Nothing shakes, flashes or
  celebrates.
- All of it is removed under `prefers-reduced-motion`.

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