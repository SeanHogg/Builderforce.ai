/** Brain storage, summary transport and trace ports for the shared history compaction strategy. */
import type { CompactionHookOptions } from '@builderforce/agent-run';
import { summarizeTranscript } from '@seanhogg/builderforce-memory/working';
import { streamSummaryCompletion } from '../transcriptSummarizer';
import { recordFold } from '../runStore/runFoldMarker';
import { nowIso, pushTrace, setActivity } from '../runStore/runCells';
import { contextFoldActivity } from '../runActivity';
import type { BrainRunContext } from '../runStore/brainRunContext';
import type { ChatCompletionMessage } from '../streamChatCompletion';
import { toRunMessage } from './runMessages';

export { foldLimits } from '@builderforce/agent-run';

export function brainCompaction(run: BrainRunContext): { options: CompactionHookOptions; savedTokens(): number } {
  const { c, systemPrompt, req } = run;
  const stream = req.runId ? (options: Parameters<typeof req.stream>[0]) => req.stream({
    ...options,
    metadata: {
      ...options.metadata,
      runId: req.runId,
      guestTurnId: run.metadata.guestTurnId,
      guestTurnInput: run.metadata.guestTurnInput,
    },
  }) : req.stream;
  // A run whose exclusion is binding (a reviewer) summarizes its history on no excluded model either: the asked model is dropped and
  // the gateway is told to route around them, like every turn (`brainModelRules.ts`).
  const bound = req.excludeModelsBinding ? [...(req.excludeModels ?? [])] : [];
  // Read at SUMMARY time: `run.policy` is only readable once the agent has opened the run, and this runs while the run is being built.
  const summaryModel = (): string | undefined => { const asked = run.policy.model; return asked && bound.includes(asked) ? undefined : asked; };
  const summaryStream: typeof stream = bound.length ? (options) => stream({ ...options, excludeModels: [...bound] }) : stream;
  let saved = 0;
  return {
    savedTokens: () => saved,
    options: { history: {
      state: c, systemPrompt, signal: c.abort?.signal,
      summarize: (messages, signal) => summarizeTranscript(streamSummaryCompletion(summaryStream, summaryModel(), req.onDeviceTasks), messages, signal),
      // The state above is Brain-owned. Memory preserves its native rows and creates only plain text summary rows.
      toRunMessage: (row) => toRunMessage(row as ChatCompletionMessage),
      recordFold: (fold) => recordFold(run, fold),
      savedTokens: (tokens) => { saved = tokens; },
      activity: (step) => setActivity(c, contextFoldActivity(step, Date.now())),
      timeout: (step, waitedMs, messages) => pushTrace(c, {
        ts: nowIso(), category: 'message', label: 'context.fold_timeout', args: { step, waitedMs, messages },
        result: 'The context summary did not finish in time; this run goes on with the most recent history instead.',
      }),
      error: (step, messages, reason) => pushTrace(c, {
        ts: nowIso(), category: 'message', label: 'context.fold_error', args: { step, messages },
        result: `The context summary failed: ${reason instanceof Error ? reason.message : String(reason)}. This run goes on with the most recent history instead.`,
      }),
    } },
  };
}
