/**
 * The tool surface of ONE host-owned run: the catalog the host builds for it, the gated runner over that catalog and the confirm
 * predicate the run reads per call. Split out of `brainRunHost.ts` so the host stays the run lifecycle.
 */
import { approvalRequestFor, nativeNeedsConfirm, pausesEvenInAuto } from "../native/nativeRunTool";
import { runAbortSignal, toolNamed, toolRequestPorts } from "@seanhogg/builderforce-brain-embedded";
import { noteChildFailure } from "../child/childDataFile";
import { messageOf } from "../shared/messageOf";
import type { ShipPolicy } from "@builderforce/run-guards";
import type { createChildApprovalRelay } from "../child/childApprovalRelay";
import type { childControls } from "../child/childRunSpawner";
import type { RunSpec } from "../child/childRunHost";
import type { startRunRepo } from "../run/runSetup";
import type { RunHostMessage } from "./brainRunHostProtocol";
import type { BrainRunHostPorts } from "./brainRunHostContract";
import { createHostRunTool } from "./runToolCalls";
import { toolCatalogOpts } from "./runIdentity";

type Gates = NonNullable<Awaited<ReturnType<NonNullable<BrainRunHostPorts["policyGates"]>>>>;
type Directives = Awaited<ReturnType<NonNullable<BrainRunHostPorts["directives"]>>>;

/** What one run's tool surface is built from: its own facts, not the host's. */
export interface HostRunToolsInput {
  key: number;
  chatId: number;
  projectId: number | undefined;
  root: string;
  gates: Gates;
  directives: Directives;
  repo: ReturnType<typeof startRunRepo>;
  identity: { serverChatId: number | null; clientChatId?: string } | undefined;
  children: ReturnType<typeof childControls>;
  /** The person's Auto switch for this run's chat tree, read at CALL time: a switch flipped mid-run takes effect on the next call. */
  autoOn: () => boolean;
  broadcast: (message: RunHostMessage) => void;
  approvals: ReturnType<typeof createChildApprovalRelay>;
}

export async function bindHostRunTools(ports: BrainRunHostPorts, p: RunSpec, input: HostRunToolsInput) {
  const { key, chatId, projectId, root, gates, directives, repo, identity, children, autoOn, broadcast, approvals } = input;
  // A sub-agent is a clone of its owner: the same catalog, the SAME chat identity. The chat's Memory switch
  // (`p.evermind`) gates the memory TOOLS as well as the loop's recall: "off" = no project memory read or written.
  let cacheHit: number | undefined;
  const defs = await ports.tools(projectId, children, () => runAbortSignal(key), {
    ...toolCatalogOpts(p, chatId, identity),
    onCatalogCache: (hit) => { cacheHit = Number(hit); },
  });
  broadcast({ type: "run.tools", chatId: key, count: defs.length });
  const runTool = createHostRunTool({
    ports,
    defs,
    repoReady: repo.ready,
    key,
    chatId,
    broadcast,
    native: {
      defs,
      root,
      ...(gates.length ? { gates } : {}),
      ...(directives ? { hooks: directives.hooks } : {}),
      events: { onToolStart: () => undefined, onToolResult: () => undefined },
      labels: ports.labels,
      defaultRepo: repo.current,
      // The run owns the background jobs its calls start; they die when it settles.
      runKey: key,
    },
  });
  // The gate reads the LIVE flag: `nativeNeedsConfirm` is the one predicate every host surface shares, re-bound per call so a mid-run
  // switch is honoured. The run hands it its narrowed ship policy (PRD 48): a publish that policy allows needs no card.
  const needsConfirm = (req: { name: string; args: unknown; shipPolicy?: ShipPolicy }): boolean =>
    nativeNeedsConfirm(defs, autoOn() ? "acceptEdits" : "ask", gates)(req);
  approvals.autoPauseWith(key, (name, args) => pausesEvenInAuto(defs, name, args));
  approvals.describeWith(key, (name, args, evidence) => approvalRequestFor(defs, gates, name, args, evidence, { on: autoOn(), ...(ports.labels.pausedEvenInAuto ? { reason: ports.labels.pausedEvenInAuto } : {}) }));
  // The tools that claim something when their call is REQUESTED (a spawn's writer, before its approval card) hear it here.
  const requestPorts = toolRequestPorts((name) => toolNamed(defs, name), (name, error) => noteChildFailure(key, "run.tool_request_hook_failed", new Error(`${name}: ${messageOf(error)}`)));
  return { cacheHit, defs, runTool, needsConfirm, ...requestPorts };
}
