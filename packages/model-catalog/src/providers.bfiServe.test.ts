import { describe, expect, it } from 'vitest';
import { LLM_PROVIDERS, LLM_PROVIDER_INFO, isLlmProvider, llmProviderInfo } from './index.js';

describe('bfi-serve (Synapse) as a BYO local runtime', () => {
  it('is a local_runtime row named for the product, on bfi serve default port', () => {
    expect(isLlmProvider('bfi-serve')).toBe(true);
    expect(llmProviderInfo('bfi-serve')).toEqual({
      id: 'bfi-serve',
      label: 'BuilderForce Desktop',
      credential: 'local_runtime',
      keyPlaceholder: '',
      subscription: null,
      localRuntime: { defaultBaseUrl: 'http://127.0.0.1:11434' },
    });
  });

  it('is listed once, after the other self-hosted runtimes', () => {
    expect(LLM_PROVIDERS.filter((id) => id === 'bfi-serve')).toHaveLength(1);
    const local = LLM_PROVIDER_INFO.filter((p) => p.credential === 'local_runtime').map((p) => p.id);
    expect(local).toEqual(['ollama-local', 'freetoken', 'bfi-serve']);
  });

  it('never names VS Code in its user-facing label', () => {
    expect(llmProviderInfo('bfi-serve').label).not.toMatch(/vs ?code/i);
  });
});
