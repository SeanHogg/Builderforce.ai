/**
 * The tab's host of a session-agent run: the shared one (`agent-workforce/session-run`, which a scheduled container run uses
 * too), with this app's fault reporting.
 *
 * Loaded on demand (`sessionAgentHost.ts`): the page pays for the kernel when an agent runs.
 */
import { hostSessionRun, type HostedRun, type SessionRunHostDeps } from '@builderforce/agent-workforce/session-run';
import { recordedFailure } from '@/lib/reportError';

export type { HostedRun };
export type HostedRunDeps = Omit<SessionRunHostDeps, 'onFault'>;

export const runAgentInRuntime = (deps: HostedRunDeps): HostedRun =>
  hostSessionRun({ ...deps, onFault: (what, error) => recordedFailure(what, undefined)(error) });
