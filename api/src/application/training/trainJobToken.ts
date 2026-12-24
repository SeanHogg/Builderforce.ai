/**
 * The notebook executor's JOB TOKEN (docs/specs/own-model.md §4, Train + Artifact upload).
 *
 * A generated Kaggle/Colab notebook runs on somebody else's GPU, so it must not carry a session.
 * It carries an opaque capability token minted for ONE job, through the shared run-token
 * machinery (`application/auth/containerRunTokens.ts`): `{ typ, xt: tenantId, rid: jobId }`,
 * 24 h, and no `sub`/`tid`, so `authMiddleware` and every session verifier refuse it.
 *
 * Its whole authority is {@link TRAIN_JOB_TOKEN_ENDPOINTS} — DENY BY DEFAULT: a method + path
 * not listed is refused, and each listed one is checked against the job the token names:
 *
 *   GET  /api/ide/training/:id/dataset          :id must be the token's job
 *   PUT  /api/ide/training/:id                  :id must be the token's job (progress / end of run)
 *   POST /api/models/artifacts                  the handler binds provenance.jobId to the token's job
 *   POST|PUT|DELETE /api/models/artifacts/uploads[/:id[/parts/:n|/complete]]
 *                                               the chunked upload: opened for the token's job, and only an
 *                                               upload that job opened can be continued (another reads as absent)
 *   POST /api/models/artifacts/:id/evals        the artifact's provenance.jobId must be the token's job
 *   POST /api/telemetry/spans                   every span must be `own_model.*` on the job's trace
 *
 * RUN STATE IS REVOCATION: the job must exist in the token's tenant, be a notebook job, and not
 * be over (completed / failed / cancelled) — once the notebook reports the end, the token is dead.
 */
import type { Env } from '../../env';
import type { Db } from '../../infrastructure/database/connection';
import { mintContainerRunToken, type ContainerRunRequest } from '../auth/containerRunTokens';
import type { ArtifactRepository } from '../modelArtifacts/artifactRepository';
import { isUuid } from '../../domain/shared/uuid';
import { isTerminalTrainingStatus, type TrainingJobRecord, type TrainingJobRepository } from './trainingJobPorts';

export const TRAIN_JOB_TOKEN_TYPE = 'own-model-train-job';

/** A free Kaggle/Colab session runs up to ~12 h; a day covers a queued start and a re-run. */
export const TRAIN_JOB_TOKEN_TTL_SECONDS = 24 * 60 * 60;

export function mintTrainJobToken(env: Env, input: { tenantId: number; jobId: string }, now?: Date): Promise<string> {
  return mintContainerRunToken(env, TRAIN_JOB_TOKEN_TYPE, { tenantId: input.tenantId, runId: input.jobId, ttlSeconds: TRAIN_JOB_TOKEN_TTL_SECONDS }, now);
}

type ScopeCheck = 'job-path' | 'job-upload' | 'job-artifact' | 'job-spans';

/** The token's endpoints — data, so the list IS the scope. Paths are anchored to the API mount. */
export const TRAIN_JOB_TOKEN_ENDPOINTS: ReadonlyArray<{ method: string; path: RegExp; check: ScopeCheck }> = [
  { method: 'GET', path: /^\/api\/ide\/training\/([^/]+)\/dataset$/, check: 'job-path' },
  { method: 'PUT', path: /^\/api\/ide\/training\/([^/]+)$/, check: 'job-path' },
  { method: 'POST', path: /^\/api\/models\/artifacts$/, check: 'job-upload' },
  // The chunked door: the use cases continue only an upload THIS job opened (findOwnedSession).
  { method: 'POST', path: /^\/api\/models\/artifacts\/uploads$/, check: 'job-upload' },
  { method: 'PUT', path: /^\/api\/models\/artifacts\/uploads\/[^/]+\/parts\/\d+$/, check: 'job-upload' },
  { method: 'POST', path: /^\/api\/models\/artifacts\/uploads\/[^/]+\/complete$/, check: 'job-upload' },
  { method: 'DELETE', path: /^\/api\/models\/artifacts\/uploads\/[^/]+$/, check: 'job-upload' },
  { method: 'POST', path: /^\/api\/models\/artifacts\/([^/]+)\/evals$/, check: 'job-artifact' },
  { method: 'POST', path: /^\/api\/telemetry\/spans$/, check: 'job-spans' },
];

export interface TrainJobScopePorts {
  jobs: Pick<TrainingJobRepository, 'findForTenant'>;
  artifacts: Pick<ArtifactRepository, 'findById'>;
}

function spansOnJobTrace(body: unknown, job: TrainingJobRecord): boolean {
  const spans = Array.isArray(body) ? body : [body];
  if (spans.length === 0 || !job.traceId) return false;
  return spans.every((span) => {
    if (!span || typeof span !== 'object') return false;
    const { kind, traceId } = span as { kind?: unknown; traceId?: unknown };
    return typeof kind === 'string' && kind.startsWith('own_model.') && traceId === job.traceId;
  });
}

/** The scope check `containerRunOrSession` runs for a train-job token; false = 403. */
export function trainJobTokenAuthorizer(portsFor: (db: Db) => TrainJobScopePorts): (req: ContainerRunRequest) => Promise<boolean> {
  return async (req) => {
    const { claims } = req;
    const endpoint = TRAIN_JOB_TOKEN_ENDPOINTS.find((e) => e.method === req.method && e.path.test(req.path));
    if (!endpoint) return false;
    const ports = portsFor(req.db);
    const job = await ports.jobs.findForTenant(claims.xt, claims.rid);
    if (!job || job.executor !== 'notebook' || isTerminalTrainingStatus(job.status)) return false;
    const captured = endpoint.path.exec(req.path)?.[1];
    switch (endpoint.check) {
      case 'job-path':
        return captured === job.id;
      case 'job-upload':
        return true;
      case 'job-artifact': {
        // A non-uuid path segment never reaches the uuid column: it names no artifact, so 403.
        const artifact = captured && isUuid(captured) ? await ports.artifacts.findById(claims.xt, captured) : null;
        return !!artifact && artifact.sourceJobId === job.id;
      }
      case 'job-spans':
        return spansOnJobTrace(await req.readJson(), job);
    }
  };
}
