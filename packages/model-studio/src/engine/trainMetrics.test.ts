import { describe, expect, it } from 'vitest';
import { deviceLabel, jobMetrics } from './trainMetrics';

describe('deviceLabel', () => {
  it('is the WebGPU adapter description, else cpu', () => {
    expect(deviceLabel('webgpu', 'Apple M3 (metal)')).toBe('Apple M3 (metal)');
    expect(deviceLabel('webgpu', '')).toBe('cpu');
    expect(deviceLabel('cpu', 'no WebGPU in this context')).toBe('cpu');
  });
});

describe('jobMetrics', () => {
  it('sends what was measured plus device and cancelled', () => {
    expect(jobMetrics({ steps: 6, epochs: 2, tokens: 120, tokensPerSec: 40, wallMs: 3000, peakMemoryBytes: 2048, finalLoss: 1.5, cancelled: false }, 'cpu', false)).toEqual({
      cancelled: false, device: 'cpu', steps: 6, epochs: 2, tokens: 120, tokensPerSec: 40, wallMs: 3000, peakMemoryBytes: 2048, finalLoss: 1.5,
    });
  });

  it('omits what was not measured — never invents it', () => {
    const out = jobMetrics({ steps: 0, epochs: 0, tokens: 0, tokensPerSec: 0, wallMs: 5, cancelled: true }, undefined, true);
    expect(out).toEqual({ cancelled: true, steps: 0, epochs: 0, tokens: 0, tokensPerSec: 0, wallMs: 5 });
    expect(jobMetrics(undefined, 'cpu', true)).toEqual({ cancelled: true, device: 'cpu' });
  });
});
