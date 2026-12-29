import { describe, expect, it } from 'vitest';
import { DEFAULT_MODEL_CHOICE_LABELS, buildModelItems } from './modelChoice';

const REASON = 'cannot run here';
const none = { byo: [], free: [], plan: [], paid: [] };

describe('buildModelItems: an on-device model that cannot run', () => {
  it('regression: it is listed with its reason and marked unavailable; its neighbours are not', () => {
    const items = buildModelItems(
      {
        ...none,
        local: [
          { id: 'local/bfi/tenant-a', label: 'Old bot', runtime: 'BuilderForce Desktop', unavailable: REASON },
          { id: 'local/bfi/tenant-b', label: 'Bot', runtime: 'BuilderForce Desktop' },
        ],
      },
      DEFAULT_MODEL_CHOICE_LABELS, undefined, { signedIn: false },
    );
    expect(items[0]).toMatchObject({ label: 'Old bot', category: 'local', detail: REASON, unavailable: true });
    expect(items[1]).toMatchObject({ label: 'Bot', category: 'local' });
    expect(items[1]).not.toHaveProperty('unavailable');
    expect(items[1]!.detail).not.toBe(REASON);
  });
});
