import { describe, expect, it } from 'vitest';
import { isCommandTimelineRow } from './canvasCommandRows';

describe('isCommandTimelineRow', () => {
  it('regression: the nested board mark and the flat kind string are command rows', () => {
    expect(isCommandTimelineRow({ metadata: { composerCommand: { kind: 'input', jobId: 'j' } } })).toBe(true);
    expect(isCommandTimelineRow({ metadata: { composerCommand: { kind: 'reply' } } })).toBe(true);
    expect(isCommandTimelineRow({ metadata: { composerCommand: 'reply' } })).toBe(true);
  });

  it('regression: no, unknown or malformed marks are ordinary rows (as the server predicate treats them)', () => {
    expect(isCommandTimelineRow({})).toBe(false);
    expect(isCommandTimelineRow({ metadata: null })).toBe(false);
    expect(isCommandTimelineRow({ metadata: { composerCommand: { kind: 'evil' } } })).toBe(false);
    expect(isCommandTimelineRow({ metadata: { composerCommand: {} } })).toBe(false);
    expect(isCommandTimelineRow({ metadata: { composerCommand: ['input'] } })).toBe(false);
    expect(isCommandTimelineRow({ metadata: { composerCommand: 'x' } })).toBe(false);
  });
});
