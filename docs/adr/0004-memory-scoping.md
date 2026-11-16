# ADR 0004: Three kinds of memory, with the smallest useful implementation of each

Status: accepted

## Context

The brief distinguishes authoritative application state, conversational and learning context
(evaluate mem0), and organizational knowledge memory (evaluate Graphiti), and says to use
long-term memory only where it adds real value and not to add a graph database unless the feature
needs temporal graph operations.

## Decision

| Kind | Implementation today | Seam for later |
|---|---|---|
| Authoritative state | PostgreSQL tables | none needed |
| Learner coaching memory | `learner_memory` table behind `LearnerMemoryStore` | mem0 adapter |
| Organizational knowledge | Scenario definitions and `content/atlas.ts` | `KnowledgeGraph` interface, Graphiti adapter |

### Learner memory

What is stored: the names of competencies a learner missed, one short row each, with an expiry
from the organization's retention setting. Nothing else.

Rules, each covered by a test in `tests/integration/platform.test.ts`:

- Written only after a run completes. Read only on the learner's own home and progress pages and
  when wording post-run coaching.
- Never read while a run is active and never passed to the AI coworker, so earlier sessions
  cannot leak an answer into a later assessment.
- Holds no scenario content and no free text written by the learner.
- Scoped by organization and user. The learner can export everything and clear the notes.

### Why not mem0 now

mem0 extracts and retrieves facts from conversation with a model and a vector store. What this
product needs to remember today is a set of a dozen fixed competency names per learner; a table
does that exactly, cheaply, and in a way a privacy reviewer can read in one query. Adopt mem0
behind `LearnerMemoryStore` when coaching needs memory that cannot be enumerated in advance, such
as how a particular learner prefers feedback to be framed. The isolation rules above then become
requirements on the adapter.

### Why not Graphiti now

Graphiti maintains a temporal knowledge graph. The twelve launch scenarios are self-contained:
each carries its own dated documents, and consistency across departments comes from a shared
constants file. No feature yet asks a question that needs temporal graph traversal. Adopt it
behind `KnowledgeGraph` when cross-functional scenarios need answers such as "which policy applied
when this incident happened" across many authored documents.

Invariant for any future store: it helps authors find and draft. Published scenario versions stay
the only source of truth for the engine and for scoring.
