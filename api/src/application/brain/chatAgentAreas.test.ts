import { expect, it, vi } from 'vitest';

vi.mock('./chatTicketAccess', () => ({ accessibleChat: async () => ({ id: 7 }) }));
vi.mock('./chatCacheVersions', () => ({ bumpChatStructure: async () => undefined }));

import { listChatAgents } from './chatAgents';

it('regression: a chat names its agents with the area each was given, in the one read that names them', async () => {
  const where = vi.fn(async () => [
    { id: 'w-1', name: 'Ada', builtinKind: null, area: 'reach' },
    { id: 'w-2', name: 'Bo', builtinKind: null, area: 'elsewhere' },
  ]);
  const db = { select: () => ({ from: () => ({ where }) }) };
  const list = async () => ['w-1', 'w-2', 'gone'].map((agentRef) => ({ id: `a-${agentRef}`, agentRef }));
  const agents = await listChatAgents({ db, assignments: { list } } as never, 3, 7, 'u-1');
  expect(agents).toMatchObject([
    { agentRef: 'w-1', name: 'Ada', area: 'reach' },
    { agentRef: 'w-2', name: 'Bo', area: null },
    { agentRef: 'gone', name: 'gone', area: null },
  ]);
  expect(where).toHaveBeenCalledTimes(1);
});

it('regression: a built-in seat nobody fills is listed by its own name and area', async () => {
  const db = { select: () => ({ from: () => ({ where: async () => [] }) }) };
  const list = async () => [{ id: 'a-1', agentRef: 'seat:finance' }];
  expect(await listChatAgents({ db, assignments: { list } } as never, 3, 7, 'u-1')).toMatchObject([{ agentRef: 'seat:finance', name: 'CFO', builtinKind: 'cfo', area: 'measure' }]);
});
