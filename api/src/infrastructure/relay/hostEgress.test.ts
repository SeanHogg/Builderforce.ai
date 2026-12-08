import { describe, expect, it } from 'vitest';
import { HostEgressBroker } from './hostEgress';

const open = (sent: unknown[] = []) => ({ isOpen: () => true, send: (f: unknown) => { sent.push(f); return true; } });

describe('HostEgressBroker', () => {
  it('answers 409 agent_host_offline without waiting when nothing is connected', async () => {
    const out = await new HostEgressBroker().request({}, { isOpen: () => false, send: () => false });
    expect(out).toEqual({ status: 409, body: { ok: false, delivered: false, error: 'agent_host_offline' } });
  });

  it('resolves a request with the matching host.egress.response frame', async () => {
    const broker = new HostEgressBroker();
    const sent: Array<Record<string, unknown>> = [];
    const pending = broker.request({ requestId: 'r1', url: 'https://x' }, open(sent));
    expect(sent[0]).toMatchObject({ type: 'host.egress.request', requestId: 'r1', url: 'https://x' });
    expect(broker.resolve(JSON.stringify({ type: 'host.egress.response', requestId: 'r1', response: { status: 200 } }))).toBe(true);
    expect(await pending).toEqual({ status: 200, body: { ok: true, delivered: true, response: { status: 200 } } });
  });

  it('consumes a late reply nobody is waiting for, and ignores other frames', () => {
    const broker = new HostEgressBroker();
    expect(broker.resolve(JSON.stringify({ type: 'host.egress.response', requestId: 'gone' }))).toBe(true);
    expect(broker.resolve(JSON.stringify({ type: 'chat.message' }))).toBe(false);
  });

  it('regression: a disconnect fails every waiter as agent_host_offline (409), not a success', async () => {
    const broker = new HostEgressBroker();
    const pending = broker.request({ requestId: 'r2' }, open());
    broker.failAll();
    expect(await pending).toEqual({ status: 409, body: { ok: false, delivered: false, error: 'agent_host_offline' } });
  });

  it('regression: a reply carrying an error is a 502, never ok:true with an empty payload', async () => {
    const broker = new HostEgressBroker();
    const pending = broker.request({ requestId: 'r3' }, open());
    broker.resolve(JSON.stringify({ type: 'host.egress.response', requestId: 'r3', error: 'blocked' }));
    expect(await pending).toEqual({ status: 502, body: { ok: false, delivered: true, error: 'blocked' } });
  });
});
