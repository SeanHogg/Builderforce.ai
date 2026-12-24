/**
 * The VSIX surface's pipeline-bench driver (docs/specs/pipeline-bench.md §4): one bench prompt through the REAL host entry,
 * `createBrainRunHost(...).start` — the full `runTurn` setup (policy gates, directives, grounding, identity, tool catalog, model
 * setup, each a `host_*` span) and the shared `startRun` — with only the model port replaced by the bench's
 * (`BenchModel.decorateStream`). The workspace is a temporary COPY of the prompt's fixture (`benchWorkdir`), and the host's ports
 * are the extension's own, bound as a signed-out window binds them:
 *
 *  - tools: the editor's run catalog (`runToolCatalog`: the local workspace tools, delegation to sub-agents, the child command
 *    guard), with no account groups; `run_command` runs only the prompt's `verify` command (in the foreground);
 *  - directives: the workspace's `.builderforce/` rules and hooks (`workspaceRunDirectives`), with no hook trusted to run;
 *  - grounding: the editor's bounded grounding read (`stableGroundingWithin`, `RUN_GROUNDING_BUDGET_MS`);
 *  - identity: the local chat identity (`createLocalChatIdentity`) over an in-memory local-first store, signed out;
 *  - memory: a prompt that seeds `memory` runs as a project chat with Memory on, its project memory (`BrainRunHostPorts.evermind`)
 *    the kit's in-memory recall of those facts (`benchMemoryRecall`, seeded in `prepare`, off the clock). The host binds memory
 *    only to a project chat, so such a run carries the bench's project id; every other prompt runs signed out, with none.
 *
 * The spans are read from the run's own cell (`getRunWorkflow`) by the ONE reader (D6), and the calls from each run's own
 * event stream (the host's `decorateEvents` seam; production leaves it unbound). Measurement only.
 *
 * Still the bench's, and why: the account (policy gates, the platform catalog and the run context are read with the editor's
 * secrets; the bench runs signed out, where each is empty), the run store (transient: the local-first chat store needs the
 * extension's storage), the gated start (change-set identity and the run journal need a Git workspace and the extension's
 * state), and the Agent Flow (the person's saved flow lives in the extension's state).
 */

import { createLocalChatIdentity, dropRun, getRunDeliveredTrace, getRunWorkflow, type BrainStreamFn, type ChatBindingPort } from "@seanhogg/builderforce-brain-embedded";
import { createMemoryLocalFirstStore } from "@builderforce/local-first";
import { BENCH_LANES, type BenchDriver, type BenchModel } from "@builderforce/pipeline-bench/contract";
import { FIXTURE_SHIP_POLICY, benchMemoryRecall, benchRefusal, captureAnswer, nextBenchKey, runBenchDriver, type BenchRecorder, type BenchWorkdir } from "@builderforce/pipeline-bench/driver-kit";
import { transientRunPersistence } from "../native/nativeRunStream";
import type { ToolDef } from "../tools/fileTools";
import { workspaceRunDirectives } from "../hooks/workspaceRunDirectives";
import { RUN_GROUNDING_BUDGET_MS, stableGroundingWithin } from "../memory/grounding";
import { createBrainRunHost } from "./brainRunHost";
import type { BrainRunHostPorts } from "./brainRunHostContract";
import { hostRunPorts } from "./brainRunHostBasePorts";
import { localRunIdentity } from "./runIdentity";
import { runToolCatalog } from "./runToolCatalog";

/** Signed out: no account to bind a chat into, so every chat stays local. */
const SIGNED_OUT: ChatBindingPort = { destination: () => undefined, allowed: () => false, createServerChat: async () => null };

/** The project a memory-seeding prompt's chat belongs to: the host binds memory only to a project chat. */
const BENCH_PROJECT_ID = 1;

/** What the kit's `prepare` hands the drive: the prompt's seeded project memory, or none. */
type BenchMemory = ReturnType<typeof benchMemoryRecall>;

/**
 * The run's tools as the bench hands them to the host: `run_command` runs only the prompt's verify command in the foreground;
 * any other command answers with the kit's ONE refusal, which is what marks that call (and only that call) blocked when the
 * run's event stream records it. Every other tool is the editor's own, untouched.
 */
export function verifyOnlyTools(tools: readonly ToolDef[], workdir: Pick<BenchWorkdir, "allows">): ToolDef[] {
  return tools.map((tool): ToolDef => (tool.name !== "run_command" ? tool : {
    ...tool,
    execute: async (args: Record<string, unknown>, root: string, run?: Parameters<ToolDef["execute"]>[2]) => {
      const command = String(args.command ?? "");
      if (args.background === true || args.yieldMs !== undefined || !workdir.allows(command)) return JSON.stringify({ ok: false, error: benchRefusal(command) });
      return tool.execute(args, root, run);
    },
  }));
}

