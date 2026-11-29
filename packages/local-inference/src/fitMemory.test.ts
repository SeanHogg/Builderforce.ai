import { describe, expect, it } from 'vitest';
import { deviceMemoryFit } from './fit.js';

describe('deviceMemoryFit', () => {
  it('fits when the device reports at least what the model needs', () => {
    expect(deviceMemoryFit(4096, 4096)).toEqual({ fits: true });
    expect(deviceMemoryFit(8192, 4096)).toEqual({ fits: true });
  });

  it('reports the shortfall figures so the host words its own message', () => {
    expect(deviceMemoryFit(2048, 4096)).toEqual({ fits: false, availableBytes: 2048, requiredBytes: 4096 });
  });

  it('regression: an unreported device is never refused', () => {
    expect(deviceMemoryFit(null, 4096)).toEqual({ fits: true });
    expect(deviceMemoryFit(undefined, 4096)).toEqual({ fits: true });
  });
});
