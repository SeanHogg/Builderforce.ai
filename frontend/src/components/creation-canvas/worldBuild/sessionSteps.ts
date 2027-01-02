/** A step of a session as history takes it back and does it again, through the sessions' own ways. Their desk says why one was not done. */
import type { SessionArea } from '@builderforce/creation-canvas-contract';
import { redoStep, storedArea, undoStep, type ManagedSessions, type SessionStep } from '@builderforce/knowledge-graph-view';
import type { Taken } from './layoutSteps';

/** These put a session somewhere, so it can be put there again. */
const PUT_AGAIN: ReadonlySet<SessionStep['kind']> = new Set(['moved', 'resized', 'takenOff']);

/** Nobody refused it: it did not reach the workspace, or waits for what was changed on this device. */
const ASK_AGAIN: ReadonlySet<string> = new Set(['failed', 'unsent']);

/** What the desk says went wrong: a write that failed can be asked again, a refused one cannot. */
function notDone({ manage: { desk } }: ManagedSessions): Exclude<Taken, 'done'> {
  const { problem } = desk.state;
  return problem && !ASK_AGAIN.has(problem.code) ? 'over' : 'kept';
}

/** `after`: where the session was put, to do it again; null ⇒ it cannot be. `gone`: somebody took the step back elsewhere already. */
export async function takeSessionBack(sessions: ManagedSessions | null, step: SessionStep): Promise<{ after: SessionArea | null } | 'gone' | 'kept' | 'over'> {
  // The World may be without its sessions for a moment.
  if (!sessions) return 'kept';
  if (sessions.manage.desk.isTakenBack(step)) return 'gone';
  const entry = PUT_AGAIN.has(step.kind) ? sessions.list.find(({ id }) => id === step.id) : undefined;
  return await undoStep(sessions, step) ? { after: entry ? storedArea(entry) : null } : notDone(sessions);
}

/** `again`: the step it is then, which the desk tells as its last one. */
export async function putSessionAgain(sessions: ManagedSessions | null, again: SessionStep, after: SessionArea): Promise<Taken> {
  if (!sessions) return 'kept';
  return await redoStep(sessions, again, after) ? 'done' : notDone(sessions);
}
