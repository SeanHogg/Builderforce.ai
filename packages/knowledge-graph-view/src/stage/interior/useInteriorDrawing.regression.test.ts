// @vitest-environment jsdom
import { renderHook } from '@testing-library/react';
import { placementCamera } from '@builderforce/stage3d/kit';
import { expect, it } from 'vitest';
import { DEFAULT_KNOWLEDGE_GRAPH_LABELS as L } from '../../labels';
import { AGENT_WORLD_COPY_EN as copy } from '../../viewSpec/agentWorldCopy';
import { CAMPAIGN, campaignSource } from '../../viewSpec/interior/interiorFixture';
import { levelOf } from '../../viewSpec/interior/interiorLevel';
import type { InteriorTab } from '../../viewSpec/interior/interiorState';
import { toneIndex } from '../tones';
import { placeParts, type PartRoom } from './partsPlacement';
import { useInteriorDrawing } from './useInteriorDrawing';

/** The scene as a board change hands it over: every object new. */
const sceneOf = (tab: InteriorTab, { step = null as number | null, name = 'Spring mail', placeId = 'object:mail' } = {}) => {
    const source = campaignSource();
    return { level: levelOf({ placeId, path: [] }, { name, anatomy: structuredClone(CAMPAIGN) }, source)!, source, tab, step };
};
const draw = (first: ReturnType<typeof sceneOf>) => renderHook(({ scene }) => useInteriorDrawing(scene, L, copy).drawn!, { initialProps: { scene: first } });

it.each([['parts', null], ['flow', null], ['flow', 1]] as const)('regression: a board change that alters nothing drawn keeps the %s placement (step %s)', (tab, step) => {
    const { result, rerender } = draw(sceneOf(tab, { step }));
    const before = result.current;
    rerender({ scene: sceneOf(tab, { step }) });
    expect(result.current.placement).toBe(before.placement);
    expect(result.current.marks).toBe(before.marks);
});

it('a drawn name that changed is a new placement of the same camera', () => {
    const { result, rerender } = draw(sceneOf('parts'));
    const before = result.current.placement;
    rerender({ scene: sceneOf('parts', { name: 'Summer mail' }) });
    expect(result.current.placement).not.toBe(before);
    expect(placementCamera(result.current.placement)).toBe(placementCamera(before));
});

it.each(['parts', 'flow'] as const)('regression: another object is another camera in %s, however alike, and a | in an id stays inside it', (tab) => {
    const { result, rerender } = draw(sceneOf(tab, { placeId: 'a|b' }));
    const before = result.current.placement;
    rerender({ scene: sceneOf(tab, { placeId: 'a|c' }) });
    expect(placementCamera(result.current.placement)).not.toBe(placementCamera(before));
    expect(before.cacheKey.split('|')).toHaveLength(2);
});

it('regression: unknown looks like neither a pass nor a fail, and says so without colour', () => {
    const room = (verdict: PartRoom['verdict']): PartRoom => ({ part: { id: `${verdict}`, icon: 'text', filled: true }, name: 'x', detail: '', enterable: false, verdict, says: verdict === 'unknown' ? copy.insideUnknown : '' });
    const { paint, placement } = placeParts([room('unknown'), room('pass'), room('fail'), room('advice')], 'Mail', 1);
    expect(new Set(paint.tone).size).toBe(4);
    expect(paint.tone[0]).not.toBe(toneIndex('muted'));
    expect(placement.captions.map(({ text }) => text)).toEqual([copy.insideUnknown]);
});
