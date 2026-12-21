import { expect, it } from 'vitest';
import { runModelOutcomes } from '../../infrastructure/database/schema';
import { benchDatabase } from '../runtime/__fixtures__/benchDatabase';
import { reconcileRoutingTable } from './routingReconcile';
import { runTelemetryDatabase } from '../shared/runTelemetryDatabase';

it('regression: action and role aggregates share exclusions and scope without multiplying rows', async () => {
  const { db, env } = await benchDatabase();
  const base = { tenantId: 1, projectId: 10, actionType: 'bugfix', role: 'code', resolvedModel: 'm',
    plan: 'free', score: 1, terminalStatus: 'completed', routingSignal: true };
  await runTelemetryDatabase(db).insert(runModelOutcomes).values([
    base, { ...base, role: null }, { ...base, actionType: 'tests' }, { ...base, role: 'unknown' },
    { ...base, routingSignal: false }, { ...base, terminalStatus: 'cancelled' }, { ...base, quotaExhausted: true },
    { ...base, projectId: 11 }, { ...base, tenantId: 2, projectId: 12 },
  ]);
  for (const [scope, actions, roles] of [
    [{ kind: 'project', id: 10 }, 3, 2],
    [{ kind: 'tenant', id: 1 }, 4, 3],
    [{ kind: 'global' }, 5, 4],
  ] as const) {
    const table = await reconcileRoutingTable(env, db, scope);
    expect(table.byAction.bugfix).toMatchObject([{ model: 'm', n: actions }]);
    expect(table.byAction.tests).toMatchObject([{ model: 'm', n: 1 }]);
    expect(Object.keys(table.byRole ?? {})).toEqual(['code']);
    expect(table.byRole?.code).toMatchObject([{ model: 'm', n: roles }]);
  }
}, 180_000);
