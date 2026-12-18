import { describe, expect, it } from 'vitest';
import { maskDigitRuns, maskEmails, redactPrivateData, redactSecretsAndPrivateData } from './redactPrivateData';

describe('redactPrivateData', () => {
  it('scrubs URLs, e-mail addresses, separated phone numbers, IPv4 and full IPv6', () => {
    expect(redactPrivateData('see http://10.0.0.1:8080/x and call (415) 555-0134')).toBe('see <url> and call <phone>');
    expect(redactPrivateData('paged jane.doe@acme.example from 10.20.30.40 and 2001:0db8:0000:0000:0000:0000:0000:0001'))
      .toBe('paged <email> from <ip> and <ip>');
  });

  it('regression: a bare FQDN with no scheme is a host; a version, a file name and a member path are not', () => {
    expect(redactPrivateData('the pool on db-prod-3.acme.internal ran dry')).toBe('the pool on <host> ran dry');
    expect(redactPrivateData('failover to api.acme.com.')).toBe('failover to <host>.');
    expect(redactPrivateData('version 3.2 and v1.2.3 shipped')).toBe('version 3.2 and v1.2.3 shipped');
    expect(redactPrivateData('edit package.json and app.config.ts; read this.pool.max')).toBe('edit package.json and app.config.ts; read this.pool.max');
  });

  it('regression: an unseparated E.164 number is a phone; a short number or ticket id is not', () => {
    expect(redactPrivateData('on-call +14155550134 was paged')).toBe('on-call <phone> was paged');
    expect(redactPrivateData('HTTP 503 on ticket #12345')).toBe('HTTP 503 on ticket #12345');
  });

  it('regression: compressed IPv6 is an address; a lone `::` and a code path are not', () => {
    expect(redactPrivateData('bound fe80::1 and 2001:db8::5 and ::1')).toBe('bound <ip> and <ip> and <ip>');
    expect(redactPrivateData('called Vec::new and std::move; a :: b')).toBe('called Vec::new and std::move; a :: b');
  });

  it('scrubs the caller’s private terms verbatim, longest first, and ignores terms too short to be safe', () => {
    expect(redactPrivateData('ticket FD-99812 (FD-99812-a) raised', ['FD-99812', 'FD-99812-a', 'ab'])).toBe('ticket <private> (<private>) raised');
    expect(redactPrivateData('Remediation tasks #12 and version 3.2 shipped', ['ab'])).toBe('Remediation tasks #12 and version 3.2 shipped');
  });

  it('redactSecretsAndPrivateData removes credentials as well', () => {
    const token = `ghp_${'Zx9Yw8Vu7T'.repeat(4)}`;
    const out = redactSecretsAndPrivateData(`token ${token} on db-prod-3.acme.internal`);
    expect(out).not.toContain(token);
    expect(out).toContain('<host>');
  });
});

describe('the campaign sender’s primitives', () => {
  it('maskEmails and maskDigitRuns keep the sender’s placeholders and keep short numbers', () => {
    const message = "the 'to' number +1 (415) 555-0100 for ops@acme is invalid (21211)";
    expect(maskDigitRuns(maskEmails(message, '<email>'), '<number>')).toBe("the 'to' number <number> for <email> is invalid (21211)");
  });
});
