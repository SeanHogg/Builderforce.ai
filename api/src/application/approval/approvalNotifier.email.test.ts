import { afterEach, describe, expect, it, vi } from 'vitest';

const listTenantRecipients = vi.fn(async () => [
  { userId: 'u1', email: 'owner@example.com' },
  { userId: 'u2', email: 'manager@example.com' },
]);
vi.mock('../tenant/tenantRecipients', () => ({
  listTenantRecipients: (...args: unknown[]) => (listTenantRecipients as (...a: unknown[]) => unknown)(...args),
}));
vi.mock('../observability/caughtErrorReporter', () => ({ reportCaughtError: vi.fn() }));

const { notifyApprovalRequested, sendEmailNotification, emailNotificationsEnabled, getManagerEmails } =
  await import('./approvalNotifier');

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const approval = { tenantId: 7, approvalId: 'a1', kind: 'approval', actionType: 'deploy', description: 'Ship it' };

describe('regression: approval notification goes through the provider chain', () => {
  it('sends one message per manager through the Cloudflare binding, with no direct Resend call', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const send = vi.fn().mockResolvedValue({});

    await notifyApprovalRequested(
      { SEND_EMAIL: { send }, APP_URL: 'https://app.example.com/' },
      {} as never,
      approval,
    );

    expect(send).toHaveBeenCalledTimes(2);
    expect(send.mock.calls.map((call) => (call[0] as { to: string }).to)).toEqual([
      'owner@example.com', 'manager@example.com',
    ]);
    expect((send.mock.calls[0]![0] as { html: string }).html).toContain('https://app.example.com/approvals/a1');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('falls back to Resend through the chain when Cloudflare fails', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    const fetchMock = vi.fn().mockImplementation(async () => new Response('{}', { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const send = vi.fn().mockRejectedValue(new Error('not verified'));

    await notifyApprovalRequested({ SEND_EMAIL: { send }, RESEND_API_KEY: 're_test' }, {} as never, approval);

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[0]![0]).toBe('https://api.resend.com/emails');
  });

  it('does nothing when no transport is configured', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    listTenantRecipients.mockClear();

    await notifyApprovalRequested({}, {} as never, approval);

    expect(emailNotificationsEnabled({})).toBe(false);
    expect(listTenantRecipients).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('sendEmailNotification', () => {
  it('keeps going when one recipient fails', async () => {
    const send = vi.fn()
      .mockRejectedValueOnce(new Error('bounce'))
      .mockResolvedValueOnce({});
    vi.spyOn(console, 'log').mockImplementation(() => undefined);

    await sendEmailNotification({ SEND_EMAIL: { send } }, ['a@example.com', 'b@example.com'], 'Subject', '<p>x</p>');

    expect(send).toHaveBeenCalledTimes(2);
  });
});

describe('getManagerEmails', () => {
  it('resolves the owner and manager audience through the one recipient query', async () => {
    await expect(getManagerEmails({} as never, 7)).resolves.toEqual(['owner@example.com', 'manager@example.com']);
    expect(listTenantRecipients).toHaveBeenCalledWith({}, 7);
  });
});
