/**
 * R2 implementation of the `ArtifactBlobStore` port, over the UPLOADS bucket the Evermind
 * runtime already reads (so an Evermind artifact's prefix is directly its runtime ref).
 */
import type { ArtifactBlob, ArtifactBlobStore } from '../../application/modelArtifacts/artifactRepository';

/** R2's bulk delete takes at most this many keys per call. */
const R2_DELETE_BATCH = 1000;

export class R2ArtifactBlobStore implements ArtifactBlobStore {
  constructor(private readonly bucket: R2Bucket) {}

  async put(key: string, bytes: Uint8Array, contentType: string): Promise<void> {
    await this.bucket.put(key, bytes, { httpMetadata: { contentType } });
  }

  async get(key: string): Promise<ArtifactBlob | null> {
    const obj = await this.bucket.get(key);
    if (!obj) return null;
    return { body: obj.body, size: obj.size, contentType: obj.httpMetadata?.contentType ?? null };
  }

  async delete(keys: readonly string[]): Promise<void> {
    for (let i = 0; i < keys.length; i += R2_DELETE_BATCH) {
      await this.bucket.delete(keys.slice(i, i + R2_DELETE_BATCH));
    }
  }
}
