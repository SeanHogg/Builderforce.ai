import { describe, expect, it } from 'vitest';
import { MUTATION_HANDOFF_DIRECTIVE } from './canvasDeliveryRungs';

describe('MUTATION_HANDOFF_DIRECTIVE', () => {
  it('regression: it no longer claims a per-session model exclusion (that mechanism is gone)', () => {
    expect(MUTATION_HANDOFF_DIRECTIVE).not.toMatch(/disabled for this session/i);
  });

  it('still tells the replacement model to act on the Canvas now', () => {
    expect(MUTATION_HANDOFF_DIRECTIVE).toMatch(/canvas_add_object or canvas_update_object now/);
  });
});
