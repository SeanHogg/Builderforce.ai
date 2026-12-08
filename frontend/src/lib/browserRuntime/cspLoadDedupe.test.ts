import { describe, expect, it } from 'vitest';
import { CSP_LOAD_DEDUPE_MS, createCspLoadDedupe, loadFailureOrigin } from './cspLoadDedupe';

describe('loadFailureOrigin', () => {
  it('reads the origin out of a "Failed to load …" line, and nothing else', () => {
    expect(loadFailureOrigin('Failed to load script https://cdn.example/lib.js')).toBe('https://cdn.example');
    expect(loadFailureOrigin('Failed to load stylesheet https://fonts.googleapis.com/css2')).toBe('https://fonts.googleapis.com');
    expect(loadFailureOrigin('TypeError: x is not a function')).toBeUndefined();
    expect(loadFailureOrigin('Failed to load script not-a-url')).toBeUndefined();
  });
});

describe('createCspLoadDedupe', () => {
  it('regression: a load failure for an origin a CSP violation just blocked is a duplicate, within 2 s only', () => {
    let clock = 1_000;
    const dedupe = createCspLoadDedupe(() => clock);
    dedupe.noteViolation('https://cdn.example');
    expect(dedupe.isDuplicate('Failed to load script https://cdn.example/lib.js')).toBe(true);
    clock += CSP_LOAD_DEDUPE_MS;
    expect(dedupe.isDuplicate('Failed to load script https://cdn.example/lib.js')).toBe(true);
    clock += 1;
    expect(dedupe.isDuplicate('Failed to load script https://cdn.example/lib.js')).toBe(false);
  });

  it('keeps a load failure for another origin, and any other console line', () => {
    const dedupe = createCspLoadDedupe(() => 1_000);
    dedupe.noteViolation('https://cdn.example');
    expect(dedupe.isDuplicate('Failed to load image https://other.example/a.png')).toBe(false);
    expect(dedupe.isDuplicate('something else')).toBe(false);
  });
});
