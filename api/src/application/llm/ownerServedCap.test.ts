import { describe, expect, it } from 'vitest';
import { OWNER_SERVED_VENDOR_ATTEMPT_CAP, capOwnerServedPerVendor } from './ownerServedCap';

describe('capOwnerServedPerVendor', () => {
  const chain = ['ollama/a', 'ollama/b', 'ollama/c', 'ollama/d', 'ollama/e'];

  it('keeps only the first OWNER_SERVED_VENDOR_ATTEMPT_CAP owner-served models of a vendor, in chain order', () => {
    const kept = capOwnerServedPerVendor(chain, () => true);
    expect(kept).toHaveLength(OWNER_SERVED_VENDOR_ATTEMPT_CAP);
    expect(kept).toEqual(chain.slice(0, OWNER_SERVED_VENDOR_ATTEMPT_CAP));
  });

  it('never trims a model the operator funds', () => {
    expect(capOwnerServedPerVendor(chain, () => false)).toEqual(chain);
  });
});
