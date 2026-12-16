import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';

vi.mock('../../index', () => ({
  MODEL_REGISTRY: { 'sd-turbo': { id: 'sd-turbo', defaultSteps: 1, minVramMb: 4096 } },
}));

import { ModelPicker } from './ModelPicker';

describe('ModelPicker', () => {
  it('regression: one byte format everywhere (2026-12-16) — the VRAM minimum reads through the shared formatter', () => {
    render(<ModelPicker value="sd-turbo" onChange={() => {}} />);
    expect(screen.getByText(/VRAM minimum/).textContent).toContain('~4.0 GB VRAM minimum');
  });
});
