import { reportCaughtError } from '../observability/caughtErrorReporter';
import { deferPastResponse } from '../shared/requestScope';
import type { ArtifactIntakeInput, ArtifactWriter, StoreArtifactDeps } from './artifactIntake';
import { intakeArtifact } from './artifactIntake';
import { artifactContentType, artifactFileKey } from './artifactLayout';
import { RegistrationRejectedError } from './artifactRegistration';
import { dropSession, sweepStaleUploads } from './chunkedUpload/abortUpload';
import { claimStaleBefore } from './chunkedUpload/chunkedUploadPolicy';
import type { UploadSessionRecord } from './chunkedUpload/uploadSessionPorts';
import { newOwnModelTraceId } from './ownModelSpanSink';
import type { ArtifactHeaderFile } from './validateArtifactFiles';

/** Direct PUTs have no multipart operation. Their session still owns every key until registration. */
export async function storeWithClaim<F extends ArtifactHeaderFile>(
  store: StoreArtifactDeps,
  input: ArtifactIntakeInput<F>,
  writer: ArtifactWriter<F>,
) {
  const uploads = store.uploads;
  if (!uploads) return intakeArtifact(store, input, writer);
  const deps = { ...uploads, store };
  const { sessions } = uploads;
  const { tenantId, format } = input;
  const artifactId = store.newId?.() ?? crypto.randomUUID();
  const id = crypto.randomUUID();
  const traceId = input.traceId?.trim() || newOwnModelTraceId();
  let session: UploadSessionRecord | undefined;
  let claimedAt: Date | null = null;
  const result = await intakeArtifact<F>({
    ...store,
    repo: {
      findById: (tenant, key) => store.repo.findById(tenant, key),
      findByPrefix: (tenant, prefix) => store.repo.findByPrefix(tenant, prefix),
      async insert(record) {
        const artifact = claimedAt && await sessions.registerArtifact(id, claimedAt, record);
        if (!artifact) throw new RegistrationRejectedError('Upload claim expired');
        return artifact;
      },
    },
  }, { ...input, id: artifactId, traceId }, {
    async write(prefix, files, _written, timing, clock) {
      const sweep = sweepStaleUploads(deps, tenantId);
      if (!deferPastResponse(sweep)) await sweep;
      const now = new Date();
      session = {
        id, tenantId, artifactId, format, traceId, createdAt: now, completingAt: null,
        // Job deletion cascades to resumable uploads. Keep provenance only on the artifact.
        jobId: null, createdBy: input.createdBy ?? null,
        architecture: input.architecture ?? null, license: input.license ?? null,
        adapterOf: input.adapterOf ?? null, base: input.base ?? null,
        files: files.map((file) => ({
          path: file.path, bytes: file.size, key: artifactFileKey(prefix, file.path),
          contentType: artifactContentType(file.contentType), multipartUploadId: '',
        })),
      };
      await sessions.insert(session);
      claimedAt = await sessions.claimComplete(tenantId, id, claimStaleBefore(now), now);
      if (!claimedAt) throw new Error('Upload claim unavailable');
      // Only dropSession may remove these keys, after it wins against any outstanding registration.
      return writer.write(prefix, files, [], timing, clock);
    },
  });
  if (!result.ok && session && claimedAt) {
    try {
      await dropSession(deps, session, claimedAt);
    } catch (error) {
      reportCaughtError(error, { source: 'modelArtifacts.smallUpload', operation: 'dropSession', context: { tenantId } });
    }
  }
  return result;
}
