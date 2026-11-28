import { beforeEach, describe, expect, it, vi } from 'vitest';

const ports = vi.hoisted(() => ({
  record: vi.fn(async () => undefined),
  board: vi.fn<() => Promise<{ id: string } | null>>(),
  participants: vi.fn(async () => [
    { required: true, stageKey: 'review', roleName: 'QA' },
    { required: false, stageKey: 'review', roleName: 'Observer' },
  ]),
}));
vi.mock('../activity/activityLog', () => ({ recordActivity: ports.record }));
vi.mock('../swimlane/canonicalBoard', () => ({ findCanonicalBoard: ports.board }));
vi.mock('./ticketParticipants', () => ({
  TicketParticipantsService: class { listParticipants = ports.participants; },
}));

import { recordExplicitTicketHandoff } from './recordTicketHandoff';

const lanes = [{ key: 'build', isTerminal: false }, { key: 'review', isTerminal: false }];
const input = {
  tenantId: 7, segmentId: 'segment-a', taskId: 48, fromLane: 'build', toLane: 'review',
  actor: { type: 'cloud_agent' as const, ref: 'agent-1', name: 'Agent' },
};
const env = {} as never;

function database(projectId?: number) {
  const scope = vi.fn(() => ({ limit: async () => projectId ? [{ projectId }] : [] }));
  const select = vi.fn()
    .mockReturnValueOnce({ from: () => ({ where: scope }) })
    .mockReturnValueOnce({ from: () => ({ where: async () => lanes }) });
  return { db: { select } as never, scope };
}

beforeEach(() => {
  vi.clearAllMocks();
  ports.board.mockResolvedValue({ id: 'board-1' });
});

describe('recordExplicitTicketHandoff', () => {
  it('appends canonical manifest metadata using the authenticated actor', async () => {
    const { db } = database(3);
    await expect(recordExplicitTicketHandoff(env, db, input)).resolves.toEqual({ ok: true });
    expect(ports.record).toHaveBeenCalledExactlyOnceWith(env, db, expect.objectContaining({
      tenantId: 7, segmentId: 'segment-a', projectId: 3, actor: input.actor,
      verb: 'ticket.handoff', targetId: '48',
      metadata: { fromLane: 'build', toLane: 'review', toRole: 'QA', terminal: false },
    }));
  });

  it('rejects lanes from outside the board', async () => {
    await expect(recordExplicitTicketHandoff(env, database(3).db, { ...input, toLane: 'missing' }))
      .resolves.toMatchObject({ ok: false, status: 400 });
    expect(ports.record).not.toHaveBeenCalled();
  });

  it('rejects a ticket outside the supplied scope', async () => {
    await expect(recordExplicitTicketHandoff(env, database().db, input))
      .resolves.toMatchObject({ ok: false, status: 404 });
    expect(ports.board).not.toHaveBeenCalled();
    expect(ports.record).not.toHaveBeenCalled();
  });
});
