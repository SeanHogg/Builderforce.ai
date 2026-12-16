import { describe, expect, it } from 'vitest';
import { writeCanvasPhase } from '@/lib/canvasPhases';
import type { ReadinessNode } from '@/lib/canvasPhaseReadiness';
import { appFilterFromParam, appStageOf, filterByStage, heldAppStageOf, narrowByAppStage, stageMatchesFilter, withAppFilter } from './canvasAppFilter';

describe('canvasAppFilter', () => {
  it('Making is idea | make, Live is run | measure | reach, All is everything', () => {
    expect((['idea', 'make'] as const).map((stage) => stageMatchesFilter(stage, 'making'))).toEqual([true, true]);
    expect((['run', 'measure', 'reach'] as const).map((stage) => stageMatchesFilter(stage, 'making'))).toEqual([false, false, false]);
    expect((['run', 'measure', 'reach'] as const).map((stage) => stageMatchesFilter(stage, 'live'))).toEqual([true, true, true]);
    expect((['idea', 'make'] as const).map((stage) => stageMatchesFilter(stage, 'live'))).toEqual([false, false]);
    expect((['idea', 'make', 'run', 'measure', 'reach'] as const).every((stage) => stageMatchesFilter(stage, 'all'))).toBe(true);
  });

  it('treats an app with no known stage as Making', () => {
    expect(stageMatchesFilter(undefined, 'making')).toBe(true);
    expect(stageMatchesFilter(undefined, 'live')).toBe(false);
    expect(stageMatchesFilter(undefined, 'all')).toBe(true);
  });

  it('keeps order and narrows a list', () => {
    const cards = [{ key: 'a', stage: 'make' as const }, { key: 'b', stage: 'run' as const }, { key: 'c' }, { key: 'd', stage: 'reach' as const }];
    expect(filterByStage(cards, 'all').map((c) => c.key)).toEqual(['a', 'b', 'c', 'd']);
    expect(filterByStage(cards, 'making').map((c) => c.key)).toEqual(['a', 'c']);
    expect(filterByStage(cards, 'live').map((c) => c.key)).toEqual(['b', 'd']);
  });
});

describe('the library app filter address', () => {
  it('reads only a known stage, everything else is All', () => {
    expect(appFilterFromParam('making')).toBe('making');
    expect(appFilterFromParam('live')).toBe('live');
    for (const raw of [null, undefined, '', 'all', 'LIVE', 'run']) expect(appFilterFromParam(raw)).toBe('all');
  });

  it('regression: apps-only sets ?filter=build and the stage; turning it off clears both and keeps the rest', () => {
    const base = new URLSearchParams('project=7');
    expect(withAppFilter(base, true, 'live').toString()).toBe('project=7&filter=build&stage=live');
    expect(withAppFilter(base, true, 'all').toString()).toBe('project=7&filter=build');
    expect(withAppFilter(new URLSearchParams('project=7&filter=build&stage=live'), false, 'live').toString()).toBe('project=7');
  });

  it('regression: narrows library rows by each board\'s stage; a row with no board yet is Making', () => {
    const rows = [{ key: 'a', sessionId: 's-live' }, { key: 'b', sessionId: 's-make' }, { key: 'c', sessionId: null }];
    const stageOf = (id: string) => (id === 's-live' ? 'run' as const : 'make' as const);
    expect(narrowByAppStage(rows, 'live', stageOf).map((r) => r.key)).toEqual(['a']);
    expect(narrowByAppStage(rows, 'making', stageOf).map((r) => r.key)).toEqual(['b', 'c']);
    expect(narrowByAppStage(rows, 'all', stageOf).map((r) => r.key)).toEqual(['a', 'b', 'c']);
  });

  it('never clears a different kind filter when apps-only is off', () => {
    expect(withAppFilter(new URLSearchParams('filter=workflow'), false, 'all').toString()).toBe('filter=workflow');
  });
});

describe('canvasAppFilter — the stage of a library row', () => {
  const idea: ReadinessNode = { id: 'idea-1', data: { kind: 'idea', title: 'Dog walking for towers', stage: 'captured' } };
  const app: ReadinessNode = { id: 'build-1', data: { kind: 'build', title: 'Local app', localAppKey: 'key-1', modality: 'designer' } };

  it('regression: a held board whose frontier is run, with no chosen stage, lists under Live — not Making', () => {
    const rows = [{ sessionId: 'held-running-board' }, { sessionId: 'server-only-board' }];
    const stageOf = heldAppStageOf(new Map([['held-running-board', [idea, app]]]));
    expect(narrowByAppStage(rows, 'live', stageOf)).toEqual([{ sessionId: 'held-running-board' }]);
    expect(narrowByAppStage(rows, 'making', stageOf)).toEqual([{ sessionId: 'server-only-board' }]);
  });

  it('keeps the stage someone chose over the board frontier', () => {
    writeCanvasPhase('make', 'chosen-making-board');
    expect(appStageOf('chosen-making-board', [idea, app])).toBe('make');
    expect(heldAppStageOf(new Map([['chosen-making-board', [idea, app]]]))('chosen-making-board')).toBe('make');
  });
});
