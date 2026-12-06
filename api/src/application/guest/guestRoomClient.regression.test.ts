import { beforeEach, describe, expect, it, vi } from 'vitest';

const report = vi.hoisted(() => vi.fn());
vi.mock('../observability/caughtErrorReporter', () => ({ reportCaughtError: report }));

import { openGuestRoom } from './guestRoomClient';
import type { Env } from '../../env';

beforeEach(() => report.mockReset());

function envAnswering(response: Response): Env {
  return {
    GUEST_ROOM: {
      idFromName: (name: string) => name,
      get: () => ({ fetch: async () => response }),
    },
  } as unknown as Env;
}

describe('guestRoomClient outbound JSON (D3)', () => {
  it('regression: a room that answers OK with a non-JSON body yields null AND is reported, no longer silently dropped', async () => {
    const out = await openGuestRoom(envAnswering(new Response('<html>oops</html>', { status: 200 })), 'ABC', 'v1', 'Ann', 'Room', 'canvas' as never);
    expect(out).toBeNull();
    expect(report).toHaveBeenCalledTimes(1);
    expect(report).toHaveBeenCalledWith(expect.any(Error), expect.objectContaining({ level: 'warning', context: { status: 200 } }));
  });

  it('a room that refuses (non-OK) is null without a report, as before', async () => {
    const out = await openGuestRoom(envAnswering(new Response('full', { status: 409 })), 'ABC', 'v1', 'Ann', 'Room', 'canvas' as never);
    expect(out).toBeNull();
    expect(report).not.toHaveBeenCalled();
  });
});
