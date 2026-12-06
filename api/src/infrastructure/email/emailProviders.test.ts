import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildProviderEntries, getEmailProvider, isEmailConfigured, OrderedEmailProvider } from './emailProviders';
import { EmailDeliveryError, type EmailProvider } from './emailProviderTypes';

afterEach(() => vi.unstubAllGlobals());

const message = { to: 'user@example.com', subject: 'Hello', html: '<p>Hi</p>' };
const okResponse = () => new Response('{}', { status: 200 });
const resendQuota = () => new Response(JSON.stringify({ name: 'daily_quota_exceeded' }), { status: 429 });

describe('provider chain order', () => {
  it('lists Cloudflare, then Resend, then SendPulse', () => {
    const entries = buildProviderEntries({
      SEND_EMAIL: { send: vi.fn() },
      RESEND_API_KEY: 're_test',
      SENDPULSE_API_KEY: 'sp_test',
    });
    expect(entries.map((entry) => entry.id)).toEqual(['cloudflare', 'resend', 'sendpulse']);
  });

  it('omits transports that are not configured and reports an unconfigured chain', () => {
    expect(buildProviderEntries({ RESEND_API_KEY: 're_test' }).map((entry) => entry.id)).toEqual(['resend']);
    expect(isEmailConfigured({})).toBe(false);
    expect(isEmailConfigured({ SEND_EMAIL: { send: vi.fn() } })).toBe(true);
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    expect(getEmailProvider({})).toBeNull();
  });
});

describe('ordered fallback', () => {
  it('delivers through Cloudflare first and never touches Resend', async () => {
    const send = vi.fn().mockResolvedValue({});
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    await getEmailProvider({ SEND_EMAIL: { send }, RESEND_API_KEY: 're_test' })!.send(message);

    expect(send).toHaveBeenCalledTimes(1);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('falls through Cloudflare -> Resend -> SendPulse, in order, on failure', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    const send = vi.fn().mockRejectedValue(new Error('sender domain not verified'));
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(resendQuota())
      .mockResolvedValueOnce(okResponse());
    vi.stubGlobal('fetch', fetchMock);

    await getEmailProvider({
      SEND_EMAIL: { send },
      RESEND_API_KEY: 're_test',
      SENDPULSE_API_KEY: 'sp_test',
    })!.send(message);

    expect(send).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls.map((call) => call[0])).toEqual([
      'https://api.resend.com/emails',
      'https://api.sendpulse.com/smtp/emails',
    ]);
  });

  it('falls from Cloudflare to Resend when Resend is the only other transport', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    const send = vi.fn().mockRejectedValue(new Error('rate limited'));
    const fetchMock = vi.fn().mockResolvedValueOnce(okResponse());
    vi.stubGlobal('fetch', fetchMock);

    await getEmailProvider({ SEND_EMAIL: { send }, RESEND_API_KEY: 're_test' })!.send(message);

    expect(fetchMock.mock.calls[0]![0]).toBe('https://api.resend.com/emails');
  });

  it('does not fall through a failure the entry says would fail everywhere', async () => {
    const first: EmailProvider = { send: vi.fn().mockRejectedValue(new Error('bad request')) };
    const second: EmailProvider = { send: vi.fn() };
    const chain = new OrderedEmailProvider([
      { id: 'resend', provider: first, fallsThrough: () => false },
      { id: 'sendpulse', provider: second, fallsThrough: () => false },
    ]);

    await expect(chain.send(message)).rejects.toThrow('bad request');
    expect(second.send).not.toHaveBeenCalled();
  });

  it('throws the last provider\'s failure when every entry falls through', async () => {
    const failing = (id: 'cloudflare' | 'sendpulse') => ({
      id,
      provider: { send: vi.fn().mockRejectedValue(new EmailDeliveryError(`${id} down`, id, 500)) } as EmailProvider,
      fallsThrough: () => true,
    });
    const chain = new OrderedEmailProvider([failing('cloudflare'), failing('sendpulse')]);

    await expect(chain.send(message)).rejects.toMatchObject({ provider: 'sendpulse' });
  });
});
