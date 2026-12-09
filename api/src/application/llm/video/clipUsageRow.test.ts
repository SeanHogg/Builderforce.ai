import { describe, expect, it } from 'vitest';
import { clipUsageRow } from './clipUsageRow';
import { newClipJob } from './mediaJob';
import { videoCostMillicents } from '../../credits/mediaCost';

const job = newClipJob({
  id: 'job-1', tenantId: 7, userId: 'u1', product: 'builderforceVideoPro', useCase: 'promo',
  request: { prompt: 'a fox', durationSeconds: 6 } as never, chain: ['google/gemini-omni-1.2-flash'], now: 1,
});

describe('clipUsageRow', () => {
  it('regression: media rows record real cost_usd_millicents, not placeholder tokens (finished clip)', () => {
    const row = clipUsageRow(job, 'gemini-omni-1.2-flash', 6);
    expect(row.usage).toEqual({ promptTokens: 0, completionTokens: 0, totalTokens: 0 });
    expect(row.costUsdMillicentsOverride).toBe(videoCostMillicents('gemini-omni-1.2-flash', 6));
    expect(row.costUsdMillicentsOverride).toBeGreaterThan(0);
  });

  it('bills the job under its product, tenant and use case, with the seconds in metadata', () => {
    expect(clipUsageRow(job, 'gemini-omni-1.2-flash', 6)).toMatchObject({
      tenantId: 7, userId: 'u1', llmProduct: 'builderforceVideoPro', useCase: 'promo', surface: 'web',
      metadata: { mediaJobId: 'job-1', videoSeconds: 6 },
    });
  });

  it('a free-tier clip costs nothing', () => {
    expect(clipUsageRow(job, 'alibaba/wan-2.2-fast', 5).costUsdMillicentsOverride).toBe(0);
  });
});
