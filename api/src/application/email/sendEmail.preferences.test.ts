import { beforeEach, describe, expect, it, vi } from 'vitest';

const prefs = vi.hoisted(() => ({ canSendLifecycleEmail: vi.fn(async () => true) }));
vi.mock('./emailPreferences', async (orig) => ({
  ...(await orig<typeof import('./emailPreferences')>()),
  canSendLifecycleEmail: prefs.canSendLifecycleEmail,
}));
vi.mock('./emailLocaleResolver', () => ({ resolveEmailLocale: vi.fn(async () => 'en') }));

import { DEFAULT_EMAIL_PREFERENCES } from './emailPreferences';
import { sendLifecycleEmail } from './sendEmail';

const env = { JWT_SECRET: 'secret', APP_URL: 'https://app.test' } as never;
const db = {} as never;

beforeEach(() => vi.clearAllMocks());

describe('sendLifecycleEmail with a pre-resolved preference', () => {
  it('regression: a handed-in preference means NO per-recipient preference read, and the template is rendered', async () => {
    const send = vi.fn(async () => {});
    const result = await sendLifecycleEmail(env, db, 'in@example.test', 'digests', send, { storedLocale: 'en', preferences: DEFAULT_EMAIL_PREFERENCES });
    expect(result).toBe('sent');
    expect(prefs.canSendLifecycleEmail).not.toHaveBeenCalled();
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('regression: an opted-out pre-resolved preference suppresses the send (the opt-out is still respected)', async () => {
    const send = vi.fn(async () => {});
    const optedOut = await sendLifecycleEmail(env, db, 'out@example.test', 'digests', send, { storedLocale: 'en', preferences: { ...DEFAULT_EMAIL_PREFERENCES, digests: false } });
    const global = await sendLifecycleEmail(env, db, 'gone@example.test', 'digests', send, { storedLocale: 'en', preferences: { ...DEFAULT_EMAIL_PREFERENCES, unsubscribedAll: true } });
    expect([optedOut, global]).toEqual(['suppressed', 'suppressed']);
    expect(send).not.toHaveBeenCalled();
    expect(prefs.canSendLifecycleEmail).not.toHaveBeenCalled();
  });

  it('without a handed-in preference the ordinary gate still decides (release digest behaviour unchanged)', async () => {
    prefs.canSendLifecycleEmail.mockResolvedValueOnce(false);
    const send = vi.fn(async () => {});
    expect(await sendLifecycleEmail(env, db, 'x@example.test', 'product_updates', send, { storedLocale: 'en' })).toBe('suppressed');
    expect(prefs.canSendLifecycleEmail).toHaveBeenCalledWith(env, db, 'x@example.test', 'product_updates');
    expect(send).not.toHaveBeenCalled();
  });

  it('the lifecycle template always receives its unsubscribe URL', async () => {
    const send = vi.fn(async (_ctx: { unsubscribeUrl: string }) => {});
    await sendLifecycleEmail(env, db, 'in@example.test', 'digests', send, { storedLocale: 'en', preferences: DEFAULT_EMAIL_PREFERENCES });
    expect(send.mock.calls[0]![0].unsubscribeUrl).toContain('/api/email-preferences/unsubscribe?token=');
  });
});
