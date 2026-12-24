import { describe, expect, it, vi } from 'vitest';
import { hubLfsDigests } from './hubLfsDigests.js';

describe('hubLfsDigests releases a refused page', () => {
  it("regression: a failed tree call's body is cancelled before the refusal propagates", async () => {
    const cancel = vi.fn(async () => undefined);
    const body = new ReadableStream<Uint8Array>({ cancel });
    const fetchImpl = vi.fn(async (_input: string, _init: RequestInit) => new Response(body, { status: 503 }));
    await expect(hubLfsDigests('org/model', fetchImpl)).rejects.toThrow('hub_lfs_lookup_failed: HTTP 503 for org/model');
    expect(cancel).toHaveBeenCalledTimes(1);
  });
});
