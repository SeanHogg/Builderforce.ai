import { describe, expect, it } from 'vitest';
import { timelineAuthorName } from './timelineAuthor';

const dbReturning = (rows: Array<{ name: string | null }>) => ({
  select: () => ({ from: () => ({ where: () => ({ limit: async () => rows }) }) }),
}) as never;

describe('timelineAuthorName', () => {
  it('regression: the single and batch timeline routes share one author lookup', async () => {
    expect(await timelineAuthorName(dbReturning([{ name: 'Ada' }]), 'u1')).toBe('Ada');
  });

  it('is undefined for a missing user or a null name', async () => {
    expect(await timelineAuthorName(dbReturning([]), 'u1')).toBeUndefined();
    expect(await timelineAuthorName(dbReturning([{ name: null }]), 'u1')).toBeUndefined();
  });
});
