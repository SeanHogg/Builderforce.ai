/**
 * Direct contract of the `FakeDatasetBlobs` read API: `recordClientEval` binds an
 * EvaluationRecord to the dataset manifest it reads through `deps.blobs.getText`, so the
 * fake must answer reads exactly like `R2DatasetBlobStore` — stored text on a hit, `null`
 * on a miss. A fake that cannot read fails every eval-record test with a TypeError, not an
 * assertion, which misdiagnosed this as missing production behavior.
 */
import { describe, expect, it } from 'vitest';
import { FakeDatasetBlobs } from './datasetFakes.testUtil';

describe('FakeDatasetBlobs — the read API the record binding uses', () => {
  it('getText returns the stored text, and null for a key never written', async () => {
    const blobs = new FakeDatasetBlobs();
    const key = 'datasets/3/ds-1.manifest.json';
    expect(await blobs.getText(key)).toBeNull();
    expect(await blobs.exists(key)).toBe(false);

    await blobs.putText(key, '{"version":1}', 'application/json');
    expect(await blobs.getText(key)).toBe('{"version":1}');
    expect(await blobs.exists(key)).toBe(true);
    expect(blobs.objects.get(key)).toEqual({ text: '{"version":1}', contentType: 'application/json' });
  });

  it('putText still honors failPut, and a failed put stores nothing', async () => {
    const blobs = new FakeDatasetBlobs();
    blobs.failPut = true;
    await expect(blobs.putText('k', 'v', 'text/plain')).rejects.toThrow('r2 put failed');
    expect(await blobs.getText('k')).toBeNull();
  });
});
