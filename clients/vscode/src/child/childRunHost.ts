/**
 * How the run host starts, stops and wakes a sub-agent — as ITSELF.
 *
 * Recursion, not a second loop: a child is a run spec derived from its owner's (same
 * project, same governance and base prompt) with the sub-agent brief in
 * front, its task as the user turn and a lineage pointer, handed to the host's one `run`.
 * The catalog model follows an explicit parent pick (`modelStrict`); otherwise
 * `ROLE_MODELS` / `ROLE_MODEL_DEFAULT` may pin a different model for the child's role.
 * Waking an idle owner is the same call again with what arrived in its inbox as the turn.
 *
 * Kept apart from `brainRunHost.ts` so the host stays the run lifecycle and nothing else;
 * this file is only the derivation.
 */

import { childWorkRefs, spawnChild } from "@builderforce/agent-run";
import { MID_TURN_META_KEY } from "@builderforce/agent-loop";
import { briefWithHandoff, ownerHandoffBlock } from "@builderforce/agent-tools";
import {
  appendRunMessage,
  childRoleMayEdit,
  createOwnerFlowState,
  drainRunSteering,
  hasQueuedRunSteering,
  isWriterChild,
  requeueRunSteering,
  getRunTrace,
  savedChatOf,
  servedModelsOf,
  stopRun,
  withDirectedMetadata,
  type BrainRunPersistence,
  type OwnerFlowState,
  type RunLineage,
} from "@seanhogg/builderforce-brain-embedded";
import { messageOf } from "../shared/messageOf";
import type { ChildRuns } from "./childRuns";
import type { ChildOwner, ChildRequest, ChildRunHost } from "./childRunSpawner";
import type { ChildLedger } from "./childLedger";
import type { WebviewRunStart } from "../brain/brainRunHostProtocol";
import { establishedCalls } from "./childCoverage";
import { noteChildFailure, writeChildDataFile } from "./childDataFile";
import { modelForChildRun } from "../models/roleModelPin";
import { HostStartSetupError } from "../run/hostStartGate";

/** A run as the host executes it: what the panel sends, plus what only the host knows. */
export interface RunSpec extends WebviewRunStart {
  /** Present when this run is someone's sub-agent. */
  child?: {
    lineage: RunLineage;
    /** The slice's role does not change files (`childRoleMayEdit`): a local agent's edit requests are refused. */
    readOnly?: boolean;
  };
  /** The prompt every run in this tree is built on — the top-level owner's. */
  basePrompt?: string;
  /** The sub-agent stage model its children code on (see `modelForChildRun`). */
  subagentModel?: string;
  /** Internal references carried into the owner wake. */
  childWorkRefs?: readonly string[];
  /** Models the gateway routes around for every call of this run (a reviewer child avoids the executor's model). */
  excludeModels?: readonly string[];
  /** The exclusion is binding (a reviewer): failover never lands on an excluded model, and one that served a turn is reported. */
  excludeModelsBinding?: boolean;
  /** A turn was served by an excluded model despite the binding: told to the owner's flow state (report + same-model notice). */
  onExcludedModelServed?: (model: string) => void;
}

export interface ChildRunHostDeps {
  registry: ChildRuns;
  /** The spec a run key was last started with. */
  specOf(key: number): RunSpec | undefined;
  /** The ONE door every run opens through: the editor binds the gated start here (`BrainRunHostPorts.startThrough`), so a child, a resumed child and a wake get the change-set identity, journal start and delta capture their owner gets. */
  start(spec: RunSpec): Promise<void>;
  wakeFailed(key: number, error: unknown): void;
  /** Whether a run key is being set up, running or unwinding in the host. */
  isBusy(key: number): boolean;
  /** The Auto switch of the chat a tree lives in, right now. */
  autoApproveOf(rootChatId: number): boolean;
  persistence: BrainRunPersistence;
  /** Tell every panel what a chat's live children are. */
  announce(rootChatId: number): void;
  /** The editor's sub-agent stage model (`builderforce.models.subagent`), read per spawn. */
  subagentModel?(): Promise<string | undefined>;
  /** The persisted child ledger (`childLedger.ts`); absent ⇒ the spawner's in-memory one. */
  ledger?: ChildLedger;
  /** The workspace a child's collected data is saved under; absent (or empty) ⇒ none is saved. */
  workspaceRoot?(): string | undefined;
  /** Start a child ON an installed local ACP agent (`LocalAgentRuns.start`) on the child's run key; resolves, once it settles, with the failure to report, or undefined. Absent ⇒ a runtime child runs as a clone. */
  startLocalAgent?(spec: RunSpec): Promise<string | undefined>;
  /** A reviewer child was pinned to the model that made the change: tell the person (localized) the review is not a second opinion. */
  sameModelReview?(model: string): void;
}

