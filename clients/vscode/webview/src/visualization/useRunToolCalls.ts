/**
 * The current run's MUTATING tool calls, as `buildChangeGraph` wants them
 * (`{ tool, path, ts }`) — what feeds each changed file's "Written by" line.
 *
 * Source: the host's `run.tool` frame, which carries the file `path` of a mutating call
 * (`src/brain/runToolCalls.ts`). A call with no path (a shell command, a failed call) says
 * nothing about WHICH file it wrote, so it is dropped here rather than guessed at.
 *
 * Reset when a NEW run starts (`run.sync` going idle → running for the same chat), not
 * when one ends: a finished run's authorship is what the user reads next.
 *
 * The state transition is a pure function (`nextRunToolCalls`) so it is tested without a
 * DOM; the hook is only the bridge subscription around it.
 */
import { useEffect, useRef, useState } from 'react';

import { onHostMessage } from '../bridge/bridgeTransport';

/** One mutating call, in the shape `buildChangeGraph`'s third argument takes. */
export interface RunToolCall {
  tool: string;
  path: string;
  ts?: string;
}

/** The slice of the host's `run.tool` frame this hook reads. */
export interface RunToolCallFrame {
  chatId: number;
  name: string;
  mutating: boolean;
  ok?: boolean;
  path?: string;
}

/** Append a frame's call when it is a successful, path-bearing mutation; else return `prev` unchanged. */
export function nextRunToolCalls(prev: readonly RunToolCall[], frame: RunToolCallFrame, ts: string): readonly RunToolCall[] {
  if (!frame.mutating || frame.ok === false) return prev;
  if (typeof frame.path !== 'string' || frame.path.trim() === '') return prev;
  return [...prev, { tool: frame.name, path: frame.path, ts }];
}

/** True when a `run.sync` for a chat is the first running frame after an idle one — a new run. */
export function isNewRunStart(wasRunning: boolean, nowRunning: boolean): boolean {
  return nowRunning && !wasRunning;
}

/**
 * @param owns whether a frame's chat is the one this panel shows (see `VisualizationPanel`).
 */
export function useRunToolCalls(owns: (chatId: number) => boolean): readonly RunToolCall[] {
  const [calls, setCalls] = useState<readonly RunToolCall[]>([]);
  const running = useRef(false);

  useEffect(() => {
    const offSync = onHostMessage<{ chatId: number; snapshot?: { running?: boolean } }>('run.sync', (m) => {
      if (!owns(m.chatId)) return;
      const now = !!m.snapshot?.running;
      if (isNewRunStart(running.current, now)) setCalls([]);
      running.current = now;
    });
    const offTool = onHostMessage<RunToolCallFrame>('run.tool', (m) => {
      if (!owns(m.chatId)) return;
      setCalls((prev) => nextRunToolCalls(prev, m, new Date().toISOString()));
    });
    const offEnd = [onHostMessage<{ chatId: number }>('run.settled', (m) => { if (owns(m.chatId)) running.current = false; }),
      onHostMessage<{ chatId: number }>('run.failed', (m) => { if (owns(m.chatId)) running.current = false; })];
    return () => { offSync(); offTool(); offEnd.forEach((off) => off()); };
  }, [owns]);

  return calls;
}
