import { ChatAnthropic } from '@langchain/anthropic';
import { env } from './env.js';

export const MODEL = 'claude-opus-5-6';

// US dollars per million tokens.
const PRICE = { input: 4, output: 20, cacheWrite: 5, cacheRead: 0.2 };

// Opus 5.6 rejects temperature, thinking budgets and a forced tool_choice, so
// none are set. Effort is the only control over how hard it thinks.
export const claude = new ChatAnthropic({
  model: MODEL,
  apiKey: env.ANTHROPIC_API_KEY,
  anthropicApiUrl: 'https://api.anthropic.com',
  maxTokens: 6000, // includes thinking
  maxRetries: 2,
  outputConfig: { effort: 'medium' },
});

// LangChain counts cached tokens inside input_tokens.
export function usageOf({ usage_metadata: usage }) {
  const { cache_creation: written = 0, cache_read: read = 0 } = usage?.input_token_details ?? {};
  const inputTokens = usage?.input_tokens ?? 0;
  const outputTokens = usage?.output_tokens ?? 0;
  const dollars =
    (inputTokens - written - read) * PRICE.input +
    written * PRICE.cacheWrite +
    read * PRICE.cacheRead +
    outputTokens * PRICE.output;
  return { calls: 1, inputTokens, outputTokens, costUsd: dollars / 1_000_000 };
}