/**
 * The host's `stream` port on the bench's lanes. `runModelSetup` asks it once per run it sets up, handing a sub-agent's spawn
 * index as `run.child`: the host's ONE numbering (`runSpawnIndexes`), the same index its `decorateEvents` seam is handed, so a
 * child's model lane and its event lane always match. An owner (no `run`) answers on `main`; each sub-agent on `child:<n>`.
 */
export function benchStreamPort(model: BenchModel, recorder: Pick<BenchRecorder, "brainStream">): BrainRunHostPorts["stream"] {
  return async (_onFallback, _choice, _policy, run) => recorder.brainStream<BrainStreamFn>(run ? model.forLane(BENCH_LANES.child(run.child)) : model);
}

export const vscodeBenchDriver: BenchDriver = {
  surface: "vscode",
  start: (prompt, model, signal) => runBenchDriver<BenchMemory>("vscode", prompt, signal, ({ recorder, workdir, prepared: memory }) => {
    const root = workdir!.root;
    const chatId = nextBenchKey();
    // The run's own answer: a sub-agent's rows land in its own chat.
    const { persistence, answer } = captureAnswer(transientRunPersistence(), (at) => at === chatId);
    const identity = createLocalChatIdentity({ store: createMemoryLocalFirstStore(), deviceId: "bench", port: SIGNED_OUT });
    const host = createBrainRunHost({
      ...hostRunPorts({ stream: benchStreamPort(model, recorder), persistence, workspaceRoot: () => root, ...(memory ? { evermind: () => memory } : {}) }),
      // The calls are recorded off each run's own event stream: the owner's on `main`, each sub-agent's on `child:<n>`.
      decorateEvents: recorder.laneEvents,
      tools: async (projectId, children, toolSignal, opts) => {
        const catalog = await runToolCatalog({
          root,
          projectId,
          children,
          signal: toolSignal,
          onCatalogCache: opts.onCatalogCache,
          ...(opts.ownerModel ? { ownerModel: opts.ownerModel } : {}),
          // Signed out: no cognition, platform or project tools.
          accountTools: async () => ({ cognitionTools: [], platformTools: [], projectWorkspaceTools: [] }),
        });
        return verifyOnlyTools(catalog, workdir!);
      },
      directives: (scope) => workspaceRunDirectives(root, scope, {
        // Nobody reads a notice here: the problems stay in the directives the run is handed.
        reportProblems: () => undefined,
        // No person to trust the workspace's hook commands.
        commandsAllowed: async () => false,
      }),
      // Signed out: no tenant, so no governance gates (the span is still measured).
      policyGates: async () => [],
      runSettings: async () => ({ shipPolicy: FIXTURE_SHIP_POLICY }),
      grounding: () => stableGroundingWithin(root, RUN_GROUNDING_BUDGET_MS, { late: "nothing" }),
      chatIdentity: (at) => localRunIdentity(identity, at),
    });
    let failed: string | undefined;
    const runs = new Set([chatId]);
    const offFailed = host.attach({ post: (frame) => {
      if (frame.type === "run.failed" && frame.chatId === chatId) failed = frame.error;
      if (frame.type === "run.children" && frame.chatId === chatId) {
        for (const child of frame.children) runs.add(child.key);
      }
    } });
    return {
      stop: () => host.stop(chatId),
      async run() {
        await host.start({
          ...(model.pin ? { model: model.pin, modelStrict: true } : {}),
          chatId, systemPrompt: "You are the BuilderForce IDE agent.", userTurn: prompt.prompt, autoApprove: true,
          ...(memory ? { projectId: BENCH_PROJECT_ID, evermind: true } : { evermind: false }),
        });
        return { outcomeText: answer(), ...(failed !== undefined ? { error: failed } : {}) };
      },
      readSpans: () => {
        // Every run's spans (the owner's and each sub-agent's); only the owner run's settled trace (the kernel's), for the efficiency rules.
        for (const key of runs) recorder.readBrainRun({ workflow: getRunWorkflow(key), trace: key === chatId ? getRunDeliveredTrace(chatId) : undefined });
      },
      dispose: () => {
        offFailed();
        host.dispose();
        for (const key of runs) dropRun(key);
      },
    };
  }, { workdir: true, prepare: ({ prompt: seeded }) => benchMemoryRecall(seeded) }),
};
