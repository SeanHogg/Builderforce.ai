import { describe, expect, it } from 'vitest';
import { inferenceModeWithMamba } from './agentModelSource';

const source = (over: Partial<{ artifactFormat: string | null; r2ArtifactKey: string | null }>) =>
  ({ projectId: 1, artifactFormat: null, r2ArtifactKey: null, ...over });

describe('inferenceModeWithMamba — THE label rule once an agent carries a Mamba state', () => {
  it('regression: an agent registered by artifact id (no raw key) with a LoRA artifact is hybrid', () => {
    expect(inferenceModeWithMamba(source({ artifactFormat: 'lora-adapter' }))).toBe('hybrid');
  });

  it('a registered non-adapter artifact is base, even beside a legacy key', () => {
    expect(inferenceModeWithMamba(source({ artifactFormat: 'evermind', r2ArtifactKey: 'artifacts/1/j/adapter.bin' }))).toBe('base');
  });

  it('an agent the 1422 backfill did not reach is hybrid by its raw key', () => {
    expect(inferenceModeWithMamba(source({ r2ArtifactKey: 'artifacts/1/j/adapter.bin' }))).toBe('hybrid');
  });

  it('regression: an agent with no adapter at all is base (the old route labelled it lora)', () => {
    expect(inferenceModeWithMamba(source({}))).toBe('base');
  });
});
