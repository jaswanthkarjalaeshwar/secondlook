/**
 * Organizational knowledge: time-aware facts about the fictional company (policies that change,
 * incidents, relationships between teams, products and accounts).
 *
 * Today this knowledge lives inside scenario definitions and `content/atlas.ts`, which is enough
 * for twelve self-contained scenarios. This interface is the seam for a temporal graph store such
 * as Graphiti once cross-scenario continuity needs queries like "what was the refund policy on
 * the date of this incident". See docs/adr/0004 for when that becomes worth a graph database.
 *
 * Invariant for any implementation: a knowledge store may help an author find and draft content.
 * It never overrides the facts in a published scenario version, and the simulation engine and
 * the assessment engine never read from it.
 */
export type KnowledgeFact = {
  subject: string;
  predicate: string;
  object: string;
  validFrom: string;
  validTo: string | null;
  source: string;
};

export interface KnowledgeGraph {
  /** Facts about `subject` that were true at `at` (ISO date), within one organization. */
  factsAt(orgId: string, subject: string, at: string): Promise<KnowledgeFact[]>;
  record(orgId: string, fact: KnowledgeFact): Promise<void>;
}

/** No store is configured. Authors work from scenario definitions directly. */
export const noKnowledgeGraph: KnowledgeGraph = {
  async factsAt() {
    return [];
  },
  async record() {
    throw new Error("No organizational knowledge store is configured. See docs/adr/0004-memory-scoping.md.");
  },
};
