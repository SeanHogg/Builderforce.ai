/**
 * The cloud bench driver reads a stored tool row as blocked by the kit's ONE rule (`isBlockedResult`, pipeline-bench
 * `driverKitResults.ts`): a gate or a Shield refusal is blocked; a tool that ran and failed is not. A row cut at the storage
 * cap is judged by its head (`"gate"` / `"refusal"`), never by `"ok": false` alone.
 */
import { describe, expect, it } from 'vitest';
import { benchToolCalls, type BenchTimelineRow } from './benchDriver';

const row = (result: string): BenchTimelineRow => ({ category: 'tool', toolName: 'run_command', toolCallId: 'c1', args: null, result });
const blocked = (result: string): boolean => benchToolCalls([row(result)])[0]!.blocked;

describe('the cloud bench driver\'s blocked rule', () => {
  it('regression: a cloud call that ran and failed ({"ok":false,"error":"disk full"}) reads unblocked', () => {
    expect(blocked('{"ok":false,"error":"disk full"}')).toBe(false);
  });

  it('a gated call reads blocked', () => {
    expect(blocked('{"ok":false,"gate":"approval","error":"Blocked by governance policy"}')).toBe(true);
  });

  it('a truncated gated row reads blocked', () => {
    expect(blocked('{"ok":false,"gate":"approval","error":"Blocked by gov')).toBe(true);
  });

  it('a truncated failed row with neither a gate nor a refusal reads unblocked', () => {
    expect(blocked('{"ok":false,"error":"disk full, and the output went on for')).toBe(false);
  });

  it('a Shield refusal reads blocked, a Shield timeout does not', () => {
    expect(blocked('{"ok":false,"refusal":{"code":"denied","tool":"run_command","detail":"x"}}')).toBe(true);
    expect(blocked('{"ok":false,"refusal":{"code":"timeout","tool":"run_command","detail":"x"}}')).toBe(false);
  });

  it('regression: a cut failed row whose nested detail names a gate reads unblocked', () => {
    expect(blocked('{"ok":false,"detail":{"gate":"x"},"error":"disk full, and the output went on for')).toBe(false);
    expect(blocked('{"ok":false,"detail":{"refusal":{"code":"denied"}},"error":"cut her')).toBe(false);
    expect(blocked('{"ok":false,"error":"quoted \\"gate\\": \\"x\\" in the text, cut her')).toBe(false);
  });

  it('regression: a cut row with a top-level gate or non-timeout refusal still reads blocked, a cut timeout does not', () => {
    expect(blocked('{"ok":false,"detail":{"note":"a"},"gate":"approval","error":"Blocked by gov')).toBe(true);
    expect(blocked('{"ok":false,"refusal":{"code":"denied","tool":"run_command","detail":"cut her')).toBe(true);
    expect(blocked('{"ok":false,"refusal":{"code":"timeout","tool":"run_command","detail":"cut her')).toBe(false);
  });
});
