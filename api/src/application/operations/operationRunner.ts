import type { OperationRunResult, OperationTrigger } from '@builderforce/operations-contract';
import type { Env } from '../../env';
import type { Db } from '../../infrastructure/database/connection';

/**
 * How an operation runs ANOTHER one by key, recorded like any other run. `runOperation` hands itself to
 * every operation as this port (`OperationContext.runOperation`), so an operation never imports the runner,
 * which imports the registry that lists it.
 */
export type OperationRunner = (
  key: string,
  input: { env: Env; db: Db; trigger?: OperationTrigger; params?: { pressure?: number } },
) => Promise<Pick<OperationRunResult, 'ok' | 'summary'>>;
