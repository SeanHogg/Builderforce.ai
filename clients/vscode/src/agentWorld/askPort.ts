/**
 * The approval inbox's AskPort. A prompt the chat puts up (`observeToolCallPrompts`) becomes an
 * ask through the existing mapper (`mapToolCallPrompt`). Answering it in the world releases the
 * paused run (`resolveRunConfirm` for `chat:N:confirm` / `child:N:confirm`). Answering it in the
 * chat updates the world and does not release again — the chat already let the run continue.
 */
import {
  createAskPort,
  foldProtocol,
  initialWorld,
  reduceWorld,
  isProtocolEvent,
  type AskDecision,
  type AskPort,
  type ProtocolBody,
  type RunRelease,
  type WorldAskView,
} from "@builderforce/agent-world";
import { resolveRunConfirm } from "@seanhogg/builderforce-brain-embedded";
import { answerOpenPrompt, observeToolCallPrompts, type ToolCallPromptEvent } from "../chat/toolCallPromptEvents";
import type { AgentWorldHub, AgentWorldSink } from "./agentWorldHub";
import { mapToolCallPrompt } from "./agentWorldSources";

/** `chat:7:confirm` and `child:-2:confirm` name a run cell. A bare `confirm:N` does not. */
export function runKeyOfAsk(askId: string): number | undefined {
  const match = /^(?:chat|child):(-?\d+):confirm$/.exec(askId);
  if (match?.[1] === undefined) return undefined;
  const key = Number(match[1]);
  return Number.isSafeInteger(key) ? key : undefined;
}

/**
 * The run-confirm inbox. A world answer calls `resolve` (the run store's `resolveRunConfirm`
 * unless a host passes its own, such as a workforce `resolveApproval`). A chat answer never
 * reaches this function.
 */
export function runConfirmRelease(resolve: (runKey: number, approved: boolean) => void = resolveRunConfirm): RunRelease {
  return {
    async release(decision) {
      const key = runKeyOfAsk(decision.askId);
      if (key === undefined) return;
      resolve(key, decision.approved);
    },
  };
}

export interface ApprovalAskOptions {
  world: WorldAskView;
  /** Defaults to `resolveRunConfirm` for a run-keyed ask. */
  inbox?: RunRelease;
  /**
   * Panels that fold the hub log. A world answer records `agent.approved` here after the run
   * is released. A chat answer does not: `installAgentWorld` already recorded it.
   */
  hub?: Pick<AgentWorldHub, "emit">;
  /** The activation hub already forwards prompt events. */
  observePrompts?: boolean;
}

export interface BoundAskPort {
  port: AskPort;
  dispose(): void;
}

/** Watch the approval modal and answer through `createAskPort`. `dispose` stops watching. */
export function bindApprovalAskPort(options: ApprovalAskOptions): BoundAskPort {
  const inbox = options.inbox ?? runConfirmRelease();
  const { world, hub } = options;
  let seq = 0;
  const fold = (bodies: readonly ProtocolBody[]): void => {
    let state = world.current();
    for (const body of bodies) {
      seq += 1;
      state = foldProtocol(state, body, { seq, ts: seq });
    }
    world.apply(state);
  };
  const api = createAskPort({
    async release(decision) {
      const ask = world.current().asks.find(item => item.id === decision.askId);
      if (!ask) return;
      if (answerOpenPrompt(decision.askId, decision.approved ? "apply" : "skip")) return;
      await inbox.release(decision);
      if (!world.current().asks.includes(ask)) return;
      const body: ProtocolBody = ask.kind === "approval"
        ? { type: "agent.approved", askId: decision.askId, approved: decision.approved, by: "person" }
        : { type: "agent.answered", askId: decision.askId };
      hub?.emit([body]);
    },
  }, world);
  if (options.observePrompts === false) return { port: api, dispose() {} };
  const off = observeToolCallPrompts((event: ToolCallPromptEvent) => {
    if (event.phase === "answered") {
      api.answerFromChat({ askId: event.askId, approved: event.decision === "apply" });
      return;
    }
    fold(mapToolCallPrompt(event));
  });
  return { port: api, dispose: off };
}

/** A live authority for the visualization panel, with the same pending record as the originating chat. */
export function bindHubApprovals(hub: AgentWorldHub, inbox: RunRelease) {
  let state = initialWorld();
  const sink: AgentWorldSink = { post: ({ event }) => { if (isProtocolEvent(event)) state = reduceWorld(state, event); } };
  hub.replay(sink);
  const off = hub.attach(sink);
  const bound = bindApprovalAskPort({ world: { current: () => state, apply: (value) => { state = value; } }, hub, inbox, observePrompts: false });
  return {
    async answer(decision: AskDecision, openedSeq: number) {
      const ask = state.asks.find(item => item.id === decision.askId);
      if (ask?.openedSeq === openedSeq) await bound.port.answerFromWorld(decision);
    },
    dispose() { off(); bound.dispose(); },
  };
}