/** The hand-off a child's brief carries: the owner's `context`, then the calls its run already made. */
export function childBrief(req: Pick<ChildRequest, "task" | "context">, ownerKey: number): string {
  const block = ownerHandoffBlock({
    ...(req.context ? { context: req.context } : {}),
    established: establishedCalls(getRunTrace(ownerKey)),
  });
  return briefWithHandoff(req.task, block);
}


export function createChildRunHost(deps: ChildRunHostDeps): ChildRunHost {
  /** Per owner key: its writers still counted and the notices told (`createOwnerFlowState`); kept across the owner's wake turns, dropped by `retire`. */
  const flowStates = new Map<number, OwnerFlowState<number>>();
  const flowStateOf = (ownerKey: number): OwnerFlowState<number> => {
    const known = flowStates.get(ownerKey);
    if (known) return known;
    const created = createOwnerFlowState<number>({
      ownerRequested: () => deps.specOf(ownerKey)?.model,
      ownerServed: () => servedModelsOf(ownerKey),
      servedBy: (key) => servedModelsOf(key),
      notifySameModel: (model) => deps.sameModelReview?.(model),
      report: (what, error) => noteChildFailure(ownerKey, "run.child_flow_models", new Error(`${what}: ${messageOf(error)}`)),
    });
    flowStates.set(ownerKey, created);
    return created;
  };
  /** Owners whose latest run has ended: their state is dropped once nothing can need it (`retire`). */
  const endedOwners = new Set<number>();
  /** Owners a child's report is waking right now: the new run has not claimed the key yet. */
  const waking = new Set<number>();
  /** Per child: the abort Stop triggers (it ends a reviewer's wait for the writers), and whose child it is. */
  const startAborts = new Map<number, { abort: AbortController; ownerKey: number }>();
  /**
   * Drop an owner's flow state (its writers, the notices told) once its run has ended AND nothing can wake it with the change in
   * hand: no live child, no report waiting in its inbox, no wake starting. A wake turn then still excludes the writers' models, and
   * the same-model notice stays once per flow. Called whenever one of those conditions clears.
   */
  const retire = (ownerKey: number): void => {
    if (!endedOwners.has(ownerKey) || waking.has(ownerKey) || deps.isBusy(ownerKey)) return;
    if (deps.registry.liveOf(ownerKey).length || hasQueuedRunSteering(ownerKey)) return;
    flowStates.get(ownerKey)?.dispose();
    flowStates.delete(ownerKey);
    endedOwners.delete(ownerKey);
  };
  const wake = (ownerKey: number): boolean => {
    const spec = deps.specOf(ownerKey);
    if (!spec || spec.wakeable === false) return false;
    if (deps.isBusy(ownerKey)) {
      // The live run takes the inbox, or the host's settlement takes it once after Stop has been checked.
      return true;
    }
    const steered = drainRunSteering(ownerKey);
    if (!steered.length) return false;
    // A wake that carries images becomes vision content parts; text-only stays a string.
    const imageAtts = steered.flatMap((m) => (m.attachments ?? []).filter((a) => a.imageUrl));
    const joinedText = steered.map((m) => m.text).join("\n\n");
    const turn = imageAtts.length
      ? [{ type: 'text' as const, text: joinedText }, ...imageAtts.map((a) => ({ type: 'image_url' as const, image_url: { url: a.imageUrl! } }))]
      : joinedText;
    // The owner is being woken: its flow state must outlive the gap before the new run claims the key.
    waking.add(ownerKey);
    void nextTurn(spec, turn, childWorkRefs(steered))
      .catch((error: unknown) => {
        if (error instanceof HostStartSetupError && !error.stopped) requeueRunSteering(ownerKey, steered);
        deps.wakeFailed(ownerKey, error);
      })
      .finally(() => { waking.delete(ownerKey); retire(ownerKey); });
    return true;
  };

  /** The next turn of a run the host already knows — the transcript is still in the store. */
  const nextTurn = (spec: RunSpec, turn: RunSpec["userTurn"], refs: readonly string[] = []): Promise<void> => {
    const { seed: _seed, priorResearch: _prior, ...rest } = spec;
    return deps.start({ ...rest, childWorkRefs: refs, userTurn: turn, autoApprove: deps.autoApproveOf(savedChatOf(spec.chatId, spec.child?.lineage)) });
  };

  /** The child keys running on a local ACP agent: they have no Brain spec, so a report-now turn has nothing to resume. */
  const localChildren = new Set<number>();
  const startOnLocalAgent = async (start: NonNullable<ChildRunHostDeps["startLocalAgent"]>, spec: RunSpec): Promise<void> => {
    localChildren.add(spec.chatId);
    // A failure string settles the child as failed with that reason (the spawner's `run.child_start_failed`).
    const failure = await start(spec);
    if (failure !== undefined) throw new Error(failure);
  };

  return {
    registry: deps.registry,
    ...(deps.ledger ? { ledger: deps.ledger } : {}),

    async resumeChild(key, text) {
      if (localChildren.has(key)) return;
      const spec = deps.specOf(key);
      if (!spec?.child) throw new Error(`sub-agent run ${key} is not known to this host`);
      await nextTurn(spec, text);
    },

    async saveChildData(rootChatId, handle, text) {
      const root = deps.workspaceRoot?.();
      return root ? writeChildDataFile(root, rootChatId, handle, text) : undefined;
    },

    async startChild(key, lineage, owner, req) {
      const onLocalAgent = !!(req.runtime && deps.startLocalAgent);
      const flow = flowStateOf(owner.key);
      // A code-writing clone is a writer from the moment its spawn is requested (before any await): a reviewer of this owner,
      // even one asked in the same batch, waits for its first turn, then avoids the models that served it.
      const writer = isWriterChild(req.role, onLocalAgent) ? flow.beginWriter(key) : undefined;
      // Stop aborts this child's wait for the writers (and its owner's Stop aborts every child's).
      const abort = new AbortController();
      startAborts.set(key, { abort, ownerKey: owner.key });
      // Settled when the child's run is, or when it fails or is refused before starting: a reviewer never waits for a writer that is gone.
      const settled = (): void => { writer?.done(); startAborts.delete(key); };
      try {
        const spec = deps.specOf(owner.key);
        if (!spec) throw new Error("the run that spawned this sub-agent is not known to this host");
        const subagentModel = await deps.subagentModel?.();
        const parent: RunSpec = subagentModel ? { ...spec, subagentModel } : spec;
        const base = parent.basePrompt ?? parent.systemPrompt;
        const model = modelForChildRun(parent, req.role);
        /** The lineage the child's run carries, with the slice's ticket — the same on a clone and on a local agent. */
        const childOf = (child: { workItemIds: readonly string[] }): NonNullable<RunSpec["child"]> =>
          ({ lineage: { ...lineage, ...(child.workItemIds[0] ? { ticket: child.workItemIds[0] } : {}) } });
        const spawned = spawnChild({
          parentRunId: String(owner.key), entryPoint: "vscode", depth: lineage.depth,
          owner: owner.name, task: childBrief(req, owner.key), role: req.role,
          ...(req.ticket ? { workItemIds: [req.ticket] } : {}),
          persona: req.persona, basePrompt: base,
        }, {
          openRun: async (child) => {
            if (req.runtime && deps.startLocalAgent) {
              return startOnLocalAgent(deps.startLocalAgent, {
                chatId: key,
                localAgent: req.runtime.agentId,
                systemPrompt: child.systemPrompt,
                evermind: false,
                userTurn: child.prompt,
                projectId: parent.projectId ?? null,
                chatMode: "work",
                autoApprove: deps.autoApproveOf(owner.rootChatId),
                child: { ...childOf(child), ...(childRoleMayEdit(req.role) ? {} : { readOnly: true }) },
              });
            }
            // The owner's pick, unless this child fills an Agent Flow role with a model of its own (or must avoid the executor's).
            // A reviewer first waits for the owner's in-flight writers to serve a turn, so the models it avoids are known (`ownerFlowState.ts`);
            // a Stop ends that wait and the reviewer is not started.
            const pick = await flow.pickFor(req.role, req.flowModel, { ...(model ? { model } : {}), ...(parent.modelStrict != null ? { modelStrict: parent.modelStrict } : {}), ...(parent.routingMode ? { routingMode: parent.routingMode } : {}) }, abort.signal);
            if (abort.signal.aborted) return;
            return deps.start({
              chatId: key,
              systemPrompt: child.systemPrompt,
              basePrompt: base,
              // The owner's opening DATA (IDE persona, project, editor context …): the child's prompt is built from it the same way.
              ...(parent.opening ? { opening: parent.opening } : {}),
              ...pick,
              ...(parent.maxTokens ? { maxTokens: parent.maxTokens } : {}),
              ...(parent.reasoning ? { reasoning: parent.reasoning } : {}),
              // The brief plus what the owner already established (chat #273: the child re-derived it all).
              userTurn: child.prompt,
              projectId: parent.projectId ?? null,
              chatMode: "work",
              autoApprove: deps.autoApproveOf(owner.rootChatId),
              // A child's turns are progress inside its owner's work, not lessons of their own.
              evermind: false,
              ...(parent.modelSurface ? { modelSurface: parent.modelSurface } : {}),
              child: childOf(child),
            });
          },
        });
        return await spawned.finally(settled);
      } catch (error) {
        settled();
        throw error;
      }
    },

    ownerEnded(ownerKey) {
      // The owner's run ended, but its children may still be working and their reports will wake it on a NEW run of the same key:
      // the writers stay until it is idle with nothing live and nothing unreported (`retire`).
      endedOwners.add(ownerKey);
      retire(ownerKey);
    },

    childSettled: (ownerKey) => retire(ownerKey),

    stop(key) {
      if (deps.registry.lineageOf(key)) deps.registry.requestStop(key);
      for (const [child, entry] of startAborts) if (child === key || entry.ownerKey === key) entry.abort.abort();
      stopRun(key);
    },

    dispose() {
      for (const entry of startAborts.values()) entry.abort.abort();
      startAborts.clear();
      for (const state of flowStates.values()) state.dispose();
      flowStates.clear();
      endedOwners.clear();
      waking.clear();
    },

    wake,

    postDirection(rootChatId, from, fromName, to, text) {
      const meta = { [MID_TURN_META_KEY]: true };
      const metadata = to ? withDirectedMetadata({ kind: "agent", ref: to.ref, name: to.name }, meta) : JSON.stringify(meta);
      void deps.persistence
        .sendMessages(rootChatId, [{
          role: from === "person" ? "user" : "assistant",
          content: from === "person" || !to ? text : `**${fromName} → ${to.name}:** ${text}`,
          ...(metadata ? { metadata } : {}),
        }])
        .then(([msg]) => { if (msg) appendRunMessage(rootChatId, msg); })
        .catch((error: unknown) => noteChildFailure(rootChatId, "run.child_direction_post_failed", error));
    },

    changed: (rootChatId) => deps.announce(rootChatId),
  };
}

/** The owner a run is, for the controls its catalog carries. */
export function ownerOf(spec: RunSpec, ownerName: string): ChildOwner {
  const lineage = spec.child?.lineage;
  return {
    key: spec.chatId,
    rootChatId: savedChatOf(spec.chatId, lineage),
    name: lineage?.agent.name ?? ownerName,
    depth: lineage?.depth ?? 0,
  };
}
