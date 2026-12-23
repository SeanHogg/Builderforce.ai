import { describe, expect, it, vi } from 'vitest';
import { assertSupportedRelayUrl, DEFAULT_RELAY_URL, explainRelayFailure, isSupportedRelayUrl } from './relayDiagnosis';

const DID_NOT_START = new Error('The preview relay at https://preview.builderforce.ai did not start.');

describe('isSupportedRelayUrl', () => {
  it('regression: the default relay is a PATH on the shared preview host, never its bare root', () => {
    expect(isSupportedRelayUrl(DEFAULT_RELAY_URL)).toBe(true);
    expect(new URL(DEFAULT_RELAY_URL).pathname).toBe('/__bfwc/relay.html');
  });

  it('accepts a path on the shared host and on an app sibling host (<key>-preview)', () => {
    expect(isSupportedRelayUrl('https://preview.builderforce.ai/__bfwc/relay.html')).toBe(true);
    expect(isSupportedRelayUrl('https://abc123-preview.builderforce.ai/__bfwc/relay.html')).toBe(true);
    expect(isSupportedRelayUrl('http://localhost:8787/__bfwc/relay.html')).toBe(true);
  });

  it('regression: refuses a nested <name>.preview host, the bare root, plain http and garbage', () => {
    expect(isSupportedRelayUrl('https://abc.preview.builderforce.ai/__bfwc/relay.html')).toBe(false);
    expect(isSupportedRelayUrl('https://preview.builderforce.ai/')).toBe(false);
    expect(isSupportedRelayUrl('https://preview.builderforce.ai')).toBe(false);
    expect(isSupportedRelayUrl('http://preview.builderforce.ai/__bfwc/relay.html')).toBe(false);
    expect(isSupportedRelayUrl('not a url')).toBe(false);
    expect(() => assertSupportedRelayUrl('https://abc.preview.builderforce.ai/__bfwc/relay.html')).toThrow(/not a supported form/);
  });
});

describe('explainRelayFailure', () => {
  it('regression: a relay that "did not start" and whose page cannot be fetched says the request never got an answer, naming the page', async () => {
    const fetchFn = vi.fn(async () => { throw new TypeError('Failed to fetch'); }) as unknown as typeof fetch;
    const explained = await explainRelayFailure(DID_NOT_START, DEFAULT_RELAY_URL, fetchFn) as Error;
    expect(explained.message).toContain(DEFAULT_RELAY_URL);
    expect(explained.message).toContain('could not be reached');
    expect(explained.message).toContain('Failed to fetch');
    expect(explained.cause).toBe(DID_NOT_START);
    // The probe is of the exact relay page (a path), never the host's bare root.
    expect(fetchFn).toHaveBeenCalledWith(DEFAULT_RELAY_URL, expect.objectContaining({ mode: 'no-cors', cache: 'no-store' }));
  });

  it('regression: a host that answers is not claimed to have served the page (an opaque answer may be a 404/5xx)', async () => {
    const fetchFn = vi.fn(async () => new Response(null, { status: 404 })) as unknown as typeof fetch;
    const explained = await explainRelayFailure(DID_NOT_START, DEFAULT_RELAY_URL, fetchFn) as Error;
    expect(explained.message).toContain('The preview host answered');
    expect(explained.message).toContain('may be missing or failing');
    expect(explained.message).toContain('service-worker handshake timed out');
    expect(explained.message).not.toContain('loaded');
  });

  it('a probe that never answers is reported as no answer in time', async () => {
    const fetchFn = vi.fn((_url: string, init?: RequestInit) => new Promise((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
    })) as unknown as typeof fetch;
    const explained = await explainRelayFailure(DID_NOT_START, DEFAULT_RELAY_URL, fetchFn, 5) as Error;
    expect(explained.message).toContain('no answer within');
  });

  it('returns any other boot failure unchanged, without probing', async () => {
    const other = new Error('service workers are disabled');
    const fetchFn = vi.fn() as unknown as typeof fetch;
    expect(await explainRelayFailure(other, DEFAULT_RELAY_URL, fetchFn)).toBe(other);
    expect(fetchFn).not.toHaveBeenCalled();
  });
});
