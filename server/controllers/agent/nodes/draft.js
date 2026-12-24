import { HumanMessage, SystemMessage } from '@langchain/core/messages';
import { z } from 'zod';
import { checkDraft } from '../../policies/factCheck.js';
import { askClaude, ClaudeUnavailable } from '../askClaude.js';
import { draftPrompt, draftSystem, retryPrompt } from '../prompts.js';
import { step } from '../state.js';
import { backupTemplate } from '../templates.js';

const englishSchema = z.strictObject({ message: z.string() });
const translatedSchema = z.strictObject({ message: z.string(), english: z.string() });

export async function writeDraft(state, { configurable }) {
  const { facts, finding, drafting, draftProblems, usage } = state;
  const next = drafting.length
    ? [new HumanMessage(retryPrompt(draftProblems))]
    : [new SystemMessage(draftSystem), new HumanMessage(draftPrompt({ facts, finding }))];
  const { language } = facts;
  try {
    const { reply, used, answer, problem } = await askClaude({
      messages: [...drafting, ...next],
      schema: language === 'en' ? englishSchema : translatedSchema,
      usage,
      deadline: configurable.deadline,
    });
    const spent = { drafting: [...next, reply], usage: used, draftTries: 1 };
    if (problem) return { ...spent, problem, steps: [step('draft', problem)] };

    const text = answer.message.trim();
    const english = language === 'en' ? text : answer.english.trim();
    const draftProblems = checkDraft({ text, english, language, hasNewEta: Boolean(facts.newEta), cause: finding.cause });
    return {
      ...spent,
      draftProblems,
      ...(!draftProblems.length && { draft: { text, english, language, source: 'claude' } }),
      steps: [step('draft', draftProblems.length ? `Rejected: ${draftProblems.join('; ')}` : 'Passed the fact check')],
    };
  } catch (error) {
    if (!(error instanceof ClaudeUnavailable)) throw error;
    return { problem: error.message, steps: [step('draft', error.message)] };
  }
}

export async function draftFromTemplate({ facts, draftProblems }) {
  const { language } = facts;
  const template = (inLanguage) => backupTemplate(inLanguage, Boolean(facts.newEta));
  return {
    draft: { text: template(language), english: template('en'), language, source: 'template' },
    ...(draftProblems?.length && { problem: `Draft failed the fact check: ${draftProblems.join('; ')}` }),
    steps: [step('backup_template')],
  };
}
