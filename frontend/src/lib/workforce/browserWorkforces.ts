/**
 * The workforces THIS TAB runs, by project: a manifest's agents (`agents`, `capabilities.workforce`) provisioned
 * inside the project's browser run (`RunSession.workforceHost`) — the web Studio's `/launch`. One per project, bound
 * to the run it was launched in: when that run stops, its workforce stops with it.
 *
 * Launched by a person (the preview's Agents view) or by an agent (`runtime.workforce_launch`, `workforceTools.ts`);
 * either way the Agent World (`components/workforce/AgentWorldView`) shows it, and only a person approves what it
 * asks to do. The workforce itself — gates, spend cap, checkpoints, the relay transport — is
 * `@builderforce/agent-workforce/browser`, shared with the VS Code launcher; nothing here restates it.
 */
import type { GrantGate, Workforce, WorkforceOrg } from '@builderforce/agent-workforce';
import { recordedFailure } from '@/lib/reportError';
import type { RunSession } from '@/lib/runTarget/runTarget';

export interface LaunchedWorkforce {
  projectId: string;
  session: RunSession;
  org: WorkforceOrg;
  workforce: Workforce;
  /** The grant review's gate (AVR-16): present while the workforce was launched to wait for a person's Accept. */
  grants?: GrantGate;
  /** Stops following the run's manifest (set while the run's manifest is watched). */
  unwatch?: () => void;
}

export type WorkforceLaunch =
  | { ok: true; launched: LaunchedWorkforce; already: boolean }
  /** `not-declared`: the run's manifest has no agents (or the run cannot host them). `no-model`: agents but no `ai` resource. */
  | { ok: false; code: 'not-declared' | 'no-model' };

const launched = new Map<string, LaunchedWorkforce>();
const launching = new Map<string, Promise<WorkforceLaunch>>();
/** A project's workforce that is stopping: its final checkpoint save is still in flight. A relaunch waits for it, or it would recover an older checkpoint and then be overwritten by the predecessor's last save (charges lost). */
const stopping = new Map<string, Promise<void>>();
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((listener) => listener());

/** The workforce launched for a project in this tab, if any. */
export function workforceFor(projectId: string): LaunchedWorkforce | undefined {
  return launched.get(projectId);
}

/** Every workforce launched in this tab. */
export function launchedWorkforces(): LaunchedWorkforce[] {
  return [...launched.values()];
}

/** Hear every launch and stop. Returns the unsubscribe. */
export function subscribeWorkforces(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Whether a run can host its app's agents (its manifest declares some). */
export function runDeclaresAgents(session: RunSession | null | undefined): boolean {
  return typeof session?.workforceHost === 'function';
}

/** A run with no services (an agents-only app) is stopped only when its session says so. */
export const runStopped = (session: RunSession): boolean => {
  if (session.stopped?.()) return true;
  const services = session.services();
  return services.length > 0 && services.every((service) => service.state === 'stopped');
};

/** Stop a project's workforce (cancel its work, decline what waits) and forget it. */
export async function stopWorkforce(projectId: string, reason: string): Promise<boolean> {
  const held = launched.get(projectId);
  if (!held) return false;
  launched.delete(projectId);
  held.unwatch?.();
  notify();
  const stop = held.workforce.stop(reason);
  const finished: Promise<void> = stop.then(() => undefined, () => undefined).finally(() => {
    if (stopping.get(projectId) === finished) stopping.delete(projectId);
  });
  stopping.set(projectId, finished);
  await stop;
  return true;
}

async function launch(projectId: string, session: RunSession): Promise<WorkforceLaunch> {
  if (!session.workforceHost) return { ok: false, code: 'not-declared' };
  const ports = await session.workforceHost();
  const { startBrowserWorkforce, pageFetchSource, createManifestFollower } = await import('@builderforce/agent-workforce/browser');
  // Subscribed BEFORE the workforce starts (a budget edited while it starts, or while it waits on its grants, is kept and
  // applied once it is up), and a slow read of an older save never overwrites a newer one (`manifestFollower.ts`).
  const follower = createManifestFollower(recordedFailure('Applying the edited workforce budget', undefined));
  const unwatch = session.watchManifest?.(follower, recordedFailure('Reading the edited manifest', undefined));
  let started: Awaited<ReturnType<typeof startBrowserWorkforce>>;
  try {
    started = await startBrowserWorkforce({
      ...ports,
      // Live sources (Hacker News): the page's CSP allows https, so the Studio reads the manifest's declared hosts itself.
      fetchSource: ports.fetchSource ?? pageFetchSource(ports.manifest),
      report: (kind, subject, text) => {
        // A failed run (subject `agent:<id>`) is in the world's feed already; what is recorded here is the host's own trouble:
        // a store that cannot open, and a workforce that failed to start after the person accepted it.
        if (kind === 'diagnostics' || !subject.startsWith('agent:')) recordedFailure(`Workforce ${subject}`, undefined)(new Error(text));
      },
    });
  } catch (error) {
    unwatch?.();
    throw error;
  }
  if (!started.ok) {
    unwatch?.();
    return { ok: false, code: started.code === 'no-model' ? 'no-model' : 'not-declared' };
  }
  const entry: LaunchedWorkforce = { projectId, session, org: started.org, workforce: started.workforce, ...(started.grants ? { grants: started.grants } : {}) };
  launched.set(projectId, entry);
  // The baseline is what the workforce was BUILT with; an edit that arrived while it started is applied now.
  follower.attach(started.workforce, started.org.budget);
  if (unwatch) entry.unwatch = unwatch;
  // The workforce lives in its run: when the run stops (a new start, the editor taking the runtime), it stops too.
  const off = session.onState(() => {
    if (launched.get(projectId) !== entry || !runStopped(session)) return;
    off();
    unwatch?.();
    void stopWorkforce(projectId, 'The app stopped.').catch(recordedFailure('Stopping the workforce', false));
  });
  notify();
  return { ok: true, launched: entry, already: false };
}

/**
 * Launch the app's workforce in its run — or report the one already launched there (idempotent). A workforce still
 * bound to an earlier run of the project is stopped first. Nothing runs until someone gives it work.
 */
export async function launchWorkforce(projectId: string, session: RunSession): Promise<WorkforceLaunch> {
  const held = launched.get(projectId);
  if (held?.session === session) return { ok: true, launched: held, already: true };
  const pending = launching.get(projectId);
  if (pending) return pending;
  const started = (async () => {
    if (held) await stopWorkforce(projectId, 'The app was started again.');
    // A predecessor stopped elsewhere (its run ended) may still be saving: its last state lands before this launch reads the checkpoint.
    await stopping.get(projectId);
    return launch(projectId, session);
  })().finally(() => launching.delete(projectId));
  launching.set(projectId, started);
  return started;
}
