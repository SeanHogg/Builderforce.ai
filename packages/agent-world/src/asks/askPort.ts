import { answerAsk } from "../reduceAgents.js";
import type { WorldState } from "../worldModel.js";

/** A person's decision on one ask. `approved` is the approval inbox's release; a question still names the ask. */
export interface AskDecision {
  readonly askId: string;
  readonly approved: boolean;
}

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

export function createAskPort(inbox: RunRelease, world: WorldAskView): AskPort {
  return {
    async answerFromWorld(decision) {
      const pending = world.current().asks.some((ask) => ask.id === decision.askId);
      if (!pending) return;
      await inbox.release(decision);
      world.apply(answerAsk(world.current(), decision.askId));
    },
    answerFromChat(decision) {
      world.apply(answerAsk(world.current(), decision.askId));
    },
  };
}
