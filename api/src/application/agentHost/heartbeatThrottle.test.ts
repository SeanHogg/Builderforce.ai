import { describe, expect, it } from 'vitest';
import {
  heartbeatPayloadFingerprint,
  readHeartbeatState,
  rememberHeartbeatWrite,
  throttledWriteDue,
} from './heartbeatThrottle';

const NOW = 1_700_000_000_000;

describe('heartbeat write throttle', () => {
  it('the shared rule: unknown or past-throttle writes, a recent write skips unless changed', () => {
    expect(throttledWriteDue({ lastWrittenAtMs: null, throttleMs: 1000, now: NOW })).toBe(true);
    expect(throttledWriteDue({ lastWrittenAtMs: NOW - 1000, throttleMs: 1000, now: NOW })).toBe(true);
    expect(throttledWriteDue({ lastWrittenAtMs: NOW - 999, throttleMs: 1000, now: NOW })).toBe(false);
    expect(throttledWriteDue({ lastWrittenAtMs: NOW - 999, throttleMs: 1000, changed: true, now: NOW })).toBe(true);
  });

  it('fingerprints an empty beat as liveness-only', () => {
    expect(heartbeatPayloadFingerprint(undefined, null)).toBeNull();
    expect(heartbeatPayloadFingerprint('[]', null)).not.toBeNull();
  });

  it('remembers the last write (time + payload) so a beat needs no database read', async () => {
    const fp = heartbeatPayloadFingerprint('["chat"]', { machineName: 'box' });
    expect(await readHeartbeatState(undefined, 42)).toBeNull();
    await rememberHeartbeatWrite(undefined, 42, fp, null, NOW);
    const state = await readHeartbeatState(undefined, 42);
    expect(state).toEqual({ fingerprint: fp, writtenAtMs: NOW });
    // A liveness-only write refreshes the time but keeps the payload fingerprint.
    await rememberHeartbeatWrite(undefined, 42, null, state, NOW + 1000);
    expect(await readHeartbeatState(undefined, 42)).toEqual({ fingerprint: fp, writtenAtMs: NOW + 1000 });
  });
});
