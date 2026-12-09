import { activeRunFor } from './activeRun';

/**
 * The runs THIS TAB can restart (or stop), by project. The owner of a run's lifetime (the workspace application,
 * `components/builder/workspaceApplication.ts`) registers while it holds a run and withdraws when it lets go. A tool
 * that changed what the run was started from (an agent team added to the manifest: a run's workforce host exists only
 * when its manifest declared agents at start) asks here instead of reaching into a surface.
 */

export interface RestartableRun {
  /** Stop the run and start it again; resolves whether it is running again. */
  restart(): Promise<boolean>;
  /** The project's manifest files as they are NOW (what a restart would read), path → content. */
  manifestFiles(): Promise<Record<string, string>>;
  /** Stop the run (the web `/launch stop`). Optional: an owner that cannot stop it is left running. */
  stop?(): Promise<void>;
}

export type RunRestartOutcome = 'restarted' | 'not-running' | 'failed';

const runs = new Map<string, RestartableRun>();

/** Offer a project's run for restart. Returns the withdrawal (a no-op once another owner took the project). */
export function registerRunRestart(projectId: string, run: RestartableRun): () => void {
  runs.set(projectId, run);
  return () => {
    if (runs.get(projectId) === run) runs.delete(projectId);
  };
}

/** The project's restartable run in this tab, if one is held. */
export function restartableRunFor(projectId: string): RestartableRun | undefined {
  return runs.get(projectId);
}

/** Restart the project's run in this tab so it reads the manifest's agents. */
export async function restartRunForAgents(projectId: string): Promise<RunRestartOutcome> {
  const run = runs.get(projectId);
  if (!run) return 'not-running';
  try {
    return (await run.restart()) ? 'restarted' : 'failed';
  } catch {
    return 'failed';
  }
}

/**
 * Restart the project's run after its manifest CHANGED (an agent team or a starter kit written): a run this tab holds
 * but cannot restart (a preview panel's) is `failed` — the person restarts it — not `not-running`.
 */
export async function restartChangedRun(projectId: string): Promise<RunRestartOutcome> {
  const outcome = await restartRunForAgents(projectId);
  return outcome === 'not-running' && activeRunFor(projectId) ? 'failed' : outcome;
}

/** Stop the project's run in this tab; resolves whether there was one to stop. */
export async function stopRestartableRun(projectId: string): Promise<boolean> {
  const run = runs.get(projectId);
  if (!run?.stop) return false;
  await run.stop();
  return true;
}
