import { describe, expect, it } from 'vitest';
import { isAgentHostOnline } from './onlineStatus';

describe('isAgentHostOnline', () => {
  const now = new Date('2026-06-06T12:00:00Z').getTime();
  const longAgo = new Date(now - 6 * 60 * 60 * 1000);

  it('is online when the relay holds the connection and the host has been seen', () => {
    expect(isAgentHostOnline({ connected: true, lastSeenAt: new Date(now) })).toBe(true);
  });

  it('has no staleness window: a long-attached host stays online (the heartbeat no longer writes the row)', () => {
    expect(isAgentHostOnline({ connected: true, lastSeenAt: longAgo })).toBe(true);
  });

  it('is offline when not connected', () => {
    expect(isAgentHostOnline({ connected: false, lastSeenAt: new Date(now) })).toBe(false);
  });

  it('is offline when it was never seen', () => {
    expect(isAgentHostOnline({ connected: true, lastSeenAt: null })).toBe(false);
  });

  it('accepts Date and string lastSeenAt forms', () => {
    expect(isAgentHostOnline({ connected: true, lastSeenAt: new Date(now - 1000).toISOString() })).toBe(true);
  });

  it('regression: a recent connectedAt does not make a disconnected host online (no legacy connectedAt branch)', () => {
    // `connectedAt` is not even part of the liveness input any more; a caller that still has it on
    // the row passes the row through and `connected` alone decides.
    const row = { connected: false, connectedAt: new Date(now), lastSeenAt: new Date(now) };
    expect(isAgentHostOnline(row)).toBe(false);
  });
});
