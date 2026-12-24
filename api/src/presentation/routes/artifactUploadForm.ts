/**
 * The files of a multipart artifact upload — every `files` entry, its filename as its path.
 * ONE reader for both upload doors (`POST /api/models/artifacts` and
 * `POST /api/ide/training/:id/artifact`); validation is `storeArtifact`'s.
 */
import type { ArtifactUploadFile } from '../../application/modelArtifacts/validateArtifactFiles';

export async function artifactUploadFiles(form: FormData): Promise<ArtifactUploadFile[]> {
  const uploads = form.getAll('files').filter((v): v is File => typeof v !== 'string');
  return Promise.all(uploads.map(async (f) => ({
    path: f.name,
    bytes: new Uint8Array(await f.arrayBuffer()),
    contentType: f.type || null,
  })));
}
