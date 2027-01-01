/**
 * Bindings: which piece or room of an arranged World belongs to whom. A desk is a person's or an agent's, a room is a
 * meeting's or a board's. ONE function says where an event's actor stands because of them; with none that applies, it is
 * where the World already places them. Pure.
 */
import { replayPlaceRef, worldPersonId } from "./replayPage.js";
import type { WorldState } from "./worldModel.js";
import type { WorldBinding } from "./piecePlace.js";

export * from "./piecePlace.js";

/** Who a desk is bound to, as the World spells them. */
const actorOf = (binding: WorldBinding): string | undefined =>
  binding.kind === "person" ? worldPersonId(binding.refId) : binding.kind === "agent" ? binding.refId : undefined;

/**
 * Where an actor stands, first match wins: the room bound to the meeting or board `place` names; any other place or file
 * the work names; the actor's own bound piece; the piece of the agent it works as (`agentRef`); else undefined, which is the
 * placement the World gives an agent with no focus. A meeting or board no room is bound to is not a place on the stage, so it is
 * never returned.
 */
export function boundPlace(at: { agentId: string; agentRef?: string | undefined; place?: string | undefined }, bindings: readonly WorldBinding[]): string | undefined {
  const ref = at.place ? replayPlaceRef(at.place) : undefined;
  if (ref) {
    const room = bindings.find((binding) => binding.kind === ref.kind && binding.refId === ref.refId);
    if (room) return room.pieceId;
  } else if (at.place) return at.place;
  const own = bindings.find((binding) => actorOf(binding) === at.agentId)
    ?? bindings.find((binding) => binding.kind === "agent" && binding.refId === at.agentRef);
  return own?.pieceId;
}

/** The world with every agent standing where the bindings put it. The same object when they move no one. */
export function standAtBindings<W extends Pick<WorldState, "agents">>(state: W, bindings: readonly WorldBinding[]): W {
  let moved = false;
  const agents = state.agents.map((agent) => {
    const focus = boundPlace({ agentId: agent.id, agentRef: agent.agentRef, place: agent.focus }, bindings);
    if (focus === agent.focus) return agent;
    moved = true;
    const { focus: _left, ...rest } = agent;
    return focus === undefined ? rest : { ...rest, focus };
  });
  return moved ? { ...state, agents } : state;
}
