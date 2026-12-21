/**
 * `childRunner` — how an on-prem run delegates: a sub-agent is the SAME agent (PRD 35 §6),
 * run through `openRun` with its own transcript, the parent's model and the parent's
 * tools. It sees none of the parent's conversation; its brief is its whole task. This is
 * the backing of the shared `spawn_agent` tool (`OrchestrationCapability`) and the
 * replacement for the SDK's `Task` tool: the call BLOCKS until the child's report is in,
 * as `Task` did.
 *
 * Ports and nothing else. WHAT a child is — its policy, the capabilities it holds, how its
 * outcome reads to the owner — is the agent's (`childPolicy`, `childProvider`,
 * `childResult`); recursion is impossible by construction (a child holds no `orchestrate`).
 *
 * A child is observed on its OWN: its model turns and tool calls go to the host's
 * `forChild` sinks (tagged with its label), never to the owner's chat; and its outcome row
 * names the owner (`parentRunId`) so it is one more row of the owner's tree, not a second
 * run of it.
 */

import { randomUUID } from "node:crypto";
import { sameChildModel, childPolicy, childProvider, childResult, childWorkPort, dispatchLineageOf, spawnChild, withModelDirectives, workFinishPorts, type RunWorkPort } from "@builderforce/agent-run";
import type { ChildModelSeam, ContextSource, EventSink, HumanChannel, ModelTransport, RunPolicy } from "@builderforce/agent-run";
import type { CapabilityProvider, SubagentRequest, SubagentResult } from "@builderforce/agent-tools";
import { observedModel, relayEventSink, type OnPremRunSinks } from "./onPremEvents.js";
import { EMPTY_PACK, inMemoryStore, deliverOnPremRun } from "./onPremRunPorts.js";

/** What a child inherits from the run that spawns it. */
export interface ChildRunContext {
  /** The owner's UNobserved model: the owner's observer would put the child in the owner's chat. */
  model: ModelTransport;
  /** Which model the n-th child (in spawn order) runs on. Omitted (production) ⇒ the owner's `model`. */
  childTransport?: ChildModelSeam<ModelTransport>;
  /** Observe the n-th child's (in spawn order) event sink before its run binds it. Omitted (production) ⇒ the child's relay sink as it is. */
  decorateEvents?: (events: EventSink, child: number) => EventSink;
  /** The owner's capabilities; resolved at spawn time (the provider is built after the ports). */
  readonly capabilities: CapabilityProvider;
  policy: RunPolicy;
  /** How people are reached: the owner's channel, so a governance approval a child needs reaches the same approver. */
  human: HumanChannel;
  /** The owner's sinks: only `forChild` and `onOutcome` are used, never the owner's chat frames. */
  sinks: OnPremRunSinks;
  /** Stopping the owner stops the child. */
  signal?: AbortSignal;
  /** The owner's run id: stamped on the child's dispatch and outcome row. */
  parentRunId: string;
  /** Compiled host persona/context, shared with the child without the parent's conversation. */
  basePrompt?: string;
  /** The tenant model's directives the server stamped for the owner: ahead of the child's system prompt too, as a cloud child gets them. */
  directives?: string;
  workspace?: string;
  context?: ContextSource;
  work?: RunWorkPort;
}

/** The `OrchestrationCapability.spawn` for one owner run. */
export function childRunner(owner: ChildRunContext): (request: SubagentRequest) => Promise<SubagentResult> {
  // Which model the n-th child runs on: the seam's, or the owner's own (production).
  const childModel = owner.childTransport ?? sameChildModel;
  // The ONE spawn index of the next child: its model (`childModel`) and its event seam both read the index taken here.
  let spawned = 0;
  return async (request) => {
    const setupAt = Date.now();
    const own = owner.sinks.forChild?.(request.label);
    // A child with no observer of its own reports nothing live — it never borrows the owner's.
    const sinks: OnPremRunSinks = own ?? { onAssistantText: () => undefined, onToolUse: () => undefined, onResult: () => undefined };
    const work = childWorkPort(owner.work, request.ticket);
    return spawnChild({
      parentRunId: owner.parentRunId, entryPoint: owner.policy.entryPoint, depth: 1,
      owner: "the main agent", task: request.task, role: request.role, basePrompt: owner.basePrompt,
      ...(work ? { workItemIds: work.assigned.map((item) => item.id) } : {}),
    }, {
      // The child's model is taken only once `spawnChild` has validated the request: a refused spawn takes no child index.
      openRun: (child) => {
        const spawnIndex = spawned++;
        const relayed = relayEventSink(sinks, () => "");
        return deliverOnPremRun({
          // Its own id: the row it writes is reported under it, and names the owner's as its parent.
          task: {
            runId: randomUUID(), prompt: child.prompt, persona: withModelDirectives(child.systemPrompt, owner.directives),
            dispatch: { source: "subagent", ...dispatchLineageOf(child.lineage) },
            ...(owner.workspace ? { workspace: { defaultRepo: owner.workspace } } : {}),
            ...(work ? { assignedWork: work.assigned } : {}),
          },
          ...(work ? { surface: { finish: workFinishPorts(work) } } : {}),
          policy: childPolicy(owner.policy, request),
          ports: {
            model: observedModel(childModel(spawnIndex, owner.model), sinks),
            capabilities: childProvider(owner.capabilities),
            // A child is one invocation: nothing resumes it, so nothing is kept.
            store: inMemoryStore(),
            events: owner.decorateEvents ? owner.decorateEvents(relayed, spawnIndex) : relayed,
            human: owner.human,
            context: owner.context ?? EMPTY_PACK,
          },
          ...(owner.signal ? { signal: owner.signal } : {}),
        }, setupAt, (outcome) => childResult(outcome, request));
      },
    });
  };
}
