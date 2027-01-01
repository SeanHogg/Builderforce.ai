// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { InitData } from '../bridge/vscodeBridge';
import { act, cleanup, renderHook } from './reactHarness.test-util';

vi.mock('../bridge/vscodeBridge', () => ({ onIntent: () => () => {} }));

import { useState } from 'react';
import { useCanvasPlaces } from './useCanvasPlaces';

const mail = { id: 'canvas:mail', title: 'Spring mail', kind: 'emailCampaign' };
const init = (over: Partial<InitData> = {}) => ({ signedIn: true, tenantId: 1, baseUrl: 'https://api.test', labels: {}, session: { id: 's1' }, ...over }) as unknown as InitData;
const settle = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
const mount = (loadObjects: () => Promise<{ objects: (typeof mail)[] }>) => {
  let push!: (next: InitData) => void;
  const ports = { loadObjects };
  const view = renderHook(() => { const [now, set] = useState(init()); push = set; return useCanvasPlaces(now, ports); });
  return { ...view, push: (next: InitData) => act(() => push(next)) };
};

beforeEach(() => { vi.spyOn(console, 'warn').mockImplementation(() => undefined); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

it('regression: another init push neither empties the places nor reads them again; another session does', async () => {
  const load = vi.fn(async () => ({ objects: [mail] }));
  const { result, push } = mount(load);
  await settle();
  push(init({ labels: { a: 'b' }, session: { id: 's1' } as InitData['session'] }));
  expect(result.current.objects).toEqual([mail]);
  expect(load).toHaveBeenCalledOnce();
  push(init({ session: { id: 's2' } as InitData['session'] }));
  expect(result.current.objects).toEqual([]);
  await settle();
  expect(load).toHaveBeenCalledTimes(2);
});

it('regression: a refresh that fails keeps the last board and says so, until one works', async () => {
  const load = vi.fn(async () => ({ objects: [mail] }));
  const { result } = mount(load);
  await settle();
  load.mockRejectedValueOnce(new Error('offline'));
  act(() => { window.dispatchEvent(new Event('focus')); });
  await settle();
  expect(result.current.objects).toEqual([mail]);
  expect(result.current.failed).toBe(true);
  act(() => result.current.retry());
  await settle();
  expect(result.current.failed).toBe(false);
});
