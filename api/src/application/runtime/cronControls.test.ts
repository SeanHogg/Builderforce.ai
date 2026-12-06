import { describe, expect, it, vi } from 'vitest';
import { cronSweepEnabled, readCronControls, writeCronControl } from './cronControls';

describe('operation controls', () => {
  it('defaults every unmentioned operation on, and honours an explicit off', () => {
    expect(cronSweepEnabled({}, 'manager')).toBe(true);
    expect(cronSweepEnabled({ manager: false }, 'manager')).toBe(false);
    expect(cronSweepEnabled({ manager: false }, 'demo-reseed')).toBe(true);
  });

  it('fails open when KV is absent or contains invalid data', async () => {
    expect(await readCronControls({})).toEqual({});
    const get = vi.fn().mockResolvedValue(['not', 'a map']);
    expect(await readCronControls({ AUTH_CACHE_KV: { get } as unknown as KVNamespace })).toEqual({});
  });

  it('persists one switch without losing the others', async () => {
    const put = vi.fn();
    const kv = { get: vi.fn().mockResolvedValue({ manager: false }), put } as unknown as KVNamespace;
    const result = await writeCronControl({ AUTH_CACHE_KV: kv }, 'pr-ticket-reconciler', false);
    expect(result).toEqual({ manager: false, 'pr-ticket-reconciler': false });
    expect(put).toHaveBeenCalledWith('cron-controls:v1', JSON.stringify(result));
  });
});
