import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Env } from '../../env';
import type { DbHandle } from '../shared/dbHandle';
import { LocalOnlyModelError } from './tenantModelResolution';

/**
 * The gateway's own-model checks (`gatewayModelRefs.ts`): an `evermind/<ref>` pin must be the
 * caller's (another tenant's prefix is refused, typed, before dispatch) and is hard-pinned;
 * a workforce agent with a registered tenant model serves that model's base through the SAME
 * tenant-model resolver, so a device-only artifact is refused the same way a direct pin is.
 */
const owned = vi.hoisted(() => ({ owns: vi.fn(async (_ref: string) => true) }));
const resolvers = vi.hoisted(() => ({
  resolveWorkforceModel: vi.fn(),
  resolveTenantModel: vi.fn(),
}));

vi.mock('../../infrastructure/modelArtifacts/ownModelRefScopeBinding', () => ({ ownModelRefScopeFor: () => ({ owns: owned.owns }) }));
vi.mock('../agent/agentPrompt', () => ({
  WORKFORCE_MODEL_REF_PREFIX: 'builderforce/workforce-',
  resolveWorkforceModel: resolvers.resolveWorkforceModel,
}));
vi.mock('./tenantModelService', () => ({ TENANT_MODEL_REF_PREFIX: 'tenant_model:', resolveTenantModel: resolvers.resolveTenantModel }));
vi.mock('./projectEvermind', () => ({ resolveProjectEvermindModelPin: vi.fn() }));

const { expandGatewayModelRefs, OwnModelNotOwnedError } = await import('./gatewayModelRefs');

const env = {} as Env;
const getDb = vi.fn(() => ({}) as DbHandle);
const bodyOf = (model: string): Record<string, unknown> => ({ model, messages: [{ role: 'user', content: 'hi' }] });

beforeEach(() => {
  owned.owns.mockReset().mockResolvedValue(true);
  resolvers.resolveWorkforceModel.mockReset();
  resolvers.resolveTenantModel.mockReset();
});

describe('expandGatewayModelRefs — evermind pins', () => {
  it('regression: another tenant evermind prefix is refused with a typed 403', async () => {
    owned.owns.mockResolvedValue(false);
    const err = await expandGatewayModelRefs(env, getDb, 7, bodyOf('evermind/models/8/art1')).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(OwnModelNotOwnedError);
    expect((err as { status: number }).status).toBe(403);
    expect(owned.owns).toHaveBeenCalledWith('models/8/art1');
  });

  it('regression: the own tenant evermind prefix is hard-pinned', async () => {
    const body = bodyOf('evermind/models/7/art1');
    await expandGatewayModelRefs(env, getDb, 7, body);
    expect(body.model).toBe('evermind/models/7/art1');
    expect(body.modelStrict).toBe(true);
  });

  it('a non-evermind model is untouched and never checked', async () => {
    const body = bodyOf('claude-opus-4-8');
    await expandGatewayModelRefs(env, getDb, 7, body);
    expect(body.modelStrict).toBeUndefined();
    expect(owned.owns).not.toHaveBeenCalled();
  });
});

describe('expandGatewayModelRefs — workforce agents with a registered tenant model', () => {
  it('regression: the agent registered tenant model resolves through resolveTenantModel', async () => {
    resolvers.resolveWorkforceModel.mockResolvedValue({ baseModel: 'claude-sonnet', tenantModelRef: 'tenant_model:support', directives: 'be kind' });
    resolvers.resolveTenantModel.mockResolvedValue({ slug: 'support', baseModel: 'evermind/models/7/art1', params: {}, serving: { kind: 'cloud' } });
    const body = bodyOf('builderforce/workforce-42');
    await expandGatewayModelRefs(env, getDb, 7, body);
    expect(resolvers.resolveTenantModel).toHaveBeenCalledWith(env, expect.anything(), 7, 'tenant_model:support');
    expect(body.model).toBe('evermind/models/7/art1');
    // The resolved Evermind base is checked and hard-pinned like a direct pin.
    expect(owned.owns).toHaveBeenCalledWith('models/7/art1');
    expect(body.modelStrict).toBe(true);
  });

  it('regression: a device-only adapter behind the agent is refused, typed', async () => {
    resolvers.resolveWorkforceModel.mockResolvedValue({ baseModel: 'claude-sonnet', tenantModelRef: 'tenant_model:lora' });
    resolvers.resolveTenantModel.mockResolvedValue({ slug: 'lora', baseModel: null, params: {}, serving: { kind: 'local-only', format: 'lora-adapter', artifactId: 'a1' } });
    await expect(expandGatewayModelRefs(env, getDb, 7, bodyOf('builderforce/workforce-42'))).rejects.toBeInstanceOf(LocalOnlyModelError);
  });

  it('an agent with no tenant model serves its base model (unchanged behaviour)', async () => {
    resolvers.resolveWorkforceModel.mockResolvedValue({ baseModel: 'claude-sonnet' });
    const body = bodyOf('builderforce/workforce-42');
    await expandGatewayModelRefs(env, getDb, 7, body);
    expect(resolvers.resolveTenantModel).not.toHaveBeenCalled();
    expect(body.model).toBe('claude-sonnet');
  });

  it('an agent whose tenant model has no base falls back to the agent base model', async () => {
    resolvers.resolveWorkforceModel.mockResolvedValue({ baseModel: 'claude-sonnet', tenantModelRef: 'tenant_model:x' });
    resolvers.resolveTenantModel.mockResolvedValue(null);
    const body = bodyOf('builderforce/workforce-42');
    await expandGatewayModelRefs(env, getDb, 7, body);
    expect(body.model).toBe('claude-sonnet');
  });
});
