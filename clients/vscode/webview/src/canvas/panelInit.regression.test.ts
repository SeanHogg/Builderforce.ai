import { expect, it, vi } from 'vitest';
import type { InitData } from '../bridge/vscodeBridge';

const openLocalDraft = vi.hoisted(() => vi.fn((id: string) => id.replace(/^local-/, '')));
vi.mock('@/lib/localDrafts', () => ({ openLocalDraft }));

import { panelInit } from './panelInit';

/* regression: signed out, the editor's session was on no board of this device, so a demo stood where the person's own draft belongs. */
it('regression: the signed-out draft is opened on this device first, and a saved session is left as the host sent it', () => {
  const draft = { session: { id: 'local-a', title: 'Draft', durable: false } } as unknown as InitData;
  expect(panelInit(draft).session).toMatchObject({ id: 'a', title: 'Draft', durable: false });
  expect(openLocalDraft).toHaveBeenCalledTimes(1);
  const saved = { session: { id: 's1', durable: true } } as unknown as InitData, chat = {} as InitData;
  expect(panelInit(saved)).toBe(saved);
  expect(panelInit(chat)).toBe(chat);
  expect(openLocalDraft).toHaveBeenCalledTimes(1);
});
