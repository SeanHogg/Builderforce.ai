import { describe, expect, it } from 'vitest';
import { pickCanvasBuild } from './canvasBuildPick';
import { resolveCanvasBuild, type BoundCanvasBuild } from './canvasBuildContext';

const a = { objectId: 'a' }, b = { objectId: 'b' };

describe('pickCanvasBuild', () => {
  it('an explicit objectId wins, trimmed', () => {
    expect(pickCanvasBuild([a, b], ' b ')).toEqual({ build: b });
  });

  it('an objectId no build has is unknown', () => {
    expect(pickCanvasBuild([a, b], 'c')).toEqual({ reason: 'unknown' });
  });

  it('one build needs no objectId', () => {
    expect(pickCanvasBuild([a])).toEqual({ build: a });
    expect(pickCanvasBuild([a], '  ')).toEqual({ build: a });
  });

  it('several builds and no objectId is ambiguous; none is none', () => {
    expect(pickCanvasBuild([a, b])).toEqual({ reason: 'ambiguous' });
    expect(pickCanvasBuild([], 'a')).toEqual({ reason: 'none' });
  });
});

describe('resolveCanvasBuild reads the same rule', () => {
  const build = (objectId: string): BoundCanvasBuild => ({ objectId, title: objectId.toUpperCase(), modality: 'designer', store: {} as BoundCanvasBuild['store'] });

  it('regression: picks what pickCanvasBuild picks and words each refusal for the model', () => {
    const builds = [build('a'), build('b')];
    expect(resolveCanvasBuild(builds, 'b')).toEqual({ build: builds[1] });
    expect(resolveCanvasBuild([builds[0]!])).toEqual({ build: builds[0] });
    expect(resolveCanvasBuild(builds, 'c')).toEqual({ error: 'No Builder object "c" on this board. Builder objects here: a (A), b (B).' });
    expect(resolveCanvasBuild(builds)).toEqual({ error: 'This board has several Builder objects — pass objectId to say which: a (A), b (B).' });
    expect('error' in resolveCanvasBuild([])).toBe(true);
  });
});
