/**
 * The files of a multipart artifact upload — every `files` entry, its filename as its path.
 * ONE reader for both upload doors (`POST /api/models/artifacts` and
 * `POST /api/ide/training/:id/artifact`); validation is `storeArtifact`'s.
 */
import type { Context } from 'hono';
import type { HonoEnv } from '../../env';
import { reportCaughtError } from '../../application/observability/caughtErrorReporter';
import type { ArtifactUploadFile } from '../../application/modelArtifacts/validateArtifactFiles';

export async function readArtifactForm(c: Context<HonoEnv>): Promise<FormData | null> {
  try {
    return await c.req.formData();
  } catch (error) {
    reportCaughtError(error, { source: 'artifactUploadForm', operation: 'parse', level: 'warning' });
    return null;
  }
}

export async function artifactUploadFiles(form: FormData): Promise<ArtifactUploadFile[]> {
  // Workers compatibility dates differ on whether FormData.getAll includes File.
  const entries: (string | File)[] = form.getAll('files');
  const uploads = entries.filter((value): value is File => typeof value !== 'string');
  return Promise.all(uploads.map(async (f) => ({
    path: f.name,
    bytes: new Uint8Array(await f.arrayBuffer()),
    contentType: f.type || null,
  })));
}
