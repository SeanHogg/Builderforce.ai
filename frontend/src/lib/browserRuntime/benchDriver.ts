/** Browser queue boundary over the real tab tool host, shared trace and event stream. */
import { getRunDeliveredTrace, getRunWorkflow, stopRun, type BrainStreamFn } from '@seanhogg/builderforce-brain-embedded';
import type { ModelTransport } from '@builderforce/agent-run';
import type { BenchDriver } from '@builderforce/pipeline-bench/contract';
import { nextBenchKey, prepareBrowserWorkspace, runBenchDriver } from '@builderforce/pipeline-bench/driver-kit';
import { createRuntimeToolHost } from '@/lib/runTarget/runtimeTools/runtimeToolHost';
import { runOnce, type BrowserRuntimeTransport } from './runner';

export const browserWorkerBenchDriver: BenchDriver = {
  surface: 'browser-worker',
  start: (prompt, model, signal) => runBenchDriver('browser-worker', prompt, signal, ({ recorder, prepared: { workspaceFiles } }) => {
    const id = `bench${nextBenchKey()}`;
    const key = `browser-worker:${id}`;
    const bench: ModelTransport = recorder.transport(model.decorateTransport());
    const tools = createRuntimeToolHost();
    let claimed = false;
    let reported: { status: 'completed' | 'failed'; output?: string; error?: string } | undefined;
    const transport: BrowserRuntimeTransport = {
      claim: async () => {
        if (claimed) return null;
        claimed = true;
        return { dispatchId: id, model: null, role: 'developer', input: prompt.prompt, taskId: null };
      },
      callModel: async ({ model: id, prompt: text }) => (await bench.complete({ model: id, messages: [{ role: 'user', content: text }] }, signal)).content,
      report: async (_id, result) => { reported = result; },
      openPullRequest: async () => null,
    };
    return {
      stop: () => stopRun(key),
      async run() {
        await runOnce(transport, {
          tools, workspaceFiles, stream: recorder.brainStream<BrainStreamFn>(model),
          // The cell's spans, and the kernel's settled trace for the efficiency rules (read before the cell is dropped).
          readWorkflow: runKey => recorder.readBrainRun({ workflow: getRunWorkflow(runKey), trace: getRunDeliveredTrace(runKey) }),
          decorateEvents: events => recorder.events(events),
        });
        return {
          outcomeText: reported?.status === 'completed' ? reported.output ?? '' : '',
          ...(reported?.status === 'failed' ? { error: reported.error ?? 'failed' } : {}),
        };
      },
    };
  }, { prepare: prepareBrowserWorkspace, workdir: true }),
};
