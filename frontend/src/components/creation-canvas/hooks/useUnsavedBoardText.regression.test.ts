// @vitest-environment jsdom
/** Inviting to a board the server does not have yet answered a general failure: it says where the board stands instead. */
import { renderHook } from '@testing-library/react';
import type { EntityDestination } from '@builderforce/local-first';
import { beforeEach, expect, it, vi } from 'vitest';

const world = vi.hoisted(() => ({
  destination: { kind: 'bound', tenantId: '1' } as { kind: string; tenantId?: string },
  onDevice: true,
  accepted: false,
  mayPushBoards: true,
  runtime: { store: {} } as object | undefined,
  whenBoardAccepted: vi.fn(),
}));

vi.mock('@/lib/pendingWork', () => ({
  studioDestination: () => world.destination as EntityDestination,
  whenBoardAccepted: world.whenBoardAccepted,
}));
vi.mock('@/lib/localFirst/studioRuntime', () => ({ getStudioRuntime: async () => world.runtime }));
vi.mock('@/lib/localFirst/syncPushRole', () => ({ mayPushBoards: () => world.mayPushBoards }));
vi.mock('@/domains/canvas/infrastructure/localFirst/boardSyncOutcome', () => ({ isBoardOnDevice: async () => world.onDevice }));

import { useUnsavedBoardText } from './useUnsavedBoardText';

const ask = () => renderHook(() => useUnsavedBoardText('board-1')).result.current();

beforeEach(() => {
  world.destination = { kind: 'bound', tenantId: '1' };
  world.onDevice = true;
  world.accepted = false;
  world.mayPushBoards = true;
  world.runtime = { store: {} };
  world.whenBoardAccepted.mockReset().mockImplementation(async () => world.accepted);
});

it('has nothing to say once the server has the board', async () => {
  world.accepted = true;
  await expect(ask()).resolves.toBeUndefined();
  expect(world.whenBoardAccepted).toHaveBeenCalledWith('board-1');
});

it('regression: a board still on its way is named as not saved yet', async () => {
  await expect(ask()).resolves.toBe('creationCanvas.inviteBoardNotSaved');
});

it('names the role when the role is why the board is not saved', async () => {
  world.mayPushBoards = false;
  await expect(ask()).resolves.toBe('creationCanvas.sync.state.needsRole');
});

it('leaves the server to answer for a board this device does not hold, or cannot hold', async () => {
  world.onDevice = false;
  await expect(ask()).resolves.toBeUndefined();
  world.onDevice = true;
  world.runtime = undefined;
  await expect(ask()).resolves.toBeUndefined();
  world.destination = { kind: 'unbound' };
  await expect(ask()).resolves.toBeUndefined();
  expect(world.whenBoardAccepted).not.toHaveBeenCalled();
});
