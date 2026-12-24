/**
 * The HTTP side of the IDE dataset routes, shared by `ideRoutes.ts` (list/get/import/generate)
 * and `ideDatasetBuildRoutes.ts` (`POST /datasets/build`): the dataset services bound to one
 * request and the status a build failure answers with. The wire view a dataset is served as
 * is read through `application/dataset/datasetView.ts`; no route selects from the table.
 */
import type { Context } from 'hono';
import type { HonoEnv } from '../../env';
import { buildDatasetDeps } from '../../application/dataset/datasetServices';
import type { BuildDatasetDeps, BuildDatasetFailureCode } from '../../application/dataset/buildDataset';
import { getClientIp, getUserAgent } from '../middleware/requestClaims';

type RequestDb = Parameters<typeof buildDatasetDeps>[1];

/** The dataset services for this request; null when R2 is not configured. */
export function datasetServicesFor(c: Context<HonoEnv>, db: RequestDb): BuildDatasetDeps | null {
  let executionCtx: ExecutionContext | undefined;
  try {
    executionCtx = c.executionCtx;
  } catch {
    // Hono throws when there is no ExecutionContext (unit tests): the trace write then floats.
    executionCtx = undefined;
  }
  return buildDatasetDeps(c.env, db, {
    executionCtx,
    userId: (c.get('userId') as string | undefined) ?? null,
    requestIp: getClientIp(c),
    origin: c.req.header('Origin') ?? null,
    userAgent: getUserAgent(c),
  });
}

/** A refusal the caller can fix is a 4xx; a storage fault is a 500; a gateway failure a 502. */
export function buildFailureStatus(code: BuildDatasetFailureCode): 400 | 500 | 502 {
  if (code === 'storage_failed') return 500;
  if (code === 'source_failed') return 502;
  return 400;
}
