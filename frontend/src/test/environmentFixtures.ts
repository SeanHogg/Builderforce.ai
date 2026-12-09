/**
 * Test fixtures: a small application (db → migrate → api → web) projected the way the runtime's snapshots are,
 * so the environment tests read real `EnvironmentView`s rather than hand-built look-alikes.
 */
import {
  projectEnvironment,
  type EnvironmentSnapshot,
  type EnvironmentView,
  type ServiceStateInput,
} from '@seanhogg/builderforce-webcontainers-core/app/view';

export const FIXTURE_SPEC = {
  projectId: '7',
  services: [
    { id: 'db', type: 'database', runtime: 'pglite', port: 5432, database: { engine: 'postgres' } },
    { id: 'migrate', type: 'application', runtime: 'node', command: 'node', dependsOn: ['db'], readiness: { kind: 'exit-zero' } },
    { id: 'api', type: 'application', runtime: 'node', command: 'node', port: 8787, dependsOn: ['db', 'migrate'] },
    { id: 'web', type: 'application', runtime: 'node', role: 'frontend', command: 'node', port: 5173, dependsOn: ['api'] },
  ],
} as unknown as EnvironmentSnapshot['spec'];

export function fixtureView(
  states: readonly Partial<ServiceStateInput>[] = [],
  overrides: Partial<EnvironmentSnapshot> = {},
): EnvironmentView {
  return projectEnvironment({
    id: 'app:7',
    name: null,
    environment: 'development',
    tier: 'non-production',
    spec: FIXTURE_SPEC,
    services: states as ServiceStateInput[],
    updatedAt: 1_700_000_000_000,
    ...overrides,
  }, { ordering: 'given' });
}

/** Everything up: `db`, `api` and `web` serving, `migrate` (a one-off task) finished with exit 0. */
export const RUNNING_STATES: ServiceStateInput[] = [
  { id: 'db', state: 'running', restarts: 0, port: 5432 },
  { id: 'migrate', state: 'stopped', restarts: 0, exitCode: 0 },
  { id: 'api', state: 'running', restarts: 1, port: 8787 },
  { id: 'web', state: 'running', restarts: 0, port: 5173, url: 'https://web.preview.test' },
];
