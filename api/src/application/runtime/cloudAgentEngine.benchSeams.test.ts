/**
 * The durable surface's bench seams (`modelTransport`, `decorateProvider`): passed through to the run options when the bench
 * sets them, and inert (absent from the options) when unset, as every production caller (the Durable Object) leaves them.
 */
import { describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ opts: [] as Array<Record<string, unknown>> }));
vi.mock('./cloudAdapter', () => ({
  runCloudAgent: async (_rc: unknown, _input: unknown, opts: Record<string, unknown>) => {
    h.opts.push(opts);
    return { ok: true, output: '', cancelled: false, finished: false };
  },
}));

import type { ModelTransport } from '@builderforce/agent-run';
import type { CapabilityProvider } from '@builderforce/agent-tools';
import { resolveAgentEngine, type CloudEngineContext } from './cloudAgentEngine';

const context = (surface: CloudEngineContext['surface']): CloudEngineContext => ({
  env: {} as CloudEngineContext['env'], db: {} as CloudEngineContext['db'], executionId: 1, tenantId: 2, projectId: 3,
  taskRow: { id: 4, title: 't', description: null }, agentLabel: 'a', isCancelled: async () => false, surface,
});

describe('the durable surface bench seams', () => {
  it('regression: unset, a durable tick runs with exactly the options it always had', async () => {
    h.opts.length = 0;
    await resolveAgentEngine(context({ kind: 'durable', maxSteps: 1 })).run({ systemPrompt: 's', userContent: 'u' });
    expect(h.opts[0]).toMatchObject({ maxSteps: 1, deferFinalize: true });
    expect(h.opts[0]).not.toHaveProperty('modelTransport');
    expect(h.opts[0]).not.toHaveProperty('decorateProvider');
  });

  it('regression: set, both are handed to the run untouched beside the durable step budget', async () => {
    h.opts.length = 0;
    const modelTransport: ModelTransport = { complete: async () => ({ content: '' }) };
    const decorateProvider = (provider: CapabilityProvider) => provider;
    await resolveAgentEngine(context({ kind: 'durable', maxSteps: 1, modelTransport, decorateProvider })).run({ systemPrompt: 's', userContent: 'u' });
    expect(h.opts[0]).toMatchObject({ maxSteps: 1, deferFinalize: true });
    expect(h.opts[0]!.modelTransport).toBe(modelTransport);
    expect(h.opts[0]!.decorateProvider).toBe(decorateProvider);
  });
});
