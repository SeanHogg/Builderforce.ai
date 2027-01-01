/**
 * Shapes the AgentLayer's pure functions share. A placement supplies slot positions; this layer
 * never asks the graph itself, so agents follow whichever camera is current.
 */
import type { AgentRunState, AgentWork } from "../activityModel.js";
import type { AgentArea } from "../agentIdentity.js";

/** Where a focus (a file or a symbol) stands in the current placement. */
export interface SlotPosition {
  id: string;
  x: number;
  y: number;
  z: number;
  /**
   * A place's door (mockup M:1874-1882): the slot IS where the agents stand, and they face `look` (the place's centre),
   * spread side by side along the door. Absent: a mark's slot, which agents stand beside (`ANCHOR_OFFSET`) facing it.
   */
  look?: { x: number; z: number };
}

/** The agent facts this layer reads. `chatId` is the chat the eye and the focus dim apply to. */
export interface LayerAgent {
  id: string;
  role: string;
  name?: string;
  focus?: string;
  chatId?: string;
  /** Blocked on a person: its plate outranks a name plate. */
  waiting?: boolean;
  /** The agent that started it: a sub-agent follows it and is tethered to it. */
  parentId?: string;
  /** One of a review's crew: its figure first stands at the city gate and walks in. */
  crew?: boolean;
  /** Run state and the work in hand: the figure's pose (`liveStateOf`). */
  state?: AgentRunState;
  work?: AgentWork;
  /** Held by a Pause: the figure stands still (`liveStateOf` → `paused`). */
  paused?: boolean;
  /** The workspace agent its run works as, and the area it was given: with its id they decide its colour (`agentIdentity.ts`). */
  agentRef?: string;
  area?: AgentArea;
  /** The colour slot it joined with (`agentColourSlot`). */
  colorIndex?: number;
  /** Counters the effects layer watches: a file changed (sparks), a message sent (envelopes) and to whom. */
  edits?: number;
  sent?: number;
  sentTo?: readonly string[];
}

/** A seat a crowd agent can take (room furniture): where, and the way it faces. */
export interface Seat {
  x: number;
  y?: number;
  z: number;
  yaw: number;
}

/** A line from a sub-agent to the agent that started it. */
export interface ParentTether {
  agentId: string;
  parentId: string;
  from: { x: number; y: number; z: number };
  to: { x: number; y: number; z: number };
}

/** One instance in the crowd mesh. `index` is the slot in the instance buffer. */
export interface InstancePose {
  agentId: string;
  index: number;
  x: number;
  y: number;
  z: number;
  /** Radians about Y, facing the focus when the agent has one. */
  yaw: number;
  /** On a seat: the figure sits once it arrives. */
  seated?: boolean;
}

/** A name plate already projected into screen pixels. */
export interface PlateRect {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  /** Higher keeps the plate when two overlap. */
  priority: number;
}

export interface DeclutteredPlate {
  id: string;
  visible: boolean;
  /** Collapsed to a dot: still a handle, no name. */
  dot: boolean;
}

/** A line from an agent to the slot it is working in. */
export interface Tether {
  agentId: string;
  focusId: string;
  from: { x: number; y: number; z: number };
  to: { x: number; y: number; z: number };
}
