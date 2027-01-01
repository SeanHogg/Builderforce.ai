/**
 * Why the SERVER does not hold a session.
 *
 * A session of a workspace is on screen before the server has it. Asked about one it does not hold, the server answers "Session not
 * found". So a read waits, and a write that belongs to the session's history (`recordOutcome`) is kept and sent once it is held
 * (`whenSessionHeld` in `lib/activeCanvasSyncStatus`).
 * "Not held" is never the same as "a draft on this device": a draft has no server behind it, and no saved access to check.
 */

/**
 * Why the server cannot be asked about a session of a workspace:
 *   - `opening`: it is being looked for, here and on the server;
 *   - `saving`: its create has not been accepted yet;
 *   - `refused`: the workspace did not take it (its plan, or a role whose sessions are not saved), so it stays on this device;
 *   - `unreadable`: it was deleted, or this person may no longer read it;
 *   - `unreachable`: it is not on this device, and could not be loaded: it is asked for again until it is;
 *   - `unopened`: this device could not open it (no storage for sessions, or its copy failed to open): only the person can try again.
 */
export type AwaitingServer = 'opening' | 'saving' | 'refused' | 'unreadable' | 'unreachable' | 'unopened';

export type ServerHold = 'held' | AwaitingServer;

/** Whether this session will not hold assigned agents (the other reasons may pass). */
export const takesNoAssignments = (awaiting: AwaitingServer | null | undefined): boolean => awaiting === 'refused' || awaiting === 'unreadable';
