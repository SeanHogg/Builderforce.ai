import { describe, expect, it } from 'vitest';
import { asMethodStage, METHOD_STAGES } from './methodology';

describe('asMethodStage', () => {
  it.each([...METHOD_STAGES])('keeps the method stage %s', (stage) => {
    expect(asMethodStage(stage)).toBe(stage);
  });

  it('narrows admin, which is not a stage of the work, to undefined', () => {
    expect(asMethodStage('admin')).toBeUndefined();
  });

  it('narrows no stage to undefined', () => {
    expect(asMethodStage(undefined)).toBeUndefined();
  });
});
