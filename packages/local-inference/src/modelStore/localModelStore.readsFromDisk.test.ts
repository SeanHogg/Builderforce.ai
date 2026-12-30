import { describe, expect, it, vi } from 'vitest';
import type { LocalDeviceSupport, LocalModelFit } from '../fit.js';
import { createLocalModelStore } from './localModelStore.js';

const answer = vi.hoisted(() => ({ fit: undefined as LocalModelFit | undefined }));
vi.mock('../fit.js', async (original) => {
  const actual = await original<typeof import('../fit.js')>();
  return { ...actual, localModelFit: (...args: Parameters<typeof actual.localModelFit>) => answer.fit ?? actual.localModelFit(...args) };
});

const BONSAI = 'local/bfi/bonsai-1.7b-q1_0';
const support: LocalDeviceSupport = { supported: true, f16: true, maxBufferBytes: 2 ** 31 };
const hf = { status: async () => 'absent' as const, open: vi.fn(), download: vi.fn(), remove: vi.fn() };

async function rowWith(fit: LocalModelFit) {
  answer.fit = fit;
  const store = createLocalModelStore({ hf, support: { bfi: async () => support } });
  return (await store.listLocalModels()).find((r) => r.ref === BONSAI);
}

describe('createLocalModelStore — a model read from disk while it answers', () => {
  it('regression: the row carries the fit\'s readsFromDisk, and only then', async () => {
    expect(await rowWith({ fits: true, backend: 'cpu', readsFromDisk: true })).toMatchObject({ state: 'absent', backend: 'cpu', readsFromDisk: true });
    expect(await rowWith({ fits: true, backend: 'cpu', readsFromDisk: 'unknown' })).toMatchObject({ state: 'absent', readsFromDisk: 'unknown' });
    expect(await rowWith({ fits: true, backend: 'cpu' })).not.toHaveProperty('readsFromDisk');
  });
});
