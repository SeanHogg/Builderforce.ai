import { describe, expect, it } from 'vitest';
import { anchorContinuation } from './continuationAnchor.js';

describe('anchorContinuation', () => {
  it('regression: "implement" anchors to the real earlier ask', () => {
    const r = anchorContinuation('implement', ['Add a new Agents tab with Auto Flow']);
    expect(r.anchored).toBe(true);
    expect(r.prior).toBe('Add a new Agents tab with Auto Flow');
    expect(r.request).toContain('Add a new Agents tab with Auto Flow');
    expect(r.request).toContain('"implement"');
  });

  it('chained continuations anchor to the real ask, skipping other continuations', () => {
    const r = anchorContinuation('implement', ['Add an Agents tab', 'go', 'yes']);
    expect(r.anchored).toBe(true);
    expect(r.prior).toBe('Add an Agents tab');
  });

  it('uses the most recent real ask', () => {
    const r = anchorContinuation('go', ['first ask', 'second ask', 'ok']);
    expect(r.prior).toBe('second ask');
  });

  it('a non-continuation latest is left alone', () => {
    const r = anchorContinuation('fix the login redirect', ['something']);
    expect(r).toEqual({ anchored: false, request: 'fix the login redirect' });
  });

  it('no prior real ask means not anchored', () => {
    expect(anchorContinuation('implement', [])).toEqual({ anchored: false, request: 'implement' });
    expect(anchorContinuation('implement', ['', '  ', 'go']).anchored).toBe(false);
  });

  it('clamps a long prior ask', () => {
    const r = anchorContinuation('implement', ['x'.repeat(5000)]);
    expect(r.prior!.length).toBeLessThanOrEqual(2001);
  });
});
