// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { expect, it } from 'vitest';
import { StageBusContext, type StageBus } from '../../anchor/stageBus';
import { cityOnShow, useCityOnShow } from './cityOnShow';

const ground = [{ id: 'district:repo/src', name: 'src', x: 1, z: 2, w: 3, d: 4 }];

it('regression: knows the ground of the city while the World is on show, and none inside a building or after it', () => {
    const listeners = new Set<() => void>(), bus = {
        placement: { level: { level: 'world' }, cityGround: ground } as unknown,
        onPlacement: (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; },
    };
    const wrapper = ({ children }: { children: ReactNode }) => <StageBusContext.Provider value={bus as unknown as StageBus}>{children}</StageBusContext.Provider>;
    const show = (placement: unknown) => act(() => { bus.placement = placement; for (const listener of listeners) listener(); });
    const { rerender, unmount } = renderHook(({ world }) => useCityOnShow(world), { wrapper, initialProps: { world: true } });
    expect(cityOnShow()).toEqual(ground);
    show({ level: { level: 'building' }, cityGround: ground });
    expect(cityOnShow()).toEqual([]);
    show({ level: { level: 'world' }, cityGround: ground });
    expect(cityOnShow()).toEqual(ground);
    rerender({ world: false });
    expect(cityOnShow()).toEqual([]);
    rerender({ world: true });
    unmount();
    expect(cityOnShow()).toEqual([]);
    expect(listeners.size).toBe(0);
});
