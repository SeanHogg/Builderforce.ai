/**
 * mergeGrantShipPolicy — the ship policy a cloud run carries: the project's, or — when a person
 * granted the execution a merge (PRD 48 §4.6) — the granted one.
 */
import type { ShipPolicy } from '@builderforce/agent-tools/run-guards';
import type { Env } from '../../env';
import type { Db } from '../../infrastructure/database/connection';
import { reportCaughtError } from '../observability/caughtErrorReporter';
import { getCloudShipPolicy } from '../manager/managerPolicyStore';
import { loadMergeGrant } from './mergeGrantStore';

/** A granted run's ship policy: the platform merges its PR on green, by a person's authority. */
export function grantedShipPolicy(base: ShipPolicy): ShipPolicy {
  return { ...base, mode: 'pull_request', merge: 'on_green', source: 'person_grant' };
}

/**
 * THE cloud run's ship policy: the project's (`getCloudShipPolicy`), or — when a person granted
 * this execution a merge — {@link grantedShipPolicy}. A failed grant read is reported and the
 * project's policy stands (the sweep, which reads the grant itself, is unaffected).
 */
export async function cloudRunShipPolicy(
  db: Db, tenantId: number, projectId: number, executionId: number, env?: Env,
): Promise<ShipPolicy> {
  const [base, grant] = await Promise.all([
    getCloudShipPolicy(db, tenantId, projectId, env),
    loadMergeGrant(db, tenantId, executionId).catch((error) => {
      reportCaughtError(error, { source: 'application/runtime/mergeGrantShipPolicy.ts', operation: 'cloudRunShipPolicy', context: { tenantId, executionId } });
      return null;
    }),
  ]);
  return grant && !grant.consumedAt && !grant.voidedAt ? grantedShipPolicy(base) : base;
}
