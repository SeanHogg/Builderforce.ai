import { answerAsk } from "../reduceAgents.js";
import type { WorldState } from "../worldModel.js";

import type { AskDecision } from "../activityModel.js";
export type { AskDecision } from "../activityModel.js";

/** The approval inbox. Only a world answer releases the run; a chat answer already did. */
export interface RunRelease {
  release(decision: AskDecision): Promise<void>;
}

/** The world the port updates. `answerAsk` is idempotent, so a second answer changes nothing. */
export interface WorldAskView {
  current(): WorldState;
  apply(state: WorldState): void;
}

export interface AskPort {
  answerFromWorld(decision: AskDecision): Promise<void>;
  answerFromChat(decision: AskDecision): void;
}

export function createAskPort(inbox: RunRelease, world: Pick<WorldAskView, "current"> & Partial<Pick<WorldAskView, "apply">>): AskPort {
  const releasing = new Set<string>();
  return {
    async answerFromWorld(decision) {
      const pending = world.current().asks.find((ask) => ask.id === decision.askId);
      if (!pending || releasing.has(decision.askId)) return;
      releasing.add(decision.askId);
      try {
        await inbox.release(decision);
        const state = world.current();
        if (state.asks.includes(pending)) world.apply?.(answerAsk(state, decision.askId));
      } finally {
        releasing.delete(decision.askId);
      }
    },
    answerFromChat(decision) {
      world.apply?.(answerAsk(world.current(), decision.askId));
    },
  };
}
