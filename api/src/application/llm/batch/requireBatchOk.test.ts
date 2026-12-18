import { describe, expect, it } from 'vitest';
import { requireBatchOk } from './batchVendorPort';

// `requireBatchOk` replaces the private `requireOk` each batch adapter (anthropic, openai) kept.

describe('requireBatchOk', () => {
  it('regression: an ok response is returned as-is, its body unread', async () => {
    const resp = new Response('{"id":"b1"}', { status: 200 });
    await expect(requireBatchOk(resp, 'openai', 'create')).resolves.toBe(resp);
    expect(resp.bodyUsed).toBe(false);
  });

  it('regression: a non-ok response throws "<vendor> batch <what> HTTP <status>: <first 300 chars>"', async () => {
    const body = 'x'.repeat(300) + 'TAIL';
    await expect(requireBatchOk(new Response(body, { status: 500 }), 'anthropic', 'submit'))
      .rejects.toThrow(new Error(`anthropic batch submit HTTP 500: ${'x'.repeat(300)}`));
    await expect(requireBatchOk(new Response('nope', { status: 404 }), 'openai', 'file content'))
      .rejects.toThrow(new Error('openai batch file content HTTP 404: nope'));
  });

  it('regression: an empty error body still names the vendor, step and status', async () => {
    await expect(requireBatchOk(new Response('', { status: 503 }), 'openai', 'poll'))
      .rejects.toThrow(new Error('openai batch poll HTTP 503: '));
  });
});
