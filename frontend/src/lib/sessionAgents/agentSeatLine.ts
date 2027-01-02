/** What an agent may do in a session, in one line of a list: how many of its objects it changes and reads. Pure. */
import type { SessionAgentAccess } from '@/lib/sessionAgentsApi';
import { askStateOf, defaultChoice, isReadOnlyAccess, objectChoice } from './agentAccess';

/** The sentences a seat line can be. The catalogs have one for each. */
export const SEAT_LINES = ['unreadable', 'both', 'edit', 'read', 'none', 'emptyEdit', 'emptyRead', 'emptyNone'] as const;

export interface SeatLine {
  key: (typeof SEAT_LINES)[number];
  /** Objects it may change. */
  changes: number;
  /** Objects it may look at and not change. */
  reads: number;
  /** It asks a person before each of its changes. */
  asksFirst: boolean;
}

const EMPTY = { edit: 'emptyEdit', read: 'emptyRead', none: 'emptyNone' } as const;

/** `access` null: what is stored cannot be read, and grants nothing. */
export function seatLineOf(access: SessionAgentAccess | null, objectIds: readonly string[]): SeatLine {
  if (!access) return { key: 'unreadable', changes: 0, reads: 0, asksFirst: false };
  let changes = 0;
  let reads = 0;
  for (const id of objectIds) {
    const choice = objectChoice(access, id);
    if (choice === 'edit') changes += 1;
    else if (choice === 'read') reads += 1;
  }
  const key = objectIds.length === 0 ? EMPTY[defaultChoice(access)]
    : changes > 0 && reads > 0 ? 'both'
      : changes > 0 ? 'edit'
        : reads > 0 ? 'read' : 'none';
  return { key, changes, reads, asksFirst: !isReadOnlyAccess(access) && askStateOf(access) === 'all' };
}
