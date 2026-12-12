import { describe, expect, it } from 'vitest';
import { tierAllowsSelection, viewerTier } from './modelIdentity';

describe('viewerTier', () => {
  it('derives the account state from signed-in and paid', () => {
    expect(viewerTier(true, true)).toBe('paid');
    expect(viewerTier(true, false)).toBe('free');
    expect(viewerTier(false, false)).toBe('signedOut');
  });

  it('is signed out whatever the plan says', () => {
    expect(viewerTier(false, true)).toBe('signedOut');
  });
});

describe('tierAllowsSelection', () => {
  const pool = { mode: 'model', model: 'minimaxai/minimax-m3' } as const;
  const local = { mode: 'model', model: 'local/kimi-code/k2' } as const;

  it('lets a paid viewer pin anything', () => {
    for (const s of [{ mode: 'auto' }, { mode: 'byo_pool' }, pool, local] as const) expect(tierAllowsSelection('paid', s)).toBe(true);
  });

  it('refuses a free viewer a pool model pin but allows BYO, local and the pool itself', () => {
    expect(tierAllowsSelection('free', pool)).toBe(false);
    expect(tierAllowsSelection('free', { mode: 'byo_pool' })).toBe(true);
    expect(tierAllowsSelection('free', local)).toBe(true);
    expect(tierAllowsSelection('free', { mode: 'auto' })).toBe(true);
  });

  it('regression: signed out never reaches the Builderforce pool - only local/ models', () => {
    expect(tierAllowsSelection('signedOut', { mode: 'auto' })).toBe(false);
    expect(tierAllowsSelection('signedOut', { mode: 'byo_pool' })).toBe(false);
    expect(tierAllowsSelection('signedOut', pool)).toBe(false);
    expect(tierAllowsSelection('signedOut', local)).toBe(true);
  });
});
