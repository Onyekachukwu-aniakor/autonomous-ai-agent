import { claude, usageOf } from '../../config/claude.js';

const CALL_LIMIT_MS = 90_000;
const MAX_RUN_COST_USD = 0.5;

// Every reason to stop relying on Claude for this case: an outage, a refusal, a
// cut-off answer or a limit reached. The run then carries on without it.
export class ClaudeUnavailable extends Error {}

// Sends one request. Returns either tool calls or an answer matching the schema.
export async function askClaude({ messages, tools, schema, usage, deadline }) {
  if (usage.costUsd >= MAX_RUN_COST_USD) throw new ClaudeUnavailable('Spend limit for one run reached');
  const timeLeft = Math.min(CALL_LIMIT_MS, deadline - Date.now());
  if (timeLeft <= 0) throw new ClaudeUnavailable('Time limit for one run reached');

  let reply;
  try {
    reply = await claude.invoke(messages, {
      ...(tools && { tools }),
      outputConfig: { format: { type: 'json_schema', schema: schema.toJSONSchema() } },
      signal: AbortSignal.timeout(timeLeft),
    });
  } catch (error) {
    throw new ClaudeUnavailable(`Request failed: ${error.message}`, { cause: error });
  }

  const result = { reply, used: usageOf(reply), toolCalls: [], answer: null, problem: null };
  const reason = reply.response_metadata.stop_reason;

  if (reason === 'tool_use') {
    result.toolCalls = reply.tool_calls;
  } else if (reason !== 'end_turn') {
    result.problem = `Claude stopped early: ${reason}`;
  } else {
    try {
      result.answer = schema.parse(JSON.parse(reply.text));
    } catch {
      result.problem = 'The answer did not match the expected format';
    }
  }
  return result;
}
