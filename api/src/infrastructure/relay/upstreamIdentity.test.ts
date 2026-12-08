import { describe, expect, it } from 'vitest';
import { readUpstreamIdentity } from './upstreamIdentity';

describe('readUpstreamIdentity', () => {
  it('reads the host id from the canonical path and the key from the Bearer header', () => {
    const request = new Request('https://x/api/agent-hosts/5/upstream', { headers: { Authorization: 'Bearer secret' } });
    expect(readUpstreamIdentity(new URL(request.url), request)).toEqual({ agentHostId: 5, apiKey: 'secret', gates: null });
  });

  it('regression: legacy mounts (claws, agentNodes, agentHosts) still yield the host id', () => {
    for (const mount of ['claws', 'agentNodes', 'agentHosts']) {
      expect(readUpstreamIdentity(new URL(`https://x/api/${mount}/9/upstream`), undefined).agentHostId).toBe(9);
    }
  });

  it('falls back to ?key= and reads the declared gates level; omits what the request lacks', () => {
    expect(readUpstreamIdentity(new URL('https://x/other?key=k&gates=class'), undefined)).toEqual({ apiKey: 'k', gates: 'class' });
  });
});
