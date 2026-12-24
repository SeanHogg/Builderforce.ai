/**
 * Binds the chunked-upload ports to their infrastructure for one request: the session tables,
 * R2 multipart writes on the UPLOADS bucket, the ONE registration path's ports
 * (`modelArtifactServices().store`) and the job-side rules (`storeJobArtifactDeps`), so the
 * chunked door is wired exactly like the small one.
 */
import type { Env } from '../../../env';
import type { Db } from '../../../infrastructure/database/connection';
import { R2ArtifactMultipartStore } from '../../../infrastructure/modelArtifacts/r2ArtifactMultipartStore';
import { UploadSessionDbRepository } from '../../../infrastructure/modelArtifacts/uploadSessionDbRepository';
import { storeJobArtifactDeps } from '../../training/trainingServices';
import type { ChunkedUploadDeps } from './uploadSessionPorts';

/** null when R2 is not configured (the routes answer 503). */
export function chunkedUploadServices(env: Env, db: Db): ChunkedUploadDeps | null {
  const job = storeJobArtifactDeps(env, db);
  if (!job || !env.UPLOADS) return null;
  return {
    sessions: new UploadSessionDbRepository(db),
    multipart: new R2ArtifactMultipartStore(env.UPLOADS),
    store: job.store,
    jobArtifacts: { jobs: job.jobs, datasets: job.datasets },
  };
}
