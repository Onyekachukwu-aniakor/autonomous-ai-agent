import { describe, expect, it } from 'vitest';
import { draftPrompt } from '../controllers/agent/prompts.js';

const ask = (language) =>
  draftPrompt({ facts: { language, delayReason: 'late_eta', newEta: '2027-01-14' }, finding: { cause: 'unknown', summary: '' } });

describe('wording chosen by fluent speakers', () => {
  it('asks for "ngwaahịa" in Igbo only', () => {
    expect(ask('ig')).toContain('write "ngwaahịa", not "ngwongwo"');
    for (const language of ['en', 'fr', 'ha', 'yo']) {
      expect(ask(language)).not.toContain('ngwaahịa');
      expect(ask(language)).not.toContain('undefined');
    }
  });
});
