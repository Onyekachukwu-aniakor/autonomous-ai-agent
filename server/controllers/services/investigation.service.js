import { MongoDBSaver } from '@langchain/langgraph-checkpoint-mongodb';
import mongoose from 'mongoose';
import { MODEL } from '../../config/claude.js';
import AgentRun from '../../models/AgentRun.js';
import DelayCase from '../../models/DelayCase.js';
import { buildGraph } from '../agent/graph.js';
import { publishJob } from '../integrations/qstash/index.js';
import { clearAlert, raiseAlert } from './alert.service.js';

// Vercel stops a function after 300 seconds. Claude's share ends well before.
const CLAUDE_TIME_MS = 200_000;
const LEASE_MS = 330_000;
const MAX_CLAUDE_ATTEMPTS = 3;
const SAVED_PROGRESS_SECONDS = 30 * 24 * 60 * 60;

// "investigating" is included so that a run cut off halfway is picked up again.
const WAITING = { status: 'open', stage: { $in: ['detected', 'investigating'] } };

let agent = null;
async function getAgent() {
  agent ??= (async () => {
    const checkpointer = new MongoDBSaver({
      client: mongoose.connection.getClient(),
      dbName: mongoose.connection.name,
      checkpointCollectionName: 'agent_checkpoints',
      checkpointWritesCollectionName: 'agent_checkpoint_writes',
      ttl: SAVED_PROGRESS_SECONDS,
    });
    await checkpointer.setup();
    return { graph: buildGraph(checkpointer), checkpointer };
  })().catch((error) => {
    agent = null; // try again on the next call
    throw error;
  });
  return agent;
}

// Sends each waiting case to the agent. For a shared incident nobody has
// explained yet, only the oldest case goes; the others follow when it finishes.
// Never throws: the 30-minute check queues anything that was missed.
export async function queueInvestigations(filter) {
  try {
    const cases = await DelayCase.find({ ...filter, ...WAITING }).select('factsKey incident').populate('incident', 'summary').lean();
    const ready = new Map();
    const unexplained = new Set();
    for (const delayCase of cases) {
      if (delayCase.incident && !delayCase.incident.summary) unexplained.add(delayCase.incident._id.toString());
      else ready.set(delayCase._id.toString(), delayCase);
    }
    for (const incident of unexplained) {
      const oldest = await DelayCase.findOne({ incident, ...WAITING }).sort({ createdAt: 1, _id: 1 }).select('factsKey').lean();
      if (oldest) ready.set(oldest._id.toString(), oldest);
    }
    await Promise.all(
      [...ready].map(([caseId, { factsKey }]) =>
        publishJob('investigate-case', { caseId }, {
          deduplicationId: `investigate-${caseId}-${factsKey}`,
          flowControl: { key: 'agent', parallelism: 3 }, // stays inside Claude's rate limits
        }),
      ),
    );
  } catch (error) {
    console.error('Queueing investigations failed:', error);
  }
}

// One run at a time per version of the facts. Returns null if one is under way.
async function claimRun(delayCase, threadId) {
  const now = new Date();
  try {
    return await AgentRun.findOneAndUpdate(
      { threadId, $or: [{ status: { $ne: 'running' } }, { leaseUntil: { $lt: now } }] },
      {
        $set: { status: 'running', leaseUntil: new Date(now.getTime() + LEASE_MS) },
        $setOnInsert: { delayCase: delayCase._id, startedAt: now, model: MODEL },
        $inc: { attempts: 1 },
      },
      { upsert: true, returnDocument: 'after' },
    );
  } catch (error) {
    if (error.code !== 11000) throw error;
    return null;
  }
}

const finishRun = (run, values) =>
  AgentRun.updateOne({ _id: run._id }, { $set: { ...values, finishedAt: new Date() }, $unset: { leaseUntil: 1 } });

async function runAgent(caseId, { threadId, attempts }) {
  const { graph, checkpointer } = await getAgent();
  // A case that keeps failing stops costing money and gets the backup message.
  const useClaude = attempts <= MAX_CLAUDE_ATTEMPTS;
  const config = { configurable: { thread_id: threadId, deadline: Date.now() + CLAUDE_TIME_MS } };

  const unfinished = (await graph.getState(config)).next.length > 0;
  const resume = unfinished && useClaude;
  if (!resume) await checkpointer.deleteThread(threadId);
  const state = await graph.invoke(resume ? null : { caseId, useClaude }, config);
  await checkpointer.deleteThread(threadId); // finished, so the working notes can go
  return useClaude ? state : { ...state, problem: `Failed ${attempts - 1} times, so Claude was skipped` };
}

// Safe to call repeatedly or at once: only a waiting case is investigated.
export async function investigateCase(caseId) {
  const delayCase = await DelayCase.findOne({ _id: caseId, ...WAITING }).select('factsKey incident').lean();
  if (!delayCase?.factsKey) return 'not_needed';

  const run = await claimRun(delayCase, `${caseId}:${delayCase.factsKey}`);
  if (!run) return 'already_running';

  const started = await DelayCase.updateOne({ _id: caseId, factsKey: delayCase.factsKey, ...WAITING }, { stage: 'investigating' });
  if (!started.matchedCount) {
    await finishRun(run, { status: 'completed' });
    return 'not_needed';
  }

  let state;
  try {
    state = await runAgent(caseId, run);
  } catch (error) {
    await finishRun(run, { status: 'failed', error: error.message });
    throw error; // QStash tries again, continuing from the last finished step
  }

  const { inputTokens, outputTokens, costUsd } = state.usage;
  await finishRun(run, {
    status: 'completed',
    inputTokens,
    outputTokens,
    costUsd,
    steps: state.steps,
    error: state.problem ?? null,
  });
  if (state.problem) console.error(`Case ${caseId} did not fully use Claude: ${state.problem}`);
  // No answer at all points to an outage, a bad key or no credit left.
  if (inputTokens > 0) await clearAlert('claude_unavailable');
  else if (state.problem) await raiseAlert('claude_unavailable', `Backup messages are being used: ${state.problem}`);

  if (state.outcome === 'out_of_date') await queueInvestigations({ _id: caseId });
  if (delayCase.incident) await queueInvestigations({ incident: delayCase.incident });
  return state.outcome;
}
