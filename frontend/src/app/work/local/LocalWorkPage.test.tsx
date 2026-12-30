// @vitest-environment jsdom
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const session = vi.hoisted(() => ({ mayPush: false, sync: vi.fn() }));

vi.mock('@/lib/localFirst/workManagementBoot', () => ({
  bootLocalWorkManagement: async () => ({
    work: {}, store: { subscribe: () => () => undefined }, deviceId: 'device', storage: 'durable', close: () => undefined,
  }),
}));
vi.mock('@/lib/localFirst/localWorkSurface', () => ({
  canSyncDeviceWork: () => true,
  deviceWorkNeedsRole: () => !session.mayPush,
  hasDeviceWorkAccount: () => true,
  createDeviceTicketWithChat: vi.fn(),
  readDeviceWork: async () => ({ projects: [], tickets: [] }),
  syncDeviceWork: session.sync,
}));

import { SESSION_RENEWED_EVENT } from '@/lib/auth';
import { LocalWorkPage } from './LocalWorkPage';

beforeEach(() => { session.mayPush = false; session.sync.mockReset().mockResolvedValue(false); });

describe('the device work page — Sync and the role', () => {
  it('regression: a role that may not push can sync, and is told which role is needed rather than to try again', async () => {
    render(<LocalWorkPage />);
    expect((await screen.findByTestId('local-work-needs-role')).textContent).toBe('localWork.syncNeedsRole');
    const sync = screen.getByTestId<HTMLButtonElement>('local-work-sync');
    fireEvent.click(sync);
    expect(session.sync).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(sync.disabled).toBe(false));
    expect(screen.getByTestId('local-work-needs-role')).toBeTruthy();
    expect(screen.queryByText('localWork.syncHeld')).toBeNull();
  });

  it('drops the role message once a renewal in this tab brings a role that may push', async () => {
    render(<LocalWorkPage />);
    await screen.findByTestId('local-work-needs-role');
    session.mayPush = true;
    act(() => { window.dispatchEvent(new Event(SESSION_RENEWED_EVENT)); });
    expect(await screen.findByTestId('local-work-sync')).toBeTruthy();
    expect(screen.queryByTestId('local-work-needs-role')).toBeNull();
  });
});
