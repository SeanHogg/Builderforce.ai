/**
 * A host run's lane: the ONE spawn index of each sub-agent this host runs ({@link runSpawnIndexes}), and the run request's
 * event seam bound with it ({@link hostEventFields}). The index is assigned once per sub-agent, keyed by its run key, when its
 * first run's setup reaches the model step (after the last Stop check before it, so a child stopped during its setup takes no
 * index), and both the model side (`BrainRunHostPorts.stream`'s `run`) and the event side (`BrainRunHostPorts.decorateEvents`)
 * read that one value, as on-prem takes its model and its event index in one callback. A resumed or woken sub-agent keeps its
 * index. Split out so `brainRunHost.ts` stays the run lifecycle.
 */
import type { BrainRunRequest } from "@seanhogg/builderforce-brain-embedded";
import type { RunSpec } from "../child/childRunHost";
import type { BrainRunHostPorts } from "./brainRunHostContract";

/**
 * The host's numbering: a sub-agent's spawn index (0-based, in the order its first run reached model setup); undefined for an
 * owner. Numbered ONLY while the `decorateEvents` port is bound (the bench): unbound (production) nothing is recorded, every
 * run reads undefined, and its stream is called exactly as before.
 */
export function runSpawnIndexes(ports: Pick<BrainRunHostPorts, "decorateEvents">): (p: Pick<RunSpec, "chatId" | "child">) => number | undefined {
  const children = new Map<number, number>();
  return (p) => {
    if (!p.child || !ports.decorateEvents) return undefined;
    const index = children.get(p.chatId) ?? children.size;
    children.set(p.chatId, index);
    return index;
  };
}

/** The run request's event seam, handed the run's spawn index. Inert when the port is unbound (production): no field at all. */
export function hostEventFields(ports: Pick<BrainRunHostPorts, "decorateEvents">, child: number | undefined): Pick<BrainRunRequest, "decorateEvents"> {
  if (!ports.decorateEvents) return {};
  return { decorateEvents: (events) => ports.decorateEvents!(events, child) };
}
