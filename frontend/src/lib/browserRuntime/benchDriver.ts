/**
 * The browser agent worker's pipeline-bench driver: one bench prompt through the worker's CURRENT entry, `runOnce` — its own
 * claim, its own prompt (`buildPrompt`) and its own tool loop (`toolLoop.ts`) — so divergence D1 has a measured before-baseline
 * (docs/specs/pipeline-bench.md §6.1). The tool host is the worker's PRODUCTION one (`createRuntimeToolHost`, the `runtime.*`
 * tools `AgentWorker.tsx` binds); only the model is the bench's (`BenchModel.decorateTransport`, spoken through the worker's
 * transport seam). The worker's spans (claim `start`, each `kernel`·`model_request` turn, each `dispatch`, the report
 * `settle`·`host_settle`) go to the ONE reader (D6) through the runner's `workflow` port. Measurement only.
 *
 * Still the bench's, and why: the dispatch queue (the claim hands back the prompt as one dispatch with no repository, and the
 * report is kept here: the queue is the API's), and the code handler (`defaultCodeHandler` clones a GitHub repository, which a
 * bench dispatch never names). The worker has no file tools, so the suite's file prompts do not run here (`surfaces`).
 */

import { toRunRow, type ModelRequest, type ModelTransport } from '@builderforce/agent-run';
import type { BenchDriver } from '@builderforce/pipeline-bench/contract';
import { nextBenchKey, runBenchDriver } from '@builderforce/pipeline-bench/driver-kit';
import { createRuntimeToolHost } from '@/lib/runTarget/runtimeTools/runtimeToolHost';
import { runOnce, type BrowserRuntimeTransport } from './runner';
import type { BrowserToolHost, ModelTurn } from './toolLoop';

export const browserWorkerBenchDriver: BenchDriver = {
  surface: 'browser-worker',
  start: (prompt, model, signal) => runBenchDriver('browser-worker', prompt, signal, ({ recorder }) => {
    const bench: ModelTransport = recorder.transport(model.decorateTransport());
    const real = createRuntimeToolHost();
    // The production host. The worker's own loop emits no run events (it is not on openRun until D1), so each call is recorded
    // through the kit's dispatcher fallback, in the order the loop makes it and blocked from its own result.
    const tools: BrowserToolHost = {
      schemas: () => real.schemas(),
      execute: (name, args) => recorder.wrapTool(name, () => real.execute(name, args)),
    };
    let claimed = false;
    let reported: { status: 'completed' | 'failed'; output?: string; error?: string } | undefined;
    const transport: BrowserRuntimeTransport = {
      claim: async () => {
        if (claimed) return null;
        claimed = true;
        return { dispatchId: `bench${nextBenchKey()}`, model: null, role: 'developer', input: prompt.prompt, taskId: null };
      },
      callModel: async ({ model: id, prompt: text }) => (await bench.complete({ model: id, messages: [{ role: 'user', content: text }] }, signal)).content,
      callModelTurn: async ({ model: id, messages, tools: schemas }): Promise<ModelTurn> => {
        const completion = await bench.complete({ model: id, messages: messages.map((message) => toRunRow(message as unknown as Record<string, unknown>)), ...(schemas ? { tools: schemas as unknown as NonNullable<ModelRequest['tools']> } : {}) }, signal);
        return { content: completion.content, ...(completion.toolCalls?.length ? { toolCalls: completion.toolCalls.map((c) => ({ id: c.id, name: c.name, arguments: c.arguments })) } : {}) };
      },
      report: async (_id, result) => { reported = result; },
      openPullRequest: async () => null,
    };
    return {
      // The worker has no Stop of its own: the bench's signal aborts the model call in flight (`bench.complete(…, signal)`).
      stop: () => undefined,
      async run() {
        await runOnce(transport, { tools, workflow: recorder.reader });
        return {
          outcomeText: reported?.status === 'completed' ? reported.output ?? '' : '',
          ...(reported?.status === 'failed' ? { error: reported.error ?? 'failed' } : {}),
        };
      },
    };
  }),
};
