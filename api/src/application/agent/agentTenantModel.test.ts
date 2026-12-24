import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { RegisterArtifactDeps } from '../modelArtifacts/registerArtifact';
import { resolveInferenceMode } from './agentPrompt';

/**
 * A published workforce agent runs a REGISTERED model (OWN-G004): the publish registers the
 * artifact through `registerArtifact` and the label comes from the artifact format, never
 * from a raw adapter key.
 */
const register = vi.hoisted(() => ({ registerArtifact: vi.fn() }));
vi.mock('../modelArtifacts/registerArtifact', () => ({ registerArtifact: register.registerArtifact }));

const { registerAgentModel, agentModelFailureStatus, candidateArtifactFormat } = await import('./agentTenantModel');

describe('candidateArtifactFormat', () => {
  it('reads the format through the artifact port, tenant-scoped; null when not found', async () => {
    const findById = vi.fn().mockResolvedValueOnce({ id: 'a1', format: 'lora-adapter' }).mockResolvedValueOnce(null);
    expect(await candidateArtifactFormat({ findById }, 7, 'a1')).toBe('lora-adapter');
    expect(await candidateArtifactFormat({ findById }, 7, 'a2')).toBeNull();
    expect(findById).toHaveBeenNthCalledWith(1, 7, 'a1');
  });
});

const deps = {} as RegisterArtifactDeps;
const input = { tenantId: 7, createdBy: 'u1', artifactId: 'art1', name: 'Support Bot', hasMamba: false };
const registered = (format: string) => ({ ok: true, model: { id: 'tm-1' }, artifact: { id: 'art1', format } });

beforeEach(() => register.registerArtifact.mockReset());

describe('resolveInferenceMode — the label from the artifact format', () => {
  const agent = { name: 'a', title: '', bio: '', skills: null };

  it('regression: a lora-adapter artifact is lora, and hybrid with a Mamba state', () => {
    expect(resolveInferenceMode({ ...agent, artifact_format: 'lora-adapter' })).toBe('lora');
    expect(resolveInferenceMode({ ...agent, artifact_format: 'lora-adapter', mamba_state: true } as never)).toBe('hybrid');
  });

  it('regression: a registered non-adapter artifact is base even when a legacy key is present', () => {
    expect(resolveInferenceMode({ ...agent, artifact_format: 'evermind', r2_artifact_key: 'ide/x' } as never)).toBe('base');
  });

  it('no registered artifact: the legacy key still decides (unchanged behaviour)', () => {
    expect(resolveInferenceMode({ ...agent, r2_artifact_key: 'ide/x' } as never)).toBe('lora');
    expect(resolveInferenceMode(agent as never)).toBe('base');
  });
});

describe('registerAgentModel', () => {
  it('regression: registers the artifact as a tenant-visible model named after the agent', async () => {
    register.registerArtifact.mockResolvedValue(registered('lora-adapter'));
    const result = await registerAgentModel(deps, input);
    expect(register.registerArtifact).toHaveBeenCalledWith(deps, { tenantId: 7, artifactId: 'art1', createdBy: 'u1', name: 'Support Bot', visibility: 'tenant' });
    expect(result).toEqual({ ok: true, tenantModelId: 'tm-1', format: 'lora-adapter', inferenceMode: 'lora' });
  });

  it('an Evermind artifact with a Mamba state is base (only an adapter is lora)', async () => {
    register.registerArtifact.mockResolvedValue(registered('evermind'));
    const result = await registerAgentModel(deps, { ...input, hasMamba: true });
    expect(result.ok && result.inferenceMode).toBe('base');
  });

  it('a failed registration is returned as-is', async () => {
    register.registerArtifact.mockResolvedValue({ ok: false, code: 'artifact_not_found', reason: 'no such artifact' });
    expect(await registerAgentModel(deps, input)).toEqual({ ok: false, code: 'artifact_not_found', reason: 'no such artifact' });
  });
});

describe('agentModelFailureStatus', () => {
  it('maps each failure code to its status', () => {
    expect(agentModelFailureStatus('artifact_not_found')).toBe(404);
    expect(agentModelFailureStatus('model_not_found')).toBe(404);
    expect(agentModelFailureStatus('name_required')).toBe(400);
    expect(agentModelFailureStatus('register_failed')).toBe(500);
  });
});
