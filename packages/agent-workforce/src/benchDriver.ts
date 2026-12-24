/**
 * The workforce surface's pipeline-bench driver (docs/specs/pipeline-bench.md §4): one bench prompt through the REAL host entry,
 * `createEnvAgentHost().start`, bound to the workforce's own ports, with only the model replaced by the bench's
 * (`BenchModel.decorateTransport`):
 *
 *  - tools: the workforce's REAL `env.*` chokepoint (`createEnvironmentToolPort`, the port `browserRunTarget.ts` binds) over a
 *    temporary copy of the prompt's fixture (`benchEnvironment.ts`); `env.run` runs only the prompt's `verify` command, any
 *    other refused through the kit's ONE refusal (the call recorded blocked);
 *  - context: the workforce's REAL context pack (`workforceContextSource`, the one `workforce.ts` binds) over its knowledge store
 *    and its agent memory (`createWorkforceMemory`), into which the prompt's `memory` is seeded first, through `remember`, in the
 *    kit's `prepare` (off the clock);
 *  - spans: the host's `events.workflow`, read by the ONE reader (D6); calls: the run's own event stream.
 *
 * Still the bench's, and why: the WebContainer itself (the env port's file system and process runner are the fixture copy on the
 * Node host the bench runs on: a WebContainer needs a browser), and the organisation around the agent (one developer agent, no
 * departments, bus or sources: the bench measures one run, not the workforce's scheduling). Measurement only.
 */

import { createEnvAgentHost, type EnvAgentDeclaration } from "@builderforce/agent-env";
import { isRunCancelled, type RunState } from "@builderforce/agent-run";
import type { BenchDriver, BenchPrompt } from "@builderforce/pipeline-bench/contract";
import { messageOf, runBenchDriver } from "@builderforce/pipeline-bench/driver-kit";
import { createEnvironmentToolPort } from "@seanhogg/builderforce-webcontainers/agents";
import { benchEnvironment } from "./benchEnvironment.js";
import { createWorkforceMemory } from "./connectedMemory.js";
import { workforceContextSource } from "./contextSource.js";
import { createKnowledgeStore } from "./knowledge.js";

/** The one agent the bench declares: a developer over the fixture, with the environment's file and process tools. */
const BENCH_AGENT: EnvAgentDeclaration = { id: "bench", role: "developer", tools: ["env.fs.list", "env.fs.read", "env.fs.write", "env.run"] };
const BENCH_MEMORY_NAMESPACE = "bench";

/** The workforce's knowledge store and agent memory, with the prompt's memory seeded through the memory port's `remember`. */
async function seededMemory(prompt: BenchPrompt) {
  const knowledge = createKnowledgeStore();
  const memoryErrors: string[] = [];
  const { memory, recallLines } = createWorkforceMemory({
    scope: "bench",
    knowledge,
    namespaceOf: (agentId) => (agentId === BENCH_AGENT.id ? BENCH_MEMORY_NAMESPACE : undefined),
    isAgent: (agentId) => agentId === BENCH_AGENT.id,
    onError: (agentId, reason) => { memoryErrors.push(`${agentId}: ${reason}`); },
  });
  for (const fact of prompt.memory ?? []) await memory.remember(BENCH_AGENT.id, { title: fact.key, body: fact.text });
  return { knowledge, recallLines, memoryErrors };
}

/** A Stop's cancel, awaited off the caller: one that fails is reported (it becomes the run's error), never dropped. */
export function reportCancel(cancel: Promise<unknown>, report: (error: string) => void): void {
  cancel.catch((error: unknown) => report(`cancel: ${messageOf(error)}`));
}

export const workforceBenchDriver: BenchDriver = {
  surface: "workforce",
  start: (prompt, model, signal) => runBenchDriver<Awaited<ReturnType<typeof seededMemory>>>("workforce", prompt, signal, ({ recorder, workdir, prepared: { knowledge, recallLines, memoryErrors } }) => {
    const environment = benchEnvironment(workdir!);
    let saved: RunState | undefined;
    const host = createEnvAgentHost({
      agents: [BENCH_AGENT],
      model: recorder.transport(model.decorateTransport()),
      environment: (agent) => createEnvironmentToolPort(environment, { id: agent.id, tools: agent.tools }),
      store: () => ({ load: () => saved, save: (state) => { saved = state; } }),
      human: { ask: async () => ({ kind: "paused" }) },
      context: workforceContextSource({ objectives: [], knowledge, recallLines }),
      events: recorder.events({ emit: () => undefined, workflow: (metric) => recorder.reader.workflow(metric) }),
    });
    let runId: string | undefined;
    let stopped = false;
    let cancelError: string | undefined;
    const stop = (): void => {
      stopped = true;
      if (runId) reportCancel(host.cancel(runId), (error) => { cancelError = error; });
    };
    return {
      stop,
      async run() {
        ({ runId } = await host.start(BENCH_AGENT.id, { task: prompt.prompt, correlation: { environmentId: "bench", runtimeId: "bench" } }));
        // Stop pressed before the run had an id: cancel it now that it has one.
        if (stopped) stop();
        const outcome = await host.settled(runId);
        // The kernel's settled trace (finished / failed carry it), for the efficiency rules.
        const trace = outcome.kind === "finished" || outcome.kind === "failed" ? outcome.evidence?.trace : undefined;
        if (trace) recorder.noteEfficiency({ trace });
        const failures = [
          ...(outcome.kind === "failed" && !isRunCancelled(outcome) ? [outcome.reason] : []),
          ...(memoryErrors.length ? [`memory: ${memoryErrors.join("; ")}`] : []),
          ...(cancelError !== undefined ? [cancelError] : []),
        ];
        return { outcomeText: outcome.kind === "finished" ? outcome.output : "", ...(failures.length ? { error: failures.join("; ") } : {}) };
      },
    };
  }, { workdir: true, prepare: ({ prompt: seeded }) => seededMemory(seeded) }),
};
