import { beforeEach, describe, expect, it, vi } from 'vitest';

const apiRequest = vi.hoisted(() => vi.fn());
vi.mock('./apiClient', () => ({ apiRequest }));

import { fetchMediaCreditEstimate, mediaEstimatePath } from './mediaCreditEstimate';

describe('media credit estimate client', () => {
  beforeEach(() => { apiRequest.mockReset(); });

  it('regression: the path and params are the backend route\'s (/llm/v1/media/estimate?kind&n|seconds&model), not the retired images/videos estimate paths', () => {
    expect(mediaEstimatePath({ kind: 'image' })).toBe('/llm/v1/media/estimate?kind=image');
    expect(mediaEstimatePath({ kind: 'image', images: 3, model: 'flux' })).toBe('/llm/v1/media/estimate?kind=image&model=flux&n=3');
    expect(mediaEstimatePath({ kind: 'video', durationSeconds: 8 })).toBe('/llm/v1/media/estimate?kind=video&seconds=8');
  });

  it('regression: reads the backend\'s `credits` field and never computes a price', async () => {
    apiRequest.mockResolvedValue({ kind: 'video', model: 'm', seconds: 5, credits: 42 });
    await expect(fetchMediaCreditEstimate({ kind: 'video', durationSeconds: 5 })).resolves.toBe(42);
  });

  it('quotes nothing for a free (zero) or absent estimate', async () => {
    apiRequest.mockResolvedValueOnce({ kind: 'image', model: 'm', credits: 0 });
    await expect(fetchMediaCreditEstimate({ kind: 'image' })).resolves.toBeNull();
    apiRequest.mockResolvedValueOnce({});
    await expect(fetchMediaCreditEstimate({ kind: 'image' })).resolves.toBeNull();
  });
});
