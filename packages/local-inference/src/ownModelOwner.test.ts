import { describe, expect, it } from 'vitest';
import { ownModelRefOwner, unnamedModelRef, type WorkspaceModelFacts } from './ownModelOwner.js';

const row = (tenantId?: number) => ({ source: { kind: 'tenant' as const, artifactId: 'a', files: [], ...(tenantId !== undefined ? { tenantId } : {}) } });

/** Workspace 7: one downloaded model, two registered refs, project 12. */
const facts = (over: Partial<WorkspaceModelFacts> = {}): WorkspaceModelFacts => ({
  tenantId: () => 7,
  rowOf: (ref) => (ref.endsWith('/tenant-mine') ? row(7) : ref.endsWith('/tenant-theirs') ? row(8) : undefined),
  isRegistered: (ref) => ref === 'tenant_model:support' || ref === 'evermind/models/support',
  hasProject: (id) => id === 12,
  ...over,
});

describe('ownModelRefOwner', () => {
  it.each([
    ['local/bfi/tenant-mine', 'own'],
    ['local/bfi-serve/tenant-theirs', 'other'],
    ['local/webllm/tenant-nowhere', 'unknown'],
    ['tenant_model:support', 'own'],
    ['tenant_model:legal', 'unknown'],
    ['project_evermind:12', 'own'],
    ['project_evermind:13', 'unknown'],
    ['evermind/project/7/99/v3', 'own'],
    ['evermind/project/8/12/v3', 'other'],
    ['evermind/models/support', 'own'],
    ['evermind/models/legal', 'unknown'],
  ])('regression: %s is %s', (ref, owner) => {
    expect(ownModelRefOwner(ref, facts())).toBe(owner);
    expect(ownModelRefOwner(` ${ref} `, facts())).toBe(owner);
  });

  it('an own-model spelling the grammar cannot read is never shown to be owned', () => {
    for (const ref of ['tenant_model:', 'project_evermind:x', 'TENANT_MODEL:support', 'openrouter/evermind-7', 'evermind/project/7/1/vx']) {
      expect(ownModelRefOwner(ref, facts())).toBe('unknown');
    }
  });

  it('with no workspace known, a ref that names its tenant is not shown to be owned', () => {
    expect(ownModelRefOwner('evermind/project/7/99/v3', facts({ tenantId: () => undefined }))).toBe('unknown');
    expect(ownModelRefOwner('local/bfi/tenant-mine', facts({ tenantId: () => undefined }))).toBe('unknown');
  });

  it('a pool, catalog, direct or Ollama model belongs to nobody', () => {
    for (const ref of ['anthropic/claude', 'direct/openai/gpt', 'local/bfi/qwen3-4b', 'local/ollama/tenant-x', 'auto', '']) {
      expect(ownModelRefOwner(ref, facts())).toBeUndefined();
    }
  });
});

describe('unnamedModelRef', () => {
  it('keeps the engine and drops the name', () => {
    expect(unnamedModelRef('local/bfi/tenant-theirs')).toBe('local/bfi/unknown');
    expect(unnamedModelRef('local/webllm/tenant-theirs')).toBe('local/webllm/unknown');
    expect(unnamedModelRef('project_evermind:13')).toBe('auto');
    // Itself names nobody, so a second pass leaves it as it is.
    expect(ownModelRefOwner(unnamedModelRef('local/bfi/tenant-theirs'), facts())).toBeUndefined();
  });
});
