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

## Layout

- **Shell:** a 232px navigation rail in `--rail`, content on `--ground`. Navigation items come
  from the server according to the user's permissions.
- **Workbench:** three resizable panels. Left: the department's applications and their documents.
  Centre: the open document or application. Right: the AI coworker, the decision and the
  timeline. A header carries the scenario, live metrics and session controls.
- **Dashboards:** a filter bar that states scope and time range, then sections with a plain
  heading, a chart and its data table. Numbers are shown as `n of d (pct)`.

## Component conventions

- Buttons: `primary` (one per view), `secondary`, `quiet`, `danger`. Labels are verbs.
- Tables: sortable headers are buttons; numerals are tabular and right-aligned.
- Charts: SVG, department hue for series, direct labels over legends, always with a
  "Show data" table.
- Empty states say what will appear and what action produces it.
- Dialogs only for decisions that need protected focus (submitting a decision, publishing).
- Focus: 2px `--primary` ring with 2px offset on every interactive element.
- Selection, caret and scrollbars are themed from the palette.

## Interaction principles

1. Opening a document is an act: it is recorded, and the ring fills.
2. Actions change the simulated world and say what happened in the timeline.
3. The AI coworker can offer to act; only the learner can approve.
4. Nothing about scoring is visible until the session is complete.
5. Keyboard: `Ctrl/Cmd+K` command palette, `[` and `]` to move between documents, `g` then a
   letter for navigation, `?` for the shortcut list.
