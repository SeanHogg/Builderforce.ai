import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { CanvasSyncStatus } from './CanvasSyncStatus';
import type { WebSyncState } from '@/lib/localFirst/webSyncDriver';

const STATES: WebSyncState[] = ['idle', 'syncing', 'held', 'offline', 'denied', 'unbound', 'busy'];

describe('CanvasSyncStatus', () => {
  it.each(STATES)('says the %s state in its own words and nothing else', (state) => {
    render(<CanvasSyncStatus state={state} pending={0} />);
    const status = screen.getByRole('status');
    expect(status).toHaveAttribute('data-state', state);
    // The global intl mock echoes `namespace.key`: this is the localized sentence for the state.
    expect(status.textContent).toContain(`creationCanvas.sync.state.${state}`);
    expect(status.textContent).not.toContain('creationCanvas.sync.pending');
  });

  it('shows how many changes are still owed to the server', () => {
    render(<CanvasSyncStatus state="held" pending={3} />);
    const status = screen.getByRole('status');
    expect(status.textContent).toContain('creationCanvas.sync.state.held');
    expect(status.textContent).toMatch(/creationCanvas\.sync\.pending 3/);
  });

  it('regression: the sentence is also the accessible name and the tooltip, so the dot-only phone width stays named', () => {
    render(<CanvasSyncStatus state="held" pending={3} />);
    const status = screen.getByRole('status');
    expect(status).toHaveAttribute('aria-label', status.textContent ?? '');
    expect(status).toHaveAttribute('title', status.textContent ?? '');
  });

  it('regression: work held because of the role says so, not only that it is on this device', () => {
    render(<CanvasSyncStatus state="unbound" heldFor="role" pending={2} />);
    const status = screen.getByRole('status');
    expect(status.textContent).toContain('creationCanvas.sync.state.needsRole');
    expect(status.textContent).not.toContain('creationCanvas.sync.state.unbound');
    expect(status.textContent).toMatch(/creationCanvas\.sync\.pending 2/);
  });

  it('regression: a change the server refused for good is said, and the board does not read as saved', () => {
    render(<CanvasSyncStatus state="unbound" heldFor="refusal" pending={0} />);
    const status = screen.getByRole('status');
    expect(status.textContent).toBe('creationCanvas.sync.state.refused');
    expect(status).toHaveAttribute('aria-label', 'creationCanvas.sync.state.refused');
  });

  it('regression: a session deleted in the workspace is said, and that the notes are still here', () => {
    render(<CanvasSyncStatus state="unbound" heldFor="deleted" pending={0} />);
    expect(screen.getByRole('status').textContent).toBe('creationCanvas.sync.state.deleted');
  });

  it('keeps an outage calm: a held count is not an alert', () => {
    render(<CanvasSyncStatus state="held" pending={2} />);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('fits a phone: the chip may shrink to the viewport and never forces a horizontal scroll', () => {
    render(<CanvasSyncStatus state="offline" pending={12} />);
    const style = screen.getByRole('status').style;
    expect(style.maxWidth).toBe('calc(100vw - 32px)');
  });
});
