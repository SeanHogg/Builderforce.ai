// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { appStageOf } from './canvasAppFilter';

describe('appStageOf and the reported frontier', () => {
  it('regression: a board whose server row reports idea shows as Idea, not make', () => {
    expect(appStageOf('reported-idea-board', undefined, 'idea')).toBe('idea');
  });

  it('regression: only a board with NO reported frontier falls back to make', () => {
    expect(appStageOf('never-reported-board')).toBe('make');
    expect(appStageOf('null-reported-board', undefined, null)).toBe('make');
  });

  it('regression: a held board is staged from its own objects over its report', () => {
    expect(appStageOf('held-board', [], 'run')).toBe('idea');
  });
});
