import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/localFirst/useStudioSyncStatus', () => ({ useStudioSyncStatus: () => ({ state: 'held', pending: 2 }) }));

import { CanvasSyncIndicator } from './CanvasSyncStatus';

describe('CanvasSyncIndicator', () => {
  it('regression: the live indicator reads the shared sync driver and renders its state (it called a hook that did not exist)', () => {
    render(<CanvasSyncIndicator />);
    expect(screen.getByRole('status')).toHaveAttribute('data-state', 'held');
  });
});
