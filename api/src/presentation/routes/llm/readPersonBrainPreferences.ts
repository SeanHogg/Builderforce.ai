/**
 * The ONE request-side read of a PERSON's account Brain preferences for a gateway request
 * (`requestFundingOrder`, `requestByoRotation`). A failed read never fails the completion: it is
 * reported (with the calling `source` and `op`) and answers `undefined`, so the caller falls to
 * its documented default. A caller with no person behind it has no preference and reads nothing.
 */
import { reportCaughtError } from '../../../application/observability/caughtErrorReporter';
import { requestDb, type RequestDbContext } from '../../../application/shared/dbHandle';
import { getAccountBrainPreferences, type AccountBrainPreferences } from '../../../application/brain/accountBrainPreferences';
import type { UserId } from '../../../domain/shared/types';
import type { TenantAccess } from './access';

export async function readPersonBrainPreferences(
  c: RequestDbContext,
  access: Pick<TenantAccess, 'tenantId' | 'userId'>,
  source: string,
  op: string,
): Promise<AccountBrainPreferences | undefined> {
  const userId = access.userId;
  if (!userId) return undefined;
  // Inside the promise chain, so even a db handle that fails to build is a caught read.
  return Promise.resolve()
    .then(() => getAccountBrainPreferences(c.env, requestDb(c), access.tenantId, userId as UserId))
    .catch((error: unknown) => {
      reportCaughtError(error, { source, operation: op });
      return undefined;
    });
}
