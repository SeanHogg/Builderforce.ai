import { describe, expect, it } from 'vitest';
import { DEFAULT_VOICE_MILLICENTS_PER_SECOND, estimateMediaCredits, imageCostMillicents, videoCostMillicents, voiceCostMillicents } from './mediaCost';

describe('mediaCost', () => {
  it('writes a real vendor cost, not a placeholder token count', () => {
    const cost = imageCostMillicents('gemini-3-pro-image', 2);
    expect(cost).toBe(26_800); // two images at the vendor's per-image price, in millicents
    expect(cost).not.toBe(2 * 1000);
  });

  it('a free-tier image or clip costs nothing, so Auto media debits no credits', () => {
    expect(imageCostMillicents('@cf/black-forest-labs/flux-1-schnell', 3)).toBe(0);
    expect(videoCostMillicents('alibaba/wan-2.2-fast', 5)).toBe(0);
    expect(estimateMediaCredits({ kind: 'image', model: '@cf/black-forest-labs/flux-1-schnell', images: 3 })).toBe(0);
  });

  it('resolves a vendor-prefixed id against the vendor-native price entry', () => {
    expect(imageCostMillicents('googleai/gemini-2.5-flash-image', 1)).toBe(imageCostMillicents('gemini-2.5-flash-image', 1));
  });

  it('prices video per generated second and scales with duration', () => {
    const six = videoCostMillicents('gemini-omni-1.2-flash', 6);
    expect(six).toBe(videoCostMillicents('gemini-omni-1.2-flash', 3) * 2);
    expect(six).toBeGreaterThan(0);
  });

  it('voice cost reads the deployment rate, defaulting when it is unset or invalid', () => {
    expect(voiceCostMillicents({}, 10)).toBe(10 * DEFAULT_VOICE_MILLICENTS_PER_SECOND);
    expect(voiceCostMillicents({ VOICE_CLONE_COST_MC_PER_SEC: '8' }, 10)).toBe(80);
    expect(voiceCostMillicents({ VOICE_CLONE_COST_MC_PER_SEC: 'nope' }, 10)).toBe(10 * DEFAULT_VOICE_MILLICENTS_PER_SECOND);
  });

  it('regression: image prices are pinned to the vendors published per-image prices (checked 2026-12-09)', () => {
    expect(imageCostMillicents('gemini-2.5-flash-image', 1)).toBe(3_900); // $0.039
    expect(imageCostMillicents('gemini-3-pro-image', 1)).toBe(13_400); // $0.134
    expect(imageCostMillicents('flux-kontext-pro', 1)).toBe(4_000); // 4 credits = $0.04
    expect(imageCostMillicents('flux-kontext-max', 1)).toBe(8_000); // 8 credits = $0.08
  });

  it('the pre-flight credit estimate is the credit rule applied to the same cost', () => {
    // 26,800 millicents of vendor cost -> ceil(26800 / 300) credits
    expect(estimateMediaCredits({ kind: 'image', model: 'gemini-3-pro-image', images: 2 })).toBe(90);
  });
});
