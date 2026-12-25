/** The warning a tenant's model list (`listTenantModels`, llm/tenantModelService.ts) gives when its row cap left models out. */
import type { Db } from '../../infrastructure/database/connection';
import { countTenantModels } from '../../infrastructure/modelArtifacts/tenantModelCount';
import { reportCaughtError, reportedFallback } from '../observability/caughtErrorReporter';

/** The list that was cut is the source a report names, not this file. */
const LIST = { source: 'llm/tenantModelService.ts', operation: 'listLimit' };

/**
 * Report a list that left models out. Asked only when the list came back full: a tenant with exactly
 * as many models as the cap lost none. A failed count is reported too and never fails the list.
 */
export async function reportTenantModelListCut(db: Db, tenantId: number, kept: number): Promise<void> {
  const total = await countTenantModels(db, tenantId).catch(reportedFallback(null, { ...LIST, context: { tenantId, kept } }));
  if (total === null || total <= kept) return;
  reportCaughtError(new Error(`tenant ${tenantId} has more models than one list answers; the ones updated longest ago are not listed`), {
    ...LIST,
    context: { tenantId, kept, total },
    level: 'warning',
  });
}
