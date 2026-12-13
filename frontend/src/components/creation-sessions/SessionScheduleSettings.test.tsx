import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import en from '@/i18n/messages/en.json';
import { ApiRequestError } from '@/lib/apiClient';

const get = vi.hoisted(() => vi.fn());
const set = vi.hoisted(() => vi.fn());
vi.mock('@/lib/creationSessionScheduleApi', () => ({ creationSessionScheduleApi: { get, set } }));

import { SessionScheduleSettings } from './SessionScheduleSettings';

const grants = { name: 'g', autonomy: 'supervised', agents: [], externalActions: [], alwaysApprove: [], sources: [], ceiling: {} };
const schedule = { enabled: true, everyMinutes: 60, timezone: 'UTC' };
const approval = (fingerprint: string) => ({ fingerprint, grants, approvedBy: 'u1', approvedAt: '2026-12-12T00:00:00.000Z' });
const view = (stored: ReturnType<typeof approval> | null, declaredFingerprint = 'fp-1') => ({
  schedule, nextRunAt: null, lastRun: null, entitled: true, grantApproval: stored,
  declaredGrants: { grants, fingerprint: declaredFingerprint }, objectSchedules: [],
});

function renderSettings() {
  render(
    <NextIntlClientProvider locale="en" messages={en}>
      <SessionScheduleSettings sessionId="s1" />
    </NextIntlClientProvider>,
  );
}
const save = async () => {
  fireEvent.click(await screen.findByRole('button', { name: 'sessionSchedule.save' }));
};

beforeEach(() => {
  get.mockReset();
  set.mockReset();
});

describe('SessionScheduleSettings — saving grant approvals', () => {
  it('regression: a save with a still-current approval sends undefined, so the stored approval is not re-stamped', async () => {
    get.mockResolvedValue(view(approval('fp-1')));
    set.mockResolvedValue(view(approval('fp-1')));
    renderSettings();
    await save();
    await waitFor(() => expect(set).toHaveBeenCalledTimes(1));
    expect(set.mock.calls[0]![2]).toBeUndefined();
  });

  it('an approval taken of an older set is re-submitted with the declared set\'s fingerprint', async () => {
    get.mockResolvedValue(view(approval('fp-old'), 'fp-new'));
    set.mockResolvedValue(view(approval('fp-new'), 'fp-new'));
    renderSettings();
    await save();
    await waitFor(() => expect(set).toHaveBeenCalledTimes(1));
    expect(set.mock.calls[0]![2]).toMatchObject({ fingerprint: 'fp-new' });
  });
});

describe('SessionScheduleSettings — the 409 answers are worded in the catalog, never the server\'s English', () => {
  it.each([
    ['grants_changed', 'sessionSchedule.grantsChanged'],
    ['grants_unknown', 'sessionSchedule.grantsUnreadable'],
  ])('regression: %s shows %s', async (code, key) => {
    get.mockResolvedValue(view(null));
    set.mockRejectedValue(new ApiRequestError('SERVER ENGLISH: the grants changed', 409, code));
    renderSettings();
    await save();
    expect(await screen.findByRole('alert')).toHaveTextContent(key);
    expect(screen.queryByText(/SERVER ENGLISH/)).toBeNull();
  });
});
