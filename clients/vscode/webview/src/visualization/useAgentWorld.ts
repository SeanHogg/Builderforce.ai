/**
 * The Visualization panel's one view of agent activity: the Agent World's state, folded by agent-world's ONE reducer from the
 * host hub's `agentWorld.event` frames (`src/agentWorld/`). Nothing here subscribes to `run.*` frames; what a chat's run is
 * doing, which files it wrote and with which tool are read off the world.
 *
 * On mount the hook asks the host for the hub's whole log (`agentWorld.replay`) after it has started listening, so frames
 * posted while the webview booted are not lost; the reducer drops any event it already folded (`(stream, seq)` order).
 *
 * The selectors are pure so they are tested without a DOM.
 */
import { useEffect, useReducer, useState } from 'react';
import { initialWorld, isProtocolEvent, reduceWorld, type ProtocolEvent, type WorldState } from '@builderforce/agent-world';

import { AGENT_WORLD_EVENT_FRAME, AGENT_WORLD_LOG_LIMIT, AGENT_WORLD_REPLAY_REQUEST } from '../../../src/panels/agentWorldFrames';
import { onHostMessage, post } from '../bridge/bridgeTransport';

/** One mutating call, in the shape `buildChangeGraph`'s third argument takes (the "Written by" line). */
export interface RunToolCall {
  tool: string;
  path: string;
  ts: string;
}

/** The agent id the host gives a chat's run (`runAgentId` in `agentWorld/agentWorldHub.ts`). */
const chatAgentId = (chatId: number): string => `chat:${chatId}`;

/** Whether an agent is one this panel shows: the named chat's own run, or (no chat named) any chat's run or sub-agent. */
export function inPanelScope(agentId: string, chatId: number | null): boolean {
  return chatId == null ? /^(chat|child):/.test(agentId) : agentId === chatAgentId(chatId);
}

/** The world a chat-scoped panel shows: the chat's own asks, agents, files and paused spans (its lane keeps them); the whole world unscoped. */
export function scopedActivity(world: WorldState, chatId: number | null) {
  if (chatId === null) return world;
  const inScope = ({ agentId }: { agentId: string }) => inPanelScope(agentId, chatId);
  return {
    asks: world.asks.filter(inScope),
    agents: world.agents.filter(agent => inPanelScope(agent.id, chatId)),
    files: world.files.filter(inScope),
    ...(world.pauses ? { pauses: world.pauses.filter(inScope) } : {}),
  };
}

/** Every file the scoped runs wrote, as `buildChangeGraph` wants them. A finished run's stay until that agent's next run starts (the reducer clears them). */
export function writtenCalls(world: WorldState, chatId: number | null): RunToolCall[] {
  return world.files
    .filter((file) => inPanelScope(file.agentId, chatId))
    .map((file) => ({ tool: file.tool ?? 'tool', path: file.path, ts: new Date(file.ts).toISOString() }));
}

/** The run keys with a live run in scope, ascending. A run key is the chat id (or a sub-agent's own key). */
export function runningKeys(world: WorldState, chatId: number | null): number[] {
  return world.agents
    .filter((agent) => inPanelScope(agent.id, chatId) && agent.state !== 'idle' && agent.state !== 'failed')
    .map((agent) => Number(agent.id.slice(agent.id.indexOf(':') + 1)))
    .sort((a, b) => a - b);
}

/** The folded world, and how far its history reaches: events at or before `replayedSeq` were replayed (history), later ones are live. */
export interface AgentWorldView {
  world: WorldState;
  replayedSeq: number;
}

export const INITIAL_AGENT_WORLD_VIEW: AgentWorldView = { world: initialWorld(), replayedSeq: 0 };

/** Fold one frame. A replayed frame joins the state but is never live: only activity that arrives after the replay may auto-swap the panel. */
export function agentWorldViewReducer(view: AgentWorldView, action: { event: ProtocolEvent; replayed: boolean }): AgentWorldView {
  const world = reduceWorld(view.world, action.event);
  const replayedSeq = action.replayed ? Math.max(view.replayedSeq, action.event.seq) : view.replayedSeq;
  return world === view.world && replayedSeq === view.replayedSeq ? view : { world, replayedSeq };
}

/** The files written by live activity: those after the replayed history. */
export function liveFiles(view: AgentWorldView, seen: number, chatId: number | null): WorldState['files'] {
  const from = Math.max(seen, view.replayedSeq);
  return view.world.files.filter((file) => file.seq > from && inPanelScope(file.agentId, chatId));
}

export function useAgentWorld(): AgentWorldView {
  const [view, fold] = useReducer(agentWorldViewReducer, INITIAL_AGENT_WORLD_VIEW);
  useEffect(() => {
    const off = onHostMessage<{ event?: { type: string; v?: unknown }; replayed?: boolean }>(AGENT_WORLD_EVENT_FRAME, (frame) => {
      if (frame.event && isProtocolEvent(frame.event)) fold({ event: frame.event, replayed: frame.replayed === true });
      else console.error('[agent world] a frame carried no Protocol v1 event', frame);
    });
    post(AGENT_WORLD_REPLAY_REQUEST);
    return off;
  }, []);
  return view;
}

/** How many hub events Selected → Events keeps (the newest). */
const HUB_LOG_LINES = 200;

/** Retain the hub's replay window separately from the shorter, formatted Events list. */
export function useHubLog() {
  const [log, setLog] = useState<{ history: ProtocolEvent[]; lines: string[]; base: WorldState; baseAt: number }>({ history: [], lines: [], base: initialWorld(), baseAt: -Infinity });
  useEffect(() => onHostMessage<{ event?: ProtocolEvent }>(AGENT_WORLD_EVENT_FRAME, ({ event }) => {
    if (!event || !isProtocolEvent(event)) return;
    setLog(current => {
      if (event.seq <= (current.history.at(-1)?.seq ?? 0)) return current;
      // Fold evictions so a long run keeps its earlier joins and outstanding asks.
      const oldest = current.history.length >= AGENT_WORLD_LOG_LIMIT ? current.history[0] : undefined;
      return {
        base: oldest ? reduceWorld(current.base, oldest) : current.base,
        baseAt: oldest?.ts ?? current.baseAt,
        history: [...current.history.slice(1 - AGENT_WORLD_LOG_LIMIT), event],
        lines: [...current.lines.slice(1 - HUB_LOG_LINES), JSON.stringify(event)],
      };
    });
  }), []);
  return log;
}
