import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import en from '@/i18n/messages/en.json';
import { KEEP_PENDING_REMOVAL_PATCH, PendingRemovalNotice } from './PendingRemovalNotice';

// The global mock echoes keys; these assert the real English copy, so a missing key fails too.
vi.unmock('next-intl');

const pending = { by: 'content', name: 'Content agent', at: '2026-12-13T00:00:00.000Z' };

function renderNotice(data: Record<string, unknown>, onAccept = vi.fn(), onKeep = vi.fn()) {
  render(
    <NextIntlClientProvider locale="en" messages={en}>
      <PendingRemovalNotice id="obj-1" data={{ title: 'Launch plan', ...data }} onAccept={onAccept} onKeep={onKeep} />
    </NextIntlClientProvider>,
  );
  return { onAccept, onKeep };
}

describe('PendingRemovalNotice', () => {
  it('renders nothing when the object has no pending removal', () => {
    renderNotice({});
    expect(screen.queryByRole('group')).toBeNull();
  });

  it('names the agent that wants to remove the object', () => {
    renderNotice({ pendingRemoval: pending });
    expect(screen.getByText('Content agent wants to remove this')).toBeTruthy();
  });

  it('regression: accepting a pending removal removes the object', () => {
    const { onAccept, onKeep } = renderNotice({ pendingRemoval: pending });
    fireEvent.click(screen.getByRole('button', { name: 'Accept removal of Launch plan' }));
    expect(onAccept).toHaveBeenCalledWith('obj-1');
    expect(onKeep).not.toHaveBeenCalled();
  });

  it('keeping the object asks to clear the pendingRemoval mark and removes nothing', () => {
    const { onAccept, onKeep } = renderNotice({ pendingRemoval: pending });
    fireEvent.click(screen.getByRole('button', { name: 'Keep Launch plan in the session' }));
    expect(onKeep).toHaveBeenCalledWith('obj-1');
    expect(onAccept).not.toHaveBeenCalled();
    expect(KEEP_PENDING_REMOVAL_PATCH).toEqual({ pendingRemoval: undefined });
  });
});
