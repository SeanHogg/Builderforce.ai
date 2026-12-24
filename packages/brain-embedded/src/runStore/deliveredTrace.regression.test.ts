/**
 * regression: a Brain run's settled trace (the kernel's outcome-row `trace`) is kept on its cell and read back with
 * `getRunDeliveredTrace`, the way the bench drivers read the workflow spans, so the in-process bench hosts hand the efficiency
 * rules a measured trace instead of none. A new run on the same key clears the previous run's trace before its own settles.
 * Started through the real `startRun`.
 */
import { describe, expect, it } from 'vitest';
import { runScenario } from './../run/parity/harness';
import { call, calls, reply } from './../run/parity/script';
import { getRunDeliveredTrace } from './runControl';

describe("regression: the run's delivered trace on its cell", () => {
  it('is read back after a run settles, and a new run on the same key clears it until its own settles', async () => {
    let first: ReturnType<typeof getRunDeliveredTrace>;
    let duringSecond: ReturnType<typeof getRunDeliveredTrace> | 'unread' = 'unread';
    let second: ReturnType<typeof getRunDeliveredTrace>;
    let beforeAnyRun: ReturnType<typeof getRunDeliveredTrace> | 'unread' = 'unread';
    const record = await runScenario({
      id: 'delivered-trace',
      rows: [],
      title: 'two runs on one key, each settling its own trace',
      async run(host) {
        beforeAnyRun = getRunDeliveredTrace(host.key);
        host.tools({ list_files: () => ({ ok: true, paths: [] }) });
        host.script([calls([call('list_files', {})]), reply('First done.')]);
        await host.start({ userTurn: 'List the files.' });
        first = getRunDeliveredTrace(host.key);
        // Read mid-run, from a tool of the second run: the first run's trace is gone by then.
        host.tools({ list_files: () => { duringSecond = getRunDeliveredTrace(host.key); return { ok: true, paths: [] }; } });
        host.script([calls([call('list_files', {}, 'c2')]), reply('Second done.')]);
        await host.start({ userTurn: 'List them again.' });
        second = getRunDeliveredTrace(host.key);
      },
    });
    expect(record.scenarioError).toBeUndefined();
    expect(beforeAnyRun).toBeUndefined();
    expect(first).toBeDefined();
    expect(first!.steps).toEqual(expect.any(Number));
    expect(Array.isArray(first!.spans)).toBe(true);
    expect(duringSecond).toBeUndefined();
    expect(second).toBeDefined();
    expect(second).not.toBe(first);
  });

  it('is undefined for a key with no cell, and for a null key', () => {
    expect(getRunDeliveredTrace(987654)).toBeUndefined();
    expect(getRunDeliveredTrace(null)).toBeUndefined();
  });
});
