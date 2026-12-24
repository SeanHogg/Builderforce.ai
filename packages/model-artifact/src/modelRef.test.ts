import { describe, expect, it } from 'vitest';
import {
  OWN_MODEL_REF_PREFIXES,
  formatModelRef,
  formatTenantModelRef,
  isOwnModelRef,
  isProjectEvermindRef,
  isTenantModelRef,
  parseModelRef,
} from './modelRef';

describe('parseModelRef', () => {
  it('reads the one published spelling', () => {
    expect(parseModelRef('tenant_model:support-bot')).toEqual({ kind: 'tenant', slug: 'support-bot' });
    expect(parseModelRef(' tenant_model: padded ')).toEqual({ kind: 'tenant', slug: 'padded' });
  });

  it('reads the legacy project pin', () => {
    expect(parseModelRef('project_evermind:42')).toEqual({ kind: 'project-evermind', projectId: 42 });
  });

  it('reads a direct Evermind route', () => {
    expect(parseModelRef('evermind/acme-v3')).toEqual({ kind: 'evermind', ref: 'acme-v3' });
  });

  it('reads the per-version project spelling', () => {
    expect(parseModelRef('evermind/project/7/42/v3')).toEqual({
      kind: 'evermind',
      ref: 'project/7/42/v3',
      project: { tenantId: 7, projectId: 42, version: 3 },
    });
  });

  it('returns null for malformed and foreign refs', () => {
    for (const bad of ['tenant_model:', 'project_evermind:abc', 'project_evermind:0', 'project_evermind:-1', 'evermind/', 'anthropic/claude', '', null, undefined]) {
      expect(parseModelRef(bad)).toBeNull();
    }
  });

  it('round-trips every spelling through formatModelRef', () => {
    for (const ref of ['tenant_model:support-bot', 'project_evermind:42', 'evermind/acme-v3', 'evermind/project/7/42/v3']) {
      const parsed = parseModelRef(ref);
      expect(parsed).not.toBeNull();
      expect(formatModelRef(parsed!)).toBe(ref);
    }
  });

  it('formatTenantModelRef writes the published spelling', () => {
    expect(formatTenantModelRef('x')).toBe('tenant_model:x');
    expect(parseModelRef(formatTenantModelRef('x'))).toEqual({ kind: 'tenant', slug: 'x' });
  });
});

describe('isOwnModelRef', () => {
  // regression: the Brain's isEvermindModel regex moved here; it must classify every id as before.
  it.each([
    ['evermind/acme', true],
    ['openrouter/evermind-mini', true],
    ['EVERMIND/x', true],
    ['project_evermind:42', true],
    ['tenant_model:bot', true],
    ['anthropic/claude-sonnet', false],
    ['nevermind/x', false],
    ['local/bfi/bonsai-8b-q1_0', false],
  ])('%s → %s', (id, expected) => {
    expect(isOwnModelRef(id)).toBe(expected);
  });

  it('rejects non-strings', () => {
    expect(isOwnModelRef(undefined)).toBe(false);
    expect(isOwnModelRef(null)).toBe(false);
  });

  it('every prefix in OWN_MODEL_REF_PREFIXES is an own-model ref', () => {
    for (const prefix of OWN_MODEL_REF_PREFIXES) expect(isOwnModelRef(`${prefix}x`)).toBe(true);
  });

  it('the kind predicates match only their own prefix', () => {
    expect(isTenantModelRef('tenant_model:a')).toBe(true);
    expect(isTenantModelRef('project_evermind:1')).toBe(false);
    expect(isProjectEvermindRef('project_evermind:1')).toBe(true);
    expect(isProjectEvermindRef('evermind/x')).toBe(false);
  });
});
