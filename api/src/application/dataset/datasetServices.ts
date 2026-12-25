/**
 * Binds the dataset ports to their infrastructure for one request: the `ide_datasets`
 * repository, the R2 blob store (UPLOADS, IDE prefix), the span sink, and the three source
 * ports — the cached knowledge list reads, the cached SFT export and the gateway generator.
 * The ONE place the dataset routes (ideRoutes import/generate, `POST /datasets/build`) and the
 * eval use case get them from.
 */
import type { Env } from '../../env';
import type { Db } from '../../infrastructure/database/connection';
import { IdeDatasetDbRepository } from '../../infrastructure/dataset/ideDatasetDbRepository';
import { R2DatasetBlobStore } from '../../infrastructure/dataset/r2DatasetBlobStore';
import { OwnModelSpanDbSink } from '../../infrastructure/modelArtifacts/ownModelSpanDbSink';
import { knowledgePortsFor } from '../knowledge/knowledgeComposition';
import { listKnowledgeFactsOfRoots, listKnowledgeScopes } from '../knowledge/listKnowledge';
import { buildSftDataset } from './trainingDataset';
import type { BuildDatasetDeps } from './buildDataset';
import type { DatasetSplitDeps } from './datasetSplit';
import { DatasetSplitCache } from './datasetSplitCache';
import type { DatasetSourcePorts } from './sources/datasetSource';
import { gatewayExampleGenerator, type GenerationRequestContext } from './sources/generateSource';

const NO_REQUEST: GenerationRequestContext = { executionCtx: undefined, userId: null, requestIp: null, origin: null, userAgent: null };

export function datasetSourcePorts(env: Env, db: Db, request: GenerationRequestContext = NO_REQUEST): DatasetSourcePorts {
  return {
    knowledge: {
      scopes: async (tenantId, projectId) => listKnowledgeScopes(knowledgePortsFor(env, db, tenantId, projectId).graph),
      facts: async (tenantId, projectId, rootIds) => listKnowledgeFactsOfRoots(knowledgePortsFor(env, db, tenantId, projectId).graph, rootIds),
    },
    runTraces: { sft: (tenantId, filter) => buildSftDataset(env, db, tenantId, filter) },
    generator: gatewayExampleGenerator(env, request),
  };
}

/** ONE per isolate: every request reads the same UPLOADS bucket. */
const isolateSplits = new DatasetSplitCache();

/** The split reader eval uses; null when R2 is not configured. */
export function datasetSplitDeps(env: Env, db: Db): DatasetSplitDeps | null {
  if (!env.UPLOADS) return null;
  return { datasets: new IdeDatasetDbRepository(db), blobs: new R2DatasetBlobStore(env.UPLOADS), splits: isolateSplits };
}

/** null when R2 is not configured (the routes answer 503). */
export function buildDatasetDeps(env: Env, db: Db, request: GenerationRequestContext = NO_REQUEST): BuildDatasetDeps | null {
  if (!env.UPLOADS) return null;
  return {
    datasets: new IdeDatasetDbRepository(db),
    blobs: new R2DatasetBlobStore(env.UPLOADS),
    sources: datasetSourcePorts(env, db, request),
    spans: new OwnModelSpanDbSink(db),
  };
}
