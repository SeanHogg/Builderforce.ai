/**
 * Calls on a board, placed by that board. A stream that does not know the board sends only which objects a call names (`objects` of
 * `agent.tool` and `agent.waiting`). The board says where each call is worked at, now and for any past moment. Pure.
 */
import type { WorldState } from "./worldModel.js";

/** The place a call on this board works at; undefined for one that names none. */
export type CallPlace = (tool: string, objects: readonly string[]) => string | undefined;

const NO_OBJECTS: readonly string[] = [];

/**
 * The world with every agent at the place of the call it is on: the one it waits for an answer to, or its last one while it executes.
 * A call that names no place leaves its agent where the stream put it. The same object when nobody moves.
 */
export function placeCalls<W extends Pick<WorldState, "agents" | "asks">>(world: W, placeOf: CallPlace): W {
  let moved = false;
  const agents = world.agents.map((agent) => {
    const call = agent.state === "waiting" ? world.asks.filter(({ agentId, tool }) => agentId === agent.id && tool).at(-1) : agent.state === "executing" ? agent : undefined;
    const focus = call?.tool ? placeOf(call.tool, call.objects ?? NO_OBJECTS) : undefined;
    if (!focus || focus === agent.focus) return agent;
    moved = true;
    return { ...agent, focus };
  });
  return moved ? { ...world, agents } : world;
}
