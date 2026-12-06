/**
 * The usage row a finished clip bills as: the clip's REAL vendor cost and no tokens
 * (`credits/mediaUsage`).
 */
import type { RecordUsageRow } from '../usageLedger';
import { videoUsageFields } from '../../credits/mediaUsage';
import type { MediaJobState } from './mediaJob';

export function clipUsageRow(job: MediaJobState, model: string, seconds: number): RecordUsageRow {
  return {
    tenantId: job.tenantId,
    userId: job.userId,
    llmProduct: job.product,
    model,
    ...videoUsageFields(model, seconds),
    useCase: job.useCase,
    metadata: { mediaJobId: job.id, videoSeconds: seconds },
    surface: 'web',
  };
}
