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

  it('owner comparison agrees at the byte boundary', () => {
    expect(deviceMemoryFit(6144 * 1048576, 6144 * 1048576).fits).toBe(true);
    expect(deviceMemoryFit(6143 * 1048576, 6144 * 1048576).fits).toBe(false);
  });
});
