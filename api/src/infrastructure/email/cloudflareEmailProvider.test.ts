import { describe, expect, it, vi } from 'vitest';
import {
  buildCloudflareMessage, CloudflareEmailProvider, htmlToPlainText,
} from './cloudflareEmailProvider';
import { EmailDeliveryError } from './emailProviderTypes';

const from = 'Builderforce <notifications@builderforce.ai>';
const message = { to: 'user@example.com', subject: 'Welcome', html: '<h1>Hi</h1><p>Tom &amp; Jerry</p>' };

describe('buildCloudflareMessage', () => {
  it('builds a valid message: named sender, recipient, subject, html and a text alternative', () => {
    expect(buildCloudflareMessage(message, from)).toEqual({
      from: { name: 'Builderforce', email: 'notifications@builderforce.ai' },
      to: 'user@example.com',
      subject: 'Welcome',
      html: message.html,
      text: 'Hi\nTom & Jerry',
    });
  });

  it('honours a per-message From over the default', () => {
    const built = buildCloudflareMessage({ ...message, from: 'Acme <hello@acme.test>' }, from);
    expect(built.from).toEqual({ name: 'Acme', email: 'hello@acme.test' });
  });
});

describe('htmlToPlainText', () => {
  it('drops style blocks and tags and decodes entities', () => {
    expect(htmlToPlainText('<style>p{}</style><p>a &lt; b</p><p>c</p>')).toBe('a < b\nc');
  });
});

describe('CloudflareEmailProvider', () => {
  it('sends the built message through the send_email binding', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    const send = vi.fn().mockResolvedValue({});
    await new CloudflareEmailProvider({ send }, from).send(message);
    expect(send).toHaveBeenCalledWith(buildCloudflareMessage(message, from));
  });

  it('wraps a binding failure as a bounded EmailDeliveryError for the cloudflare provider', async () => {
    const send = vi.fn().mockRejectedValue(Object.assign(new Error('x'.repeat(5_000)), { code: 'E_SENDER_NOT_VERIFIED' }));
    const error = await new CloudflareEmailProvider({ send }, from).send(message).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(EmailDeliveryError);
    expect(error).toMatchObject({ provider: 'cloudflare', status: null, code: 'E_SENDER_NOT_VERIFIED' });
    expect((error as Error).message.length).toBeLessThan(1_600);
  });
});
