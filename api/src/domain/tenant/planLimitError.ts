/**
 * The typed plan-limit refusal: a {@link StatusError} that answers **402** with the
 * `upgradeRequired` envelope (`paymentRequired.ts`) plus the numbers that were refused.
 *
 * Thrown from a writer (an application-layer guard) and rendered by the global
 * `errorHandler` / `failResponse` through `errorResponseBody`, which copies `fields`
 * onto the body. A route never builds this answer by hand.
 */
import { StatusError } from '../shared/errors';
import type { TenantPlan } from '../shared/types';

/** The refusal codes a {@link PlanLimitError} may carry. */
export type PlanLimitCode = 'storage_cap_reached';

export class PlanLimitError extends StatusError<402> {
  readonly code: PlanLimitCode;
  constructor(code: PlanLimitCode, message: string, fields: Readonly<Record<string, unknown>>) {
    super(message, 402, { fields: { code, upgradeRequired: true, ...fields } });
    this.name = 'PlanLimitError';
    this.code = code;
  }
}

/** The body of a `storage_cap_reached` refusal. */
export interface StorageCapReachedFields {
  usedBytes: number;
  capBytes: number;
  plan: TenantPlan | string;
}

/** 402 `storage_cap_reached`: the workspace's stored data is at or over its plan allowance. */
export function storageCapReachedError(fields: StorageCapReachedFields): PlanLimitError {
  return new PlanLimitError(
    'storage_cap_reached',
    'Storage limit reached: free up space or upgrade your plan to keep adding data.',
    { usedBytes: fields.usedBytes, capBytes: fields.capBytes, plan: fields.plan },
  );
}
