/**
 * The EnvironmentRegistry port — every live environment of the signed-in user in this workspace.
 *
 * A browser run lives only in the tab that started it, so the registry is a read over the runs this tab holds
 * (`activeRun`): no server table, nothing persisted. The preview surface publishes a run when it starts one and
 * withdraws it when it lets go; this lists what is published and still running, and `subscribe` tells a listener
 * about a run that appeared or went AND about any service state change inside one, so a panel redraws from
 * runtime events without a reload.
 */
import { activeRuns, subscribeActiveRuns, type ActiveRun } from './activeRun';
import type { RunSession } from './runTarget';

export interface LiveEnvironment {
  /** Stable per run: the project the run belongs to. */
  key: string;
  projectId: string;
  session: RunSession;
}

export interface EnvironmentRegistry {
  /** Every run that was published and has not stopped. */
  list(): LiveEnvironment[];
  /** Hear a run appearing or leaving, and any state change inside a listed run. Returns the unsubscribe. */
  subscribe(listener: () => void): () => void;
}

function toLive(run: ActiveRun): LiveEnvironment {
  return { key: run.projectId, projectId: run.projectId, session: run.session };
}

export const environmentRegistry: EnvironmentRegistry = {
  list: () => activeRuns().filter((run) => !run.session.stopped?.()).map(toLive),
  subscribe(listener) {
    let offSessions: Array<() => void> = [];
    const wire = () => {
      offSessions.forEach((off) => off());
      offSessions = environmentRegistry.list().map((env) => env.session.onState(listener));
    };
    wire();
    const offRuns = subscribeActiveRuns(() => { wire(); listener(); });
    return () => {
      offRuns();
      offSessions.forEach((off) => off());
      offSessions = [];
    };
  },
};
