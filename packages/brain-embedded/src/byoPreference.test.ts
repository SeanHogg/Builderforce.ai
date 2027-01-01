import { expect, it, vi } from 'vitest';
import { createByoPreference } from './byoPreference';

it('retains only the newest offline edit across reload, replays a reset, and isolates identities', async () => {
  let who = 'tenant:user';
  let online = false;
  const store = new Map<string, unknown>();
  const send = vi.fn(async (_vendors: string[]) => { if (!online) throw new Error('offline'); });
  const open = () => createByoPreference({
    scope: () => who, read: (k) => store.get(k), write: async (k, v) => { store.set(k, v); },
    send, unreachable: () => !online,
  });
  const first = open();
  await first.save(['xai']);
  await first.save(['openai']);
  const second = open();
  expect(second.cached()).toEqual(['openai']);
  online = true;
  send.mockClear();
  who = 'tenant:other';
  await second.retry();
  expect(send).not.toHaveBeenCalled();
  expect(second.cached()).toEqual([]);
  who = 'tenant:user';
  await second.refresh(second.beginRead(), ['xai']);
  expect(send).toHaveBeenCalledWith(['openai']);
  await second.retry();
  expect(send).toHaveBeenCalledTimes(1);
  await second.save([]);
  expect(send).toHaveBeenLastCalledWith([]);
});

it('ignores stale reads after a successful edit, reset or newer read', async () => {
  let state: unknown;
  const order = createByoPreference({
    scope: () => 'one', read: () => state, write: async (_, value) => { state = value; },
    send: async () => undefined, unreachable: () => false,
  });
  for (const vendors of [['openai'], []]) {
    const old = order.beginRead();
    await order.save(vendors);
    await order.refresh(old, ['xai']);
    expect(order.cached()).toEqual(vendors);
  }
  const old = order.beginRead();
  await order.refresh(order.beginRead(), ['openai']);
  await order.refresh(old, ['xai']);
  expect(order.cached()).toEqual(['openai']);
});
