/** Browser queue boundary over the real tab tool host. The suite reads the shared run.
 * The original dispatcher view remains available for comparisons with Phase 0. */
import { getRunWorkflow, stopRun, type BrainStreamFn } from '@seanhogg/builderforce-brain-embedded';
import { toRunRow, type ModelRequest, type ModelTransport } from '@builderforce/agent-run';
import type { BenchDriver } from '@builderforce/pipeline-bench/contract';
import { nextBenchKey, runBenchDriver } from '@builderforce/pipeline-bench/driver-kit';
import { createRuntimeToolHost } from '@/lib/runTarget/runtimeTools/runtimeToolHost';
import { runOnce, type BrowserRuntimeTransport } from './runner';
import type { BrowserToolHost, ModelTurn } from './workerMessages';

function workerDriver(shared: boolean): BenchDriver {
  return {
    surface: 'browser-worker',
    start: (prompt, model, signal) => runBenchDriver('browser-worker', prompt, signal, ({ recorder }) => {
      const id = `bench${nextBenchKey()}`;
      const key = `browser-worker:${id}`;
      const bench: ModelTransport = recorder.transport(model.decorateTransport());
      const real = createRuntimeToolHost();
      const tools: BrowserToolHost = shared ? real : {
        schemas: () => real.schemas(),
        execute: (name, args) => recorder.wrapTool(name, () => real.execute(name, args)),
      };
      let claimed = false;
      let reported: { status: 'completed' | 'failed'; output?: string; error?: string } | undefined;
      const transport: BrowserRuntimeTransport = {
        claim: async () => {
          if (claimed) return null;
          claimed = true;
          return { dispatchId: id, model: null, role: 'developer', input: prompt.prompt, taskId: null };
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
        stop: () => stopRun(key),
        async run() {
          await runOnce(transport, shared ? {
            tools, stream: recorder.brainStream<BrainStreamFn>(model),
            readWorkflow: runKey => recorder.reader.readTrace(getRunWorkflow(runKey)),
            decorateEvents: events => recorder.events(events),
          } : { tools, workflow: recorder.reader });
          return {
            outcomeText: reported?.status === 'completed' ? reported.output ?? '' : '',
            ...(reported?.status === 'failed' ? { error: reported.error ?? 'failed' } : {}),
          };
        },
      };
    }),
  };
}

export const browserWorkerBenchDriver = workerDriver(false);
export const browserWorkerPipelineDriver = workerDriver(true);
