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
 *  - identity: the local chat identity (`createLocalChatIdentity`) over an in-memory local-first store, signed out.
 *
 * The spans are read from the run's own cell (`getRunWorkflow`) by the ONE reader (D6). Measurement only.
 *
 * Still the bench's, and why: the account (policy gates, Evermind memory, the platform catalog and the run context are read with
 * the editor's secrets; the bench runs signed out, where each is empty), the run store (transient: the local-first chat store
 * needs the extension's storage), the gated start (change-set identity and the run journal need a Git workspace and the
 * extension's state), and the Agent Flow (the person's saved flow lives in the extension's state).
 */

import { createLocalChatIdentity, getRunWorkflow, type BrainRunPersistence, type BrainStreamFn, type ChatBindingPort } from "@seanhogg/builderforce-brain-embedded";
import { createMemoryLocalFirstStore } from "@builderforce/local-first";
import { childModels } from "@builderforce/agent-run";
import { BENCH_LANES, type BenchDriver } from "@builderforce/pipeline-bench/contract";
import { runBenchDriver, type BenchWorkdir } from "@builderforce/pipeline-bench/driver-kit";
import { transientRunPersistence } from "../native/nativeRunStream";
import type { ToolDef } from "../tools/fileTools";
import { workspaceRunDirectives } from "../hooks/workspaceRunDirectives";
import { RUN_GROUNDING_BUDGET_MS, stableGroundingWithin } from "../memory/grounding";
import { createBrainRunHost } from "./brainRunHost";
import { hostRunPorts } from "./brainRunHostBasePorts";
import { runToolCatalog } from "./runToolCatalog";

/** Signed out: no account to bind a chat into, so every chat stays local. */
const SIGNED_OUT: ChatBindingPort = { destination: () => undefined, allowed: () => false, createServerChat: async () => null };

/** `run_command`, narrowed to the prompt's verify command in the foreground; every other tool as it is. */
export function verifyOnlyTools(tools: readonly ToolDef[], workdir: Pick<BenchWorkdir, "allows">): ToolDef[] {
  return tools.map((tool): ToolDef => tool.name !== "run_command" ? tool : {
    ...tool,
    execute: async (args: Record<string, unknown>, root: string, run?: Parameters<ToolDef["execute"]>[2]) => {
      const command = String(args.command ?? "");
      if (args.background === true || args.yieldMs !== undefined || !workdir.allows(command)) {
        return JSON.stringify({ ok: false, error: `The bench runs only the prompt's verify command here (in the foreground), not "${command}".` });
      }
      return tool.execute(args, root, run);
    },
  });
}

/** Each bench run gets its own run key, below the range a real chat id takes. */
let nextKey = -7_000_000;

export const vscodeBenchDriver: BenchDriver = {
  surface: "vscode",
  start: (prompt, model, signal) => runBenchDriver("vscode", prompt, signal, ({ recorder, workdir }) => {
    const root = workdir!.root;
    const chatId = (nextKey -= 1);
    const base = transientRunPersistence();
    let answer = "";
    const persistence: BrainRunPersistence = {
      ...base,
      sendMessages: async (at, rows) => {
        const saved = await base.sendMessages(at, rows);
        // The run's own answer: a sub-agent's rows land in its own chat.
        if (at === chatId) for (const row of rows) if (row.role === "assistant" && row.content) answer = row.content;
        return saved;
      },
    };
    const identity = createLocalChatIdentity({ store: createMemoryLocalFirstStore(), deviceId: "bench", port: SIGNED_OUT });
    // The host asks its `stream` port once per run it sets up (`runModelSetup`): the first is the run itself, each later one a
    // sub-agent in the order it was set up, so each answers on its own lane (`child:<n>`, 0-based).
    const nextChild = childModels(model, (n, owner) => owner.forLane(BENCH_LANES.child(n)));
    let mainHanded = false;
    const streamFor = (): BrainStreamFn => {
      const lane = mainHanded ? nextChild() : model;
      mainHanded = true;
      return recorder.stream(lane.decorateStream() as unknown as BrainStreamFn);
    };
    const host = createBrainRunHost({
      ...hostRunPorts({ stream: async () => streamFor(), persistence, workspaceRoot: () => root }),
      tools: async (projectId, children, toolSignal, opts) => {
        const catalog = await runToolCatalog({
          root,
          projectId,
          children,
          signal: toolSignal,
          ...(opts.ownerModel ? { ownerModel: opts.ownerModel } : {}),
          // Signed out: no cognition, platform or project tools.
          accountTools: async () => ({ cognitionTools: [], platformTools: [], projectWorkspaceTools: [] }),
        });
        // Each call recorded in the order the run makes it, then run by the editor's own tool.
        return verifyOnlyTools(catalog, workdir!).map((tool): ToolDef => ({
          ...tool,
          execute: (args: Record<string, unknown>, at: string, run?: Parameters<ToolDef["execute"]>[2]) => { recorder.tool(tool.name); return tool.execute(args, at, run); },
        }));
      },
      directives: (scope) => workspaceRunDirectives(root, scope, {
        // Nobody reads a notice here: the problems stay in the directives the run is handed.
        reportProblems: () => undefined,
        // No person to trust the workspace's hook commands.
        commandsAllowed: async () => false,
      }),
      // Signed out: no tenant, so no governance gates (the span is still measured).
      policyGates: async () => [],
      grounding: () => stableGroundingWithin(root, RUN_GROUNDING_BUDGET_MS, { late: "nothing" }),
      chatIdentity: async (chatId) => {
        const [serverChatId, clientChatId] = await Promise.all([identity.bind(chatId), identity.clientIdFor(chatId)]);
        return { serverChatId: serverChatId ?? null, ...(clientChatId ? { clientChatId } : {}) };
      },
    });
    let failed: string | undefined;
    const offFailed = host.attach({ post: (frame) => { if (frame.type === "run.failed" && frame.chatId === chatId) failed = frame.error; } });
    return {
      stop: () => host.stop(chatId),
      async run() {
        await host.start({ chatId, systemPrompt: "You are the BuilderForce IDE agent.", userTurn: prompt.prompt, autoApprove: true, evermind: false });
        return { outcomeText: answer, ...(failed !== undefined ? { error: failed } : {}) };
      },
      readSpans: () => { recorder.reader.readTrace(getRunWorkflow(chatId)); },
      dispose: () => { offFailed(); host.dispose(); },
    };
  }, { workdir: true }),
};
