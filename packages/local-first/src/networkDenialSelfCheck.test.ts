import { describe, expect, it } from 'vitest';
import { checkNetworkDenial, type NetworkDenialOutcome, type NetworkDenialSelfCheckHost } from './networkDenialSelfCheck.js';
import { PlatformAccessDenied } from './policy.js';

function host(overrides: Partial<NetworkDenialSelfCheckHost> = {}) {
  const account = { attempted: 0, blocked: 0 };
  const lines: [NetworkDenialOutcome, string][] = [];
  const base: NetworkDenialSelfCheckHost = {
    label: 'Host network-denial self-check',
    pushUrl: 'https://platform.test/push',
    probeUrl: 'https://other.test/health',
    permitted: () => null,
    push: async () => {
      account.blocked += 1;
      throw new PlatformAccessDenied('synchronize');
    },
    probe: async () => undefined,
    account: () => account,
    passReason: 'refused before the network',
    log: (line, outcome) => { lines.push([outcome, line]); },
  };
  return { account, lines, host: { ...base, ...overrides } };
}

describe('checkNetworkDenial', () => {
  it('verifies a refused push, reading a live account object before and after', async () => {
    const h = host();
    expect(await checkNetworkDenial(h.host)).toEqual({
      ran: true, verified: true, skipped: false, reason: 'refused before the network', attemptedDelta: 0, blockedDelta: 1, failures: [],
    });
    expect(h.lines).toEqual([['pass', 'Host network-denial self-check: PASS — refused platform requests never reached the network']]);
  });

  it('skips with the host\'s reason when the policy permits the platform, and sends nothing', async () => {
    let sent = 0;
    const h = host({ permitted: () => 'mode "hybrid" permits', push: async () => { sent += 1; } });
    expect(await checkNetworkDenial(h.host)).toMatchObject({ ran: true, skipped: true, verified: false, reason: 'mode "hybrid" permits' });
    expect(sent).toBe(0);
    expect(h.lines).toEqual([['skipped', 'Host network-denial self-check: skipped (mode "hybrid" permits)']]);
  });

  it('reports a policy that never resolved as not run', async () => {
    const h = host({ ready: async () => { throw new Error('no policy'); } });
    expect(await checkNetworkDenial(h.host)).toMatchObject({ ran: false, reason: 'policy never resolved: Error: no policy' });
    expect(h.lines[0]?.[0]).toBe('unresolved');
  });

  it('fails when the push gets out, fails for another reason, or moves the attempted count', async () => {
    const out = host();
    out.host.push = async () => { out.account.attempted += 1; };
    expect((await checkNetworkDenial(out.host)).failures).toEqual([
      'refused platform request to https://platform.test/push was not blocked',
      '1 platform request(s) reached the network while refused',
    ]);
    expect(out.lines[0]?.[0]).toBe('fail');
    const other = await checkNetworkDenial(host({ push: async () => { throw new Error('offline'); } }).host);
    expect(other.reason).toBe('platform request failed with Error: offline instead of PlatformAccessDenied');
  });

  it('fails only on the guard\'s own refusal of the probe, unwrapped by the host when its transport wraps errors', async () => {
    const refused = new PlatformAccessDenied('synchronize');
    const wrapped = new Error('transport', { cause: refused });
    const probe = async () => { throw wrapped; };
    expect((await checkNetworkDenial(host({ probe }).host)).verified).toBe(true);
    const report = await checkNetworkDenial(host({ probe, causeOf: (error) => (error as Error).cause }).host);
    expect(report.failures).toEqual(['non-platform probe https://other.test/health was refused by the guard']);
  });
});
