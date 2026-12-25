import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { EVERMIND_MODEL_ROOT, isTenantEvermindRef } from './artifactLayout';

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
