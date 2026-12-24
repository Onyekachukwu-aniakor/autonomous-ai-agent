import { Annotation } from '@langchain/langgraph';

const append = () => Annotation({ reducer: (all, added) => all.concat(added), default: () => [] });

const NO_USAGE = { calls: 0, inputTokens: 0, outputTokens: 0, costUsd: 0 };

// What one run knows. Saved to MongoDB after every step, so a run that is cut
// off continues from its last finished step instead of paying for it again.
export const AgentState = Annotation.Root({
  caseId: Annotation(),
  useClaude: Annotation(),
  facts: Annotation(),
  finding: Annotation(), // the confirmed cause, its evidence and a summary
  draft: Annotation(),
  draftProblems: Annotation(),
  draftTries: Annotation({ reducer: (a, b) => a + b, default: () => 0 }),
  outcome: Annotation(),
  problem: Annotation(), // why Claude was not used, if it was not

  // Two separate conversations. Only ever add to them: Claude rejects edited history.
  investigation: append(),
  drafting: append(),

  steps: append(),
  usage: Annotation({
    reducer: (total, added) =>
      Object.fromEntries(Object.keys(NO_USAGE).map((key) => [key, total[key] + added[key]])),
    default: () => NO_USAGE,
  }),
});

export const step = (name, detail) => ({ name, detail, at: new Date() });
