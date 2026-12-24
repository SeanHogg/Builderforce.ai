import { describe, expect, it } from 'vitest';
import { LLM_PROVIDER_INFO } from '@builderforce/model-catalog';
import { localRuntimeVendorEnv } from './proxyFunding';
import { BYO_VENDOR_IDS, PROVIDER_VENDOR_MAP, providerForVendor } from './llmProviderCatalog';

describe('localRuntimeVendorEnv — every self-hosted runtime reaches its vendor', () => {
  it('maps each stored local_runtime connection to its vendor env key, and nothing else', () => {
    expect(localRuntimeVendorEnv({
      'ollama-local': 'a::http://127.0.0.1:11434::llama',
      freetoken: '::http://127.0.0.1:1919::gpt',
      'bfi-serve': '::http://127.0.0.1:11434::tenant-a1',
      openai: 'sk-not-a-runtime',
    })).toEqual({
      OLLAMA_LOCAL_CONFIG: 'a::http://127.0.0.1:11434::llama',
      FREETOKEN_CONFIG: '::http://127.0.0.1:1919::gpt',
      BFI_SERVE_CONFIG: '::http://127.0.0.1:11434::tenant-a1',
    });
  });

  it('regression: ollama-local is still overlaid exactly as before', () => {
    expect(localRuntimeVendorEnv({ 'ollama-local': 'x::http://h::m' })).toEqual({ OLLAMA_LOCAL_CONFIG: 'x::http://h::m' });
    expect(localRuntimeVendorEnv({})).toEqual({});
  });

  it('derives from the shared table: every local_runtime provider has a vendor and a config key', () => {
    for (const p of LLM_PROVIDER_INFO.filter((info) => info.credential === 'local_runtime')) {
      expect(PROVIDER_VENDOR_MAP[p.id].envKey).toMatch(/_CONFIG$/);
      expect(BYO_VENDOR_IDS).toContain(PROVIDER_VENDOR_MAP[p.id].vendorId);
      expect(providerForVendor(PROVIDER_VENDOR_MAP[p.id].vendorId)).toBe(p.id);
    }
    expect(PROVIDER_VENDOR_MAP['bfi-serve']).toEqual({ vendorId: 'bfi-serve', envKey: 'BFI_SERVE_CONFIG' });
  });
});
