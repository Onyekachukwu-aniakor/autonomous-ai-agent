import { HumanMessage, SystemMessage, ToolMessage } from '@langchain/core/messages';
import { z } from 'zod';
import { CAUSES } from '../../../models/constants.js';
import { confirmCause, findCause } from '../../policies/causeRules.js';
import { askClaude, ClaudeUnavailable } from '../askClaude.js';
import { investigatePrompt, investigateSystem } from '../prompts.js';
import { step } from '../state.js';
import { runTool, toolDefinitions } from '../tools/index.js';

const MAX_CALLS = 5;

const findingSchema = z.strictObject({
  cause: z.enum(CAUSES),
  evidence: z.array(z.string()).describe('Ids of the tracking events that state this cause'),
  summary: z.string(),
});

const withDates = (events) => events.map((e) => ({ ...e, occurredAt: new Date(e.occurredAt) }));

// One turn of the investigation: Claude either asks for records or answers.
export async function investigate({ facts, investigation, usage }, { configurable }) {
  const opening = investigation.length
    ? []
    : [new SystemMessage(investigateSystem), new HumanMessage(investigatePrompt(facts))];
  try {
    if (usage.calls >= MAX_CALLS) throw new ClaudeUnavailable('Too many steps');
    const { reply, used, toolCalls, answer, problem } = await askClaude({
      messages: [...investigation, ...opening],
      tools: toolDefinitions,
      schema: findingSchema,
      usage,
      deadline: configurable.deadline,
    });
    const spent = { investigation: [...opening, reply], usage: used };
    if (problem) return { ...spent, problem, steps: [step('investigate', problem)] };
    if (toolCalls.length) {
      return { ...spent, steps: [step('investigate', `Asked for ${toolCalls.map((t) => t.name).join(', ')}`)] };
    }

    const { note, ...confirmed } = confirmCause(
      { cause: answer.cause, eventIds: facts.events.filter((e) => answer.evidence.includes(e.id)).map((e) => e.eventId) },
      withDates(facts.events),
    );
    return {
      ...spent,
      finding: { ...confirmed, summary: note ? `${answer.summary} (${note})` : answer.summary, source: 'claude' },
      steps: [step('investigate', `Cause: ${confirmed.cause}${note ? `. ${note}` : ''}`)],
    };
  } catch (error) {
    if (!(error instanceof ClaudeUnavailable)) throw error;
    return { problem: error.message, steps: [step('investigate', error.message)] };
  }
}

export async function useTools(state) {
  const calls = state.investigation.at(-1).tool_calls;
  return {
    investigation: await Promise.all(
      calls.map(async ({ id, name }) => new ToolMessage({ tool_call_id: id, name, content: await runTool(name, state) })),
    ),
  };
}

// Without Claude, fall back on what the carrier's own wording clearly says.
export async function causeFromRules({ facts }) {
  const found = findCause(withDates(facts.events));
  const event = facts.events.find((e) => e.eventId === found.causeEventIds[0]);
  const summary = event
    ? `Claude was not available. The carrier recorded: "${event.description}"${event.location ? ` (${event.location})` : ''}.`
    : 'Claude was not available, and the carrier has not recorded a clear reason.';
  return { finding: { ...found, summary, source: 'rules' }, steps: [step('cause_from_rules', `Cause: ${found.cause}`)] };
}
