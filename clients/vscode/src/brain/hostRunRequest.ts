/**
 * The `startRun` request of ONE host run, assembled from what the host's setup steps produced: the opening data (gates, the
 * workspace's rules, the grounding map) and the tool surface, the model side, the chat identity, the run's context, the ship
 * ports, the finish hooks and the event seam. Split out of `brainRunHost.ts`, which owns the run's lifecycle (claiming the key,
 * the timed setup steps, Stop during setup, the settle) and not the request's shape.
 *
 * Gates, rules and the grounding map go to the run as DATA; the brain assembles the one opening prompt (`openingSections.ts`).
 * They are the host's: whatever the panel posted under these keys is overwritten.
 */
import type { BrainRunOutcome, BrainRunRequest } from "@seanhogg/builderforce-brain-embedded";
import { recordingOnly, type RunKnowledgeRecorder } from "@builderforce/agent-tools";
import { composeStopHooks } from "@builderforce/agent-tools/run-delta";
import type { RunSpec } from "../child/childRunHost";
import { runRequestFields } from "../models/stageModels";
import { chatLedgerRequest } from "../run/runUsageLedgerPorts";
import { runContextFields } from "../run/runSetup";
import type { BrainRunHostPorts } from "./brainRunHostContract";
import { hostEventFields } from "./hostEventSeam";
import type { bindHostRunTools } from "./hostRunTools";
import type { bindIdentityWithin } from "./runIdentity";
import { runOpeningFields } from "./runOpeningFields";
import type { setupRunModel } from "./runModelSetup";
import { specRequestFields } from "./runSpecFields";

type Opening = Parameters<typeof runOpeningFields>[1];
type Tools = Awaited<ReturnType<typeof bindHostRunTools>>;
type Model = Awaited<ReturnType<typeof setupRunModel>>;
type Identity = Awaited<ReturnType<typeof bindIdentityWithin>>;

/** What one run's setup produced, handed to the request. */
export interface HostRunRequestInput {
  runId?: string;
  chatId: number;
  projectId: number | undefined;
  root: string;
  /** The ask the context pack and recall read (`anchoredAsk`). */
  contextAsk: string | undefined;
  opening: Omit<Opening, "defs">;
  tools: Tools;
  model: Model;
  identity: Identity;
  /** The run's record of what it read and did (`runNotes.ts`). */
  notes: RunKnowledgeRecorder;
  /** The owner's hold while sub-agents it started are still working (`ownerFinishHold`). */
  liveChildren: BrainRunRequest["liveChildren"];
  /** The run's spawn index when it is a sub-agent (`hostEventSeam.ts`). */
  spawnIndex: number | undefined;
  /** The run's finish hooks, bound by {@link hostFinishHooks} BEFORE the host's last Stop check. */
  finish: HostFinishHooks;
}

/** The run's stop hooks and its code-health port. */
export interface HostFinishHooks {
  onStop: BrainRunRequest["onStop"];
  codeHealth: BrainRunRequest["codeHealth"];
}

/**
 * The workspace's hooks, then the citation check; and the code-health port. Code health is NOT a stop hook: it rides
 * `codeHealth`, the finish policy's one route. The host binds these BEFORE its last Stop check (`brainRunHost.ts`), as it
 * always has: `groundingStop` and `codeHealth` are called then, whether or not the run goes on to start.
 */
export function hostFinishHooks(ports: BrainRunHostPorts, p: RunSpec, root: string, runId: HostRunRequestInput["runId"], directives: Opening["directives"]): HostFinishHooks {
  const onStop = composeStopHooks(directives?.hooks.onStop, p.child ? undefined : ports.groundingStop?.(root || undefined));
  const codeHealth = p.child ? undefined : ports.codeHealth?.(root || undefined, runId);
  return { onStop, codeHealth };
}

