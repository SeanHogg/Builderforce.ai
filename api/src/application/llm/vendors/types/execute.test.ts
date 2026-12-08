import { afterEach, describe, expect, it, vi } from 'vitest';
import * as barrel from '../types';
import { executeChatCompletionStream, executeVendorPost } from './execute';
import { VendorFatalError, VendorRetryableError } from './errors';

afterEach(() => vi.unstubAllGlobals());

const reply = (status: number, body: string) => vi.stubGlobal('fetch', vi.fn(async () => new Response(body, { status })));

const post = () => executeVendorPost<string>({
  vendorId: 'acme', endpoint: 'https://x.test/v1', apiKey: 'k', model: 'm', body: {},
  logPrefix: 'vendors', authFailoverNoun: 'model', parseResponse: () => 'ok',
  onFatal: (v, _m, status, text) => { throw new VendorFatalError(v, status, text); },
});

describe('vendors/types barrel', () => {
  it('regression: still exposes every symbol the 142 importers read from ./types', () => {
    for (const name of [
      'VendorRetryableError', 'VendorFatalError', 'VendorSchemaError', 'WorkerSubrequestExhaustedError', 'RequestAbortedError',
      'CASCADE_STATUSES', 'AUTH_STATUSES', 'CAPACITY_LIMIT_MARKER', 'throwClassified4xx', 'throwWithUpstreamDiagnostic',
      'fetchWithVendorTimeout', 'executeVendorPost', 'executeChatCompletion', 'executeChatCompletionStream',
      'buildOpenAIChatBody', 'forwardCallOpts', 'pickUsage', 'parseOpenAIResponse', 'isEmptyChatResponse', 'observeUpstream',
      'DEFAULT_VENDOR_CALL_TIMEOUT_MS', 'MAX_VENDOR_CALL_TIMEOUT_MS', 'SCHEMA_TOO_COMPLEX_REASON',
    ]) expect(barrel, name).toHaveProperty(name);
  });
});

describe('shared status ladder', () => {
  it('regression: a cascade status is retryable with the upstream status', async () => {
    reply(503, 'down');
    await expect(post()).rejects.toMatchObject({ name: 'VendorRetryableError', status: 503 });
  });

  it('regression: a capacity body on a 403 wins over the auth bucket and is a 429', async () => {
    reply(403, 'You have hit your weekly usage limit');
    await expect(post()).rejects.toMatchObject({ status: 429, message: expect.stringContaining('capacity/usage limit') });
  });

  it('regression: a non-streamed auth failure keeps its body in the message', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    reply(401, 'bad key');
    await expect(post()).rejects.toMatchObject({ status: 401, message: expect.stringContaining('auth 401: bad key') });
  });

  it('regression: a streamed auth failure carries the bare "auth <status>" message', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    reply(401, 'bad key');
    const err = await executeChatCompletionStream({ vendorId: 'openai', endpoint: 'https://x.test', apiKey: 'k', model: 'm', body: {} }).catch((e) => e);
    expect(err).toBeInstanceOf(VendorRetryableError);
    expect(err.message).toMatch(/401: auth 401$/);
  });

  it('regression: any other 4xx goes to the caller-supplied onFatal and carries a diagnostic', async () => {
    reply(400, '{"error":{"message":"bad shape"}}');
    const err = await post().catch((e) => e);
    expect(err).toBeInstanceOf(VendorFatalError);
    expect(err.diagnostic?.providerMessage).toBe('bad shape');
  });
});
