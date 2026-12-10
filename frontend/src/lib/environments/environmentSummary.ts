/**
 * One live environment as the list shows it: name, environment, tier, where it runs and the state of each service.
 * A browser run has an `EnvironmentView` (`session.environment()`); a container preview has none, so its summary is
 * read off `session.services()` and cannot be managed from here.
 */
import type { EnvironmentView } from '@seanhogg/builderforce-webcontainers-core/app/view';
import type { LiveEnvironment } from '@/lib/runTarget/environmentRegistry';
import type { RunSessionTargetId } from '@/lib/runTarget/runTarget';
import { serviceStateOfRun } from '@/lib/runTarget/serviceStateMap';
import { anyActive, displayState, failedCount, isUp, type ServiceDisplayState } from './serviceDisplay';

export interface EnvironmentSummary {
  key: string;
  projectId: string;
  target: RunSessionTargetId;
  name: string | null;
  environment: string | null;
  tier: EnvironmentView['tier'];
  services: Array<{ id: string; state: ServiceDisplayState }>;
  /** The session can start and stop services: it projects an environment. */
  managed: boolean;
}

export function summarizeEnvironment(live: LiveEnvironment): EnvironmentSummary {
  const { session } = live;
  const view = session.environment?.();
  const base = { key: live.key, projectId: live.projectId, target: session.targetId };
  if (view) {
    return {
      ...base,
      name: view.name,
      environment: view.environment,
      tier: view.tier,
      services: view.services.map((service) => ({ id: service.id, state: displayState(service) })),
      managed: session.stopService !== undefined && session.startService !== undefined,
    };
  }
  return {
    ...base,
    name: null,
    environment: null,
    tier: null,
    // Through the same lifecycle → display rules as a projected service: one mapping, `SERVICE_STATE`.
    services: session.services().map((service) => ({
      id: service.id,
      state: displayState({ state: serviceStateOfRun(service.state), finished: false, waitingOn: [] }),
    })),
    managed: false,
  };
}

export interface EnvironmentTotals {
  running: number;
  servicesUp: number;
  servicesFailed: number;
}

/** The list's KPI strip: environments running, services up, services failed — across every listed environment. */
export function environmentTotals(summaries: readonly EnvironmentSummary[]): EnvironmentTotals {
  const states = summaries.flatMap((summary) => summary.services.map((service) => service.state));
  return {
    running: summaries.filter((summary) => anyActive(summary.services.map((service) => service.state))).length,
    servicesUp: states.filter(isUp).length,
    servicesFailed: failedCount(states),
  };
}
