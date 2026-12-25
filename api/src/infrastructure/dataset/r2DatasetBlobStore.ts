/**
 * R2 implementation of the `DatasetBlobStore` port, over the UPLOADS bucket under the IDE
 * prefix — the same keys `GET /api/ide/datasets/:id/download` has always served.
 */
import { IDE_PREFIX } from '../../application/project/projectTemplate';
import type { DatasetBlobStore } from '../../application/dataset/datasetPorts';

export class R2DatasetBlobStore implements DatasetBlobStore {
  constructor(private readonly bucket: R2Bucket) {}

  async putText(key: string, text: string, contentType: string): Promise<void> {
    await this.bucket.put(IDE_PREFIX + key, text, { httpMetadata: { contentType } });
  }

  async getText(key: string): Promise<string | null> {
    const obj = await this.bucket.get(IDE_PREFIX + key);
    return obj ? obj.text() : null;
  }

  async exists(key: string): Promise<boolean> {
    return (await this.bucket.head(IDE_PREFIX + key)) !== null;
  }
}
