import { describe, expect, it } from 'vitest';
import { trainingJobArtifactLabel, trainingJobArtifactRef } from './trainingJobArtifact';

describe('trainingJobArtifactRef', () => {
  it('regression: a job with a stored artifact sends artifact_id and never the legacy key', () => {
    expect(trainingJobArtifactRef({ output_artifact_id: 'art-1', r2_artifact_key: 'models/7/art-1' })).toEqual({ artifact_id: 'art-1' });
  });

  it('an old row with no artifact keeps the legacy r2_artifact_key', () => {
    expect(trainingJobArtifactRef({ output_artifact_id: null, r2_artifact_key: 'ide/adapter.bin' })).toEqual({ r2_artifact_key: 'ide/adapter.bin' });
  });

  it('no job, or a job with no output, sends neither', () => {
    expect(trainingJobArtifactRef(undefined)).toEqual({});
    expect(trainingJobArtifactRef({})).toEqual({});
  });
});

describe('trainingJobArtifactLabel', () => {
  it('prefers the artifact id, falls back to the legacy key', () => {
    expect(trainingJobArtifactLabel({ output_artifact_id: 'art-1', r2_artifact_key: 'k' })).toBe('art-1');
    expect(trainingJobArtifactLabel({ r2_artifact_key: 'k' })).toBe('k');
    expect(trainingJobArtifactLabel(undefined)).toBeUndefined();
  });
});
