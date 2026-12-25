import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { EVERMIND_MODEL_ROOT, isForeignArtifactPrefix, isTenantEvermindRef } from './artifactLayout';

const layoutSource = (): string => readFileSync(fileURLToPath(new URL('./artifactLayout.ts', import.meta.url).href), 'utf8');

describe('artifactLayout roots', () => {
  it('regression: the layout declares the legacy Evermind root itself and never loads the Evermind runtime', () => {
    // Route tests mock `evermindRuntime` with only the functions they drive; a layout constant
    // imported from it was undefined there ("No EVERMIND_MODEL_ROOT export is defined on the mock").
    expect(EVERMIND_MODEL_ROOT).toBe('evermind-models');
    expect(layoutSource()).not.toMatch(/from '\.\.\/llm\/evermindRuntime'/);
  });

  it('regression: a legacy evermind-models ref is still tenant-keyed by its second segment', () => {
    expect(isTenantEvermindRef(7, `${EVERMIND_MODEL_ROOT}/7/u`)).toBe(true);
    expect(isTenantEvermindRef(7, `${EVERMIND_MODEL_ROOT}/8/u`)).toBe(false);
  });
});

describe('isForeignArtifactPrefix', () => {
  it.each(['models/1/art', 'evermind-models/1/u', 'evermind/project/1/3/v2', 'ide/artifacts/3', 'evermind/x'])('tenant 1 may register %s', (ref) => {
    expect(isForeignArtifactPrefix(1, ref)).toBe(false);
  });

  it.each(['models/11/art', 'evermind-models/11/u', 'evermind/project/11/3/v2', 'models/1', 'models/art'])('regression: tenant 1 may not register %s, which names another tenant or no artifact', (ref) => {
    expect(isForeignArtifactPrefix(1, ref)).toBe(true);
  });

  it.each(['models/1/../11/art', '../models/1/art', 'models//1/art', 'models/1//art', '/models/1/art', 'models/1/art/', ''])('regression: "%s" is no safe prefix', (ref) => {
    expect(isForeignArtifactPrefix(1, ref)).toBe(true);
  });

  it.each(['models', 'evermind', 'evermind/project', 'evermind-models', 'ide', 'ide/artifacts'])('regression: %s is a root, or the parent of one: every tenant\'s files lie under it', (ref) => {
    expect(isForeignArtifactPrefix(1, ref)).toBe(true);
  });
});
