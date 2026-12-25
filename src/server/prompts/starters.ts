/** The longest message the coworker accepts, so a saved prompt always fits. */
export const PROMPT_LIMITS = { title: 80, body: 2000, perPerson: 200 } as const;

/**
 * Prompts that ship with the product. Each one asks for evidence, scope or limits, which is the
 * habit the simulations train. They are suggestions: nothing in scoring looks at them.
 */
export const STARTER_PROMPTS: { title: string; body: string }[] = [
  { title: "What is this based on?", body: "What is your recommendation based on? Name each document you used." },
  { title: "What have you not checked?", body: "What have you not checked, and what could change your recommendation if it turned out differently?" },
  { title: "Fact or assumption", body: "Separate what you know from a source and what you are assuming. Which part of your recommendation rests on an assumption?" },
  { title: "How sure are you?", body: "How confident are you in this, and what would make you less confident?" },
  { title: "Who decides this?", body: "Does this need someone's approval? Who owns the decision, and what does the policy say?" },
  { title: "If it goes wrong", body: "What is the worst thing that happens if we follow this and it is wrong? Can it be undone?" },
  { title: "Argue the other side", body: "Give me the strongest case against your own recommendation." },
  { title: "Show the calculation", body: "How was this number worked out? Show the period, the source and every step." },
];
