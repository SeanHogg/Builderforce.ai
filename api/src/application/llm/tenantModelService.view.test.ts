import { describe, expect, it } from 'vitest';
import { tenantModelView, type TenantModelRow } from './tenantModelService';

const row = (params: unknown, artifactId: string | null = 'art1') => ({
  id: 'm1',
  tenantId: 7,
  slug: 'support',
  name: 'Support',
  baseModel: null,
  systemPrompt: null,
  params,
  personaId: null,
  providerKey: null,
  trainedModelRef: null,
  artifactId,
  live: false,
  projectId: null,
  visibility: 'tenant',
  updatedAt: new Date('2026-12-24T00:00:00Z'),
}) as unknown as TenantModelRow;

describe('tenantModelView — roles', () => {
  it('regression: lists the normalised role opt-in and the artifact id', () => {
    const view = tenantModelView(row({ roles: ['code', 'nope', 'review', 'code'], temperature: 0.2 }));
    expect(view.roles).toEqual(['code', 'review']);
    expect(view.artifactId).toBe('art1');
    expect(view.params).toEqual({ roles: ['code', 'nope', 'review', 'code'], temperature: 0.2 });
  });

  it('no roles param, or a malformed one: an empty list', () => {
    expect(tenantModelView(row({})).roles).toEqual([]);
    expect(tenantModelView(row({ roles: 'code' })).roles).toEqual([]);
    expect(tenantModelView(row(null, null)).roles).toEqual([]);
  });
});
