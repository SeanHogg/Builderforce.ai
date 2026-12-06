import { describe, it, expect } from 'vitest';
import { bootstrapDecision } from '../../../scripts/lib/bootstrapDecision.mjs';

describe('bootstrapDecision', () => {
  it('runs on an empty database', () => {
    expect(bootstrapDecision(0, {})).toBe('run');
    expect(bootstrapDecision(0, { ifEmpty: true })).toBe('run');
  });

  it('regression: --if-empty skips (exit 0) a populated database', () => {
    expect(bootstrapDecision(12, { ifEmpty: true })).toBe('skip');
  });

  it('regression: refuses a populated database without a flag', () => {
    expect(bootstrapDecision(12, {})).toBe('refuse');
    expect(bootstrapDecision(12)).toBe('refuse');
  });

  it('--force runs over a populated database, even with --if-empty', () => {
    expect(bootstrapDecision(12, { force: true })).toBe('run');
    expect(bootstrapDecision(12, { force: true, ifEmpty: true })).toBe('run');
  });
});
