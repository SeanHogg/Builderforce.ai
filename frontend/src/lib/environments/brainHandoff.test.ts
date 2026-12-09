import { describe, expect, it } from 'vitest';
import type { RunLogLine } from '@/lib/runTarget/runTarget';
import { fixPromptValues, HANDOFF_LOG_LINES, recentServiceOutput } from './brainHandoff';

const line = (serviceId: string, text: string, at: number): RunLogLine => ({ serviceId, text, at });

describe('recentServiceOutput', () => {
  it('keeps only the service\'s own lines, newest last, capped', () => {
    const lines = [line('api', 'one', 1), line('db', 'other', 2), ...Array.from({ length: HANDOFF_LOG_LINES + 3 }, (_, at) => line('api', `n${at}`, at + 3))];
    const output = recentServiceOutput(lines, 'api').split('\n');
    expect(output).toHaveLength(HANDOFF_LOG_LINES);
    expect(output.at(-1)).toBe(`n${HANDOFF_LOG_LINES + 2}`);
    expect(output).not.toContain('other');
  });
});

describe('fixPromptValues', () => {
  it('names the service, the phase and message of the last error and its recent output', () => {
    const values = fixPromptValues(
      { id: 'api', lastError: { phase: 'start', message: 'EADDRINUSE', willRestart: false } } as never,
      [line('api', 'listening', 1)],
      '(no output)',
    );
    expect(values).toEqual({ service: 'api', phase: 'start', message: 'EADDRINUSE', output: 'listening' });
  });

  it('falls back to the empty-output words, and has nothing to hand over without an error', () => {
    expect(fixPromptValues({ id: 'api', lastError: { phase: 'run', message: 'x', willRestart: false } } as never, [], '(no output)')?.output).toBe('(no output)');
    expect(fixPromptValues({ id: 'api' } as never, [], '(no output)')).toBeNull();
  });
});
