import { END, START, StateGraph } from '@langchain/langgraph';
import { draftFromTemplate, writeDraft } from './nodes/draft.js';
import { causeFromRules, investigate, useTools } from './nodes/investigate.js';
import { loadCase } from './nodes/loadCase.js';
import { saveResult } from './nodes/saveResult.js';
import { AgentState } from './state.js';

const MAX_DRAFTS = 2;

// Customers who opted out get no message, so nothing is drafted for them.
function afterFinding({ facts, useClaude, problem }) {
  if (!facts.acceptsUpdates) return 'save';
  return useClaude && !problem ? 'write_draft' : 'backup_template';
}

function afterLoading(state) {
  if (state.finding) return afterFinding(state);
  return state.useClaude ? 'investigate' : 'cause_from_rules';
}

function afterInvestigating(state) {
  if (state.finding) return afterFinding(state);
  return state.problem ? 'cause_from_rules' : 'use_tools';
}

function afterDrafting({ draft, problem, draftTries }) {
  if (draft) return 'save';
  return problem || draftTries >= MAX_DRAFTS ? 'backup_template' : 'write_draft';
}

const DECIDED = ['write_draft', 'backup_template', 'save'];

export const buildGraph = (checkpointer) =>
  new StateGraph(AgentState)
    .addNode('load_case', loadCase)
    .addNode('investigate', investigate)
    .addNode('use_tools', useTools)
    .addNode('cause_from_rules', causeFromRules)
    .addNode('write_draft', writeDraft)
    .addNode('backup_template', draftFromTemplate)
    .addNode('save', saveResult)
    .addEdge(START, 'load_case')
    .addConditionalEdges('load_case', afterLoading, ['investigate', 'cause_from_rules', ...DECIDED])
    .addConditionalEdges('investigate', afterInvestigating, ['use_tools', 'cause_from_rules', ...DECIDED])
    .addEdge('use_tools', 'investigate')
    .addConditionalEdges('cause_from_rules', afterFinding, DECIDED)
    .addConditionalEdges('write_draft', afterDrafting, DECIDED)
    .addEdge('backup_template', 'save')
    .addEdge('save', END)
    .compile({ checkpointer });