export function hostRunRequest(ports: BrainRunHostPorts, p: RunSpec, input: HostRunRequestInput): BrainRunRequest {
  const { runId, chatId, projectId, root, contextAsk, opening, tools, model, identity } = input;
  const { onStop, codeHealth } = input.finish;
  const { defs } = tools;
  const serverChatId = identity ? identity.serverChatId : chatId;
  return {
    ...(runId ? { runId } : {}),
    // The surface this run came in through: the label its uniform outcome row carries (telemetry only; nothing branches on it).
    entryPoint: "vscode",
    hostEnforcesGovernance: true,
    // The prompt, the opening data (gates, rules, Agent Flow, grounding) and the tool surface (`runOpeningFields.ts`).
    ...runOpeningFields(p, { ...opening, defs }),
    // Only this workspace's tools feed the run's record: a remote platform call acted
    // elsewhere, and must not land in the workspace's note or code map.
    knowledge: recordingOnly(input.notes, (name) => !defs.find((d) => d.name === name)?.remote),
    ...model.requestFields,
    runTool: tools.runTool,
    needsConfirm: tools.needsConfirm,
    // Heard before any call of the turn is approved, so a spawn's writer is claimed ahead of its approval card.
    onToolsRequested: tools.onToolsRequested,
    onToolAbandoned: tools.onToolAbandoned,
    // The call that dispatches next, and the step's end (every claim its calls left untaken is settled).
    onToolDispatching: tools.onToolDispatching,
    onToolsSettled: tools.onToolsSettled,
    // The event seam, handed the run's spawn index (`hostEventSeam.ts`); unbound in production.
    ...hostEventFields(ports, input.spawnIndex),
    // PRD 45 ship-gate ports: post-edit diagnostics, the outgoing gate, the reviewer (PRD 46 §3.6).
    ...(ports.shipPorts && root ? ports.shipPorts({
      root,
      stream: ports.reviewStream ? ports.recordUsage?.(ports.reviewStream, model.usage) ?? ports.reviewStream : model.stream,
      specificModel: model.pick.modelStrict && model.pick.routingMode !== "byo_pool" ? model.pick.model : undefined,
      ...(model.settings ? { settings: model.settings } : {}),
    }) : {}),
    // An owner never ends while sub-agents it started are still working (`liveChildrenFinish.ts`): a late report
    // would otherwise wake it into a new run with no ask of its own. Stop-requested children do not hold it, and hung
    // ones are stopped after `MAX_STALLED_HOLDS` holds without progress, so the hold always has an exit.
    liveChildren: input.liveChildren,
    stream: model.stream,
    persistence: ports.persistence,
    onActivity: () => ports.onChatsChanged?.(),
    ...(identity ? { serverChatId: identity.serverChatId, ...(identity.clientChatId ? { clientChatId: identity.clientChatId } : {}) } : {}),
    ...(p.evermind && projectId != null ? { evermind: ports.evermind(projectId, serverChatId) } : {}),
    // Project memory + platform context and the task context pack (PRD 35 E2), so the
    // run starts from what the project already knows instead of rediscovering it with
    // tool calls; and the BYO preflight (E7), said before turn 1 (`runSetup.ts`).
    ...runContextFields(ports, {
      ...(projectId != null ? { projectId } : {}),
      chatId,
      serverChatId,
      request: contextAsk ?? "",
      memory: p.evermind,
      ...(p.turnContext ? { turnContext: p.turnContext } : {}),
    }),
    ...specRequestFields(p),
    ...(ports.reportOutcome ? { reportOutcome: (o: BrainRunOutcome) => ports.reportOutcome!(o) } : {}),
    ...(ports.reportRunRecord ? { reportRunRecord: (record: Parameters<NonNullable<BrainRunHostPorts["reportRunRecord"]>>[0]) => ports.reportRunRecord!(record) } : {}),
    ...runRequestFields(model.settings),
    ...chatLedgerRequest(ports, chatId),
    // The workspace's stop hooks (hooks.json, then the editor's grounding stop). Code health is the finish policy's `codeHealth` port, not a stop hook.
    ...(onStop ? { onStop } : {}),
    ...(codeHealth ? { codeHealth } : {}),
  };
}
