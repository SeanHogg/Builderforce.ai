import { describe, expect, it } from 'vitest';
import { imageUsageFields, videoUsageFields } from './mediaUsage';
import { imageCostMillicents, videoCostMillicents } from './mediaCost';

describe('mediaUsage', () => {
  it('regression: media rows record real cost_usd_millicents, not placeholder tokens (image)', () => {
    const fields = imageUsageFields('gemini-3-pro-image-preview', 2);
    expect(fields.usage).toEqual({ promptTokens: 0, completionTokens: 0, totalTokens: 0 });
    expect(fields.costUsdMillicentsOverride).toBe(imageCostMillicents('gemini-3-pro-image-preview', 2));
    expect(fields.costUsdMillicentsOverride).toBeGreaterThan(0);
  });

  it('regression: media rows record real cost_usd_millicents, not placeholder tokens (video)', () => {
    const fields = videoUsageFields('veo-3.1-fast-generate-preview', 6);
    expect(fields.usage.totalTokens).toBe(0);
    expect(fields.costUsdMillicentsOverride).toBe(videoCostMillicents('veo-3.1-fast-generate-preview', 6));
    expect(fields.costUsdMillicentsOverride).toBeGreaterThan(0);
  });

  it('a free-tier model carries zero cost, so Auto media debits no credits', () => {
    expect(imageUsageFields('@cf/black-forest-labs/flux-1-schnell', 3).costUsdMillicentsOverride).toBe(0);
    expect(videoUsageFields('alibaba/wan-2.2-fast', 5).costUsdMillicentsOverride).toBe(0);
  });

  it('each call returns its own usage object', () => {
    expect(imageUsageFields('m', 1).usage).not.toBe(imageUsageFields('m', 1).usage);
  });
});
