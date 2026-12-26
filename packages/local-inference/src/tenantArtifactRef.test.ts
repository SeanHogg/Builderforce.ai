/**
 * One tenant artifact has two spellings: `tenant-<id>` on our own engines and `tenant/<id>` as `bfi serve` names it
 * (its folder in the store). Both must read as that artifact wherever a ref is screened, or a foreign model passes as nobody's.
 */
import { describe, expect, it, vi } from 'vitest';
import { ownModelRefOwner, unnamedModelRef, type WorkspaceModelFacts } from './ownModelOwner.js';
import { probeLocalRuntimes, type FetchLike } from './probe.js';
import { parseDirectModelRef, tenantArtifactIdOf, tenantArtifactOfRef, tenantModelId, tenantServedName } from './ref.js';

const NOBODY: WorkspaceModelFacts = { tenantId: () => 7, rowOf: () => undefined, isRegistered: () => false, hasProject: () => false };

describe('tenantArtifactOfRef', () => {
  it.each([
    ['local/bfi/tenant-a1', 'a1'],
    ['local/webllm/tenant-a1', 'a1'],
    ['local/bfi-serve/tenant/a1', 'a1'],
    ['local/synapse/tenant/a1', 'a1'],
    ['local/bfi-serve/Tenant/a1', 'a1'],
    ['local/bfi-serve/TENANT. ./a1', 'a1'],
    ['local/bfi-serve/tenant\\a1', 'a1'],
    ['local/ollama/tenant/a1', 'a1'],
  ])('regression: %s names artifact %s, and is not shown to be the workspace’s', (ref, id) => {
    expect(tenantArtifactOfRef(ref)).toBe(id);
    expect(ownModelRefOwner(ref, NOBODY)).toBe('unknown');
    expect(unnamedModelRef(ref)).not.toContain(id);
  });

  it.each(['local/bfi/qwen3-4b', 'local/ollama/tenant-x', 'local/bfi-serve/tenants/x', 'local/kimi-code/tenant/x', 'tenant/a1', undefined])('%s names no artifact', (ref) => {
    expect(tenantArtifactOfRef(ref)).toBeUndefined();
  });

  it('both spellings of an id read back as that id', () => {
    for (const spelled of [tenantModelId('x-9'), tenantServedName('x-9')]) expect(tenantArtifactIdOf(spelled)).toBe('x-9');
  });
});

describe('ownModelRefOwner on a model that only carries the word evermind', () => {
  it.each(['local/ollama/evermind:latest', 'local/ollama/me/evermind', 'direct/openai/evermind-tuned', 'direct/openai/x/evermind'])('regression: %s belongs to nobody', (ref) => {
    expect(ownModelRefOwner(ref, NOBODY)).toBeUndefined();
  });

  it.each(['direct/evermind/project/8/1/v2', 'direct/Evermind/x', 'direct/openai/evermind/project/8/1/v2', 'local/ollama/Evermind/project/8/1/v2', 'local/nowhere/evermind', 'direct/evermind', 'openrouter/evermind-7', 'EVERMIND/x'])('%s is still not shown to be owned', (ref) => {
    expect(ownModelRefOwner(ref, NOBODY)).toBe('unknown');
  });

  it('parseDirectModelRef splits on the first separator only', () => {
    expect(parseDirectModelRef('direct/openai/a/b:c')).toEqual({ vendor: 'openai', model: 'a/b:c' });
    for (const ref of ['direct/openai/', 'direct//x', 'direct/openai', 'openai/x', undefined]) expect(parseDirectModelRef(ref)).toBeNull();
  });
});

describe('probeLocalRuntimes', () => {
  it('regression: a tenant row (`owned_by: "tenant"`) seen on the Ollama port is bfi serve’s, listed once', async () => {
    const body = JSON.stringify({ data: [{ id: 'tenant/a1', owned_by: 'tenant' }, { id: 'llama3', owned_by: 'library' }] });
    const fetchImpl = vi.fn<FetchLike>(async () => new Response(body, { status: 200 }));
    const at = { baseUrl: 'http://127.0.0.1:11434' };
    const probes = await probeLocalRuntimes(fetchImpl, { ollama: at, 'bfi-serve': at });
    const refs = probes.flatMap((p) => p.models.map((m) => m.ref));
    expect(refs.filter((ref) => ref.includes('tenant'))).toEqual(['local/bfi-serve/tenant/a1']);
  });
});
