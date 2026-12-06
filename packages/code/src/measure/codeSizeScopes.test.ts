import { describe, expect, it } from 'vitest';
import { parseCodeSizeScopes, pathsInAnyScope, pathsInScope, scopeMatcher } from './codeSizeScopes.js';

const entry = { name: 'billing', include: ['api/src/domain/tenant/**', 'api/src/application/billing/**'], exclude: ['**/fixtures/**'], productionLines: 10, testLines: 4, godFiles: 1 };

describe('parseCodeSizeScopes', () => {
  it('reads well-formed scopes and keeps the optional exclude only when it has globs', () => {
    expect(parseCodeSizeScopes([entry, { ...entry, name: 'gateway', exclude: [] }])).toEqual([
      entry,
      { name: 'gateway', include: entry.include, productionLines: 10, testLines: 4, godFiles: 1 },
    ]);
  });

  it('drops a malformed or duplicate entry instead of repairing it', () => {
    const bad = [
      null, 3, { ...entry, name: '' }, { ...entry, include: [] }, { ...entry, include: [1] }, { ...entry, exclude: 'x' },
      { ...entry, productionLines: -1 }, { ...entry, godFiles: 'x' }, entry, { ...entry, productionLines: 99 },
    ];
    expect(parseCodeSizeScopes(bad)).toEqual([entry]);
  });

  it('is empty when there is no scopes array', () => {
    expect(parseCodeSizeScopes(undefined)).toEqual([]);
    expect(parseCodeSizeScopes({})).toEqual([]);
  });
});

describe('scope membership', () => {
  const PATHS = [
    'api/src/domain/tenant/Plan.ts',
    'api/src/domain/tenant/fixtures/plan.ts',
    'api/src/application/billing/charge.ts',
    'api/src/application/billing/charge.test.ts',
    'api/src/application/llm/route.ts',
    'frontend/src/app/x/pricing/page.tsx',
  ];

  it('includes by any include glob and drops anything an exclude glob matches', () => {
    expect(pathsInScope(PATHS, entry)).toEqual([
      'api/src/domain/tenant/Plan.ts', 'api/src/application/billing/charge.ts', 'api/src/application/billing/charge.test.ts',
    ]);
    expect(scopeMatcher({ include: ['api/src/application/llm/**'] })('api/src/application/llm/route.ts')).toBe(true);
  });

  it('a path in two scopes is in both, and pathsInAnyScope lists it once', () => {
    const llm = { include: ['api/src/application/**'] };
    expect(pathsInScope(PATHS, llm)).toContain('api/src/application/billing/charge.ts');
    expect(pathsInAnyScope(PATHS, [entry, llm])).toEqual([
      'api/src/domain/tenant/Plan.ts', 'api/src/application/billing/charge.ts', 'api/src/application/billing/charge.test.ts', 'api/src/application/llm/route.ts',
    ]);
  });

  it('a glob that needs at least one directory between two fixed segments does not match zero', () => {
    const app = { include: ['frontend/src/app/*/**/pricing/**'] };
    expect(pathsInScope(PATHS, app)).toEqual(['frontend/src/app/x/pricing/page.tsx']);
    expect(pathsInScope(['frontend/src/app/pricing/page.tsx'], app)).toEqual([]);
  });
});
