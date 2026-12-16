import { describe, expect, it } from 'vitest';
import { deviceMemoryFit } from '@seanhogg/builderforce-local-inference';

const mockOrt = () => ({ InferenceSession: {}, Tensor: class {}, env: { wasm: {}, webgpu: {} } });

describe('checkMemoryForModel over the owner deviceMemoryFit', () => {
  it('regression: threshold behaviour is unchanged (equal fits, one MB short refuses, unknown allows)', async () => {
    const { vi } = await import('vitest');
    vi.doMock('onnxruntime-web', mockOrt);
    const { checkMemoryForModel } = await import('./ort-session');
    expect(checkMemoryForModel(6144, 6144, 'm')).toBeNull();
    expect(checkMemoryForModel(6143, 6144, 'm')).toContain('Insufficient memory for m');
    expect(checkMemoryForModel(null, 6144, 'm')).toBeNull();
  });

  it('regression: one byte format everywhere (2026-12-16) — memory figures read by the shared byte rule', async () => {
    const { vi } = await import('vitest');
    vi.doMock('onnxruntime-web', mockOrt);
    const { checkMemoryForModel, explainOrtError } = await import('./ort-session');
    const message = checkMemoryForModel(512, 6144, 'm');
    expect(message).toContain('~512.0 MB available');
    expect(message).toContain('at least ~6.0 GB');
    expect(explainOrtError(new Error('bad_alloc'), 'unet', 'm', 2048).message).toContain('(needs ~2.0 GB)');
  });

  it('owner comparison agrees at the byte boundary', () => {
    expect(deviceMemoryFit(6144 * 1048576, 6144 * 1048576).fits).toBe(true);
    expect(deviceMemoryFit(6143 * 1048576, 6144 * 1048576).fits).toBe(false);
  });
});
