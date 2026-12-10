/**
 * The browser run's SCHEDULE: every cron trigger of the environment's manifest — its `jobs` and its agents'
 * `triggers.cron` — fired by the runtime's ONE manifest scheduler (`createManifestScheduler`) under the application's
 * schedule lock (`browserScheduleHost`: a Web Lock per project and environment, cursors in `localStorage`). A job runs
 * through `createJobRunner` inside its service's filesystem, environment, identity and port policy; an agent fire is the
 * workforce's (`bind({ agent: runtime.fireAgentTrigger })`), skipped while nothing is bound.
 */
import type { PreviewRuntime } from '@seanhogg/builderforce-webcontainers';
import {
  browserScheduleHost, createJobRunner, createManifestScheduler, jobsIssue,
  type AppManifest, type ApplicationSpec, type RuntimeProvider, type ScheduleTargets,
} from '@seanhogg/builderforce-webcontainers/app';
import { recordedFailure } from '@/lib/reportError';

export type BrowserJobs = NonNullable<AppManifest['jobs']>;
/** The manifest's agents, as the schedule reads them (their `triggers.cron`). */
export type BrowserScheduledAgents = NonNullable<AppManifest['agents']>;

export function browserJobIssue(jobs: BrowserJobs, spec: ApplicationSpec): string | undefined {
  return jobsIssue(jobs, spec);
}

export interface BrowserSchedule {
  /** The run's providers with the Node provider wrapped, so a job runs in its service once that service started. */
  providers(providers: readonly RuntimeProvider[]): RuntimeProvider[];
  /** Bind what an agent fire does (the workforce's `fireAgentTrigger`); returns the unbind. */
  bind(targets: Pick<ScheduleTargets, 'agent'>): () => void;
  /** Arm the timers (they fire while this tab holds the schedule lock). */
  start(): void;
  dispose(): Promise<void>;
}

/** Hold one schedule lock per project and environment. All job processes inherit the target service's grants. */
export async function prepareBrowserSchedule(
  projectId: string,
  environment: string,
  manifest: { jobs?: BrowserJobs; agents?: BrowserScheduledAgents },
  runtime: PreviewRuntime,
): Promise<BrowserSchedule> {
  const scope = JSON.stringify([projectId, environment]);
  const host = await browserScheduleHost({
    scope,
    onError: (error, trigger) => recordedFailure('Running scheduled ' + trigger.id, undefined)(error),
  });
  const runner = createJobRunner(runtime);
  let scheduler: ReturnType<typeof createManifestScheduler>;
  try {
    scheduler = createManifestScheduler({
      manifest: { ...(manifest.jobs ? { jobs: manifest.jobs } : {}), ...(manifest.agents ? { agents: manifest.agents } : {}) },
      host,
      scope,
      targets: { job: (name, job, at, signal) => runner.run(name, job, at, signal) },
    });
    const invalid = scheduler.invalid[0];
    if (invalid) throw Error(invalid.trigger.id + ': ' + invalid.reason);
  } catch (error) {
    runner.dispose();
    await host.release();
    throw error;
  }
  let disposed = false;
  return {
    providers: (providers) => runner.wrap(providers),
    bind: (targets) => scheduler.bind(targets),
    start() { if (!disposed) scheduler.start(); },
    async dispose() {
      if (disposed) return;
      disposed = true;
      scheduler.stop();
      runner.dispose();
      await host.release();
    },
  };
}
