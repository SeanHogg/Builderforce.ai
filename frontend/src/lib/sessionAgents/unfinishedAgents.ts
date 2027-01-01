/**
 * An agent made for a session that has no job there yet, because giving it one failed or its panel closed first. It is kept for
 * as long as the tab is open, so "New agent" goes on with it instead of making a second one.
 */
import { useSyncExternalStore } from 'react';
import type { SessionAgentOption } from './sessionAgentRoster';

/** The agent, and what it was to do there. */
export interface MadeAgent { option: SessionAgentOption; does: string }

const made = new Map<string, MadeAgent>();
const listeners = new Set<() => void>();
const changed = () => { for (const listener of [...listeners]) listener(); };
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};

export function keepUnfinishedAgent(sessionId: string, agent: MadeAgent): void {
  made.set(sessionId, agent);
  changed();
}

/** It has its job. */
export function forgetUnfinishedAgent(sessionId: string): void {
  if (made.delete(sessionId)) changed();
}

export const useUnfinishedAgent = (sessionId: string): MadeAgent | null =>
  useSyncExternalStore(subscribe, () => made.get(sessionId) ?? null, () => null);
