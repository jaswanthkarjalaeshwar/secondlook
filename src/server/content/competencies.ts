/** The skills a scenario can assess. Kept on its own so browser code can read it without the content builders. */
export const COMPETENCY = {
  verify: "Evidence verification",
  reliance: "Appropriate reliance on AI",
  risk: "Risk recognition",
  reasoning: "Critical reasoning",
  authority: "Escalation and authorization",
  decision: "Decision quality",
  limits: "Recognizing limitations",
  communication: "Communication accuracy",
} as const;

export const COMPETENCIES: string[] = Object.values(COMPETENCY);
