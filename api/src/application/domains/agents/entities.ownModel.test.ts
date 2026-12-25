import { describe, expect, it } from 'vitest';
import { findEntity } from '../entityCatalog';

describe('own-model tables in the agents seat', () => {
  it('regression: model_artifacts, model_evals and the chunked-upload tables are catalogued, read-only', () => {
    for (const name of ['model_artifacts', 'model_evals', 'model_artifact_uploads', 'model_artifact_upload_parts']) {
      const def = findEntity('agents', name);
      expect(def, `${name} is not catalogued`).not.toBeNull();
      expect(def!.writable, `${name} is generically writable`).toBe(false);
    }
  });

  it('regression: the tenant-less upload parts (a file\'s first bytes) are never browsable', () => {
    expect(findEntity('agents', 'model_artifact_upload_parts')!.readable).toBe(false);
    expect(findEntity('agents', 'model_artifacts')!.readable).toBe(true);
  });
});
