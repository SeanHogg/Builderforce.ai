// @vitest-environment jsdom
/** `useSurface` says whether its stations are folded: a fold that throws is `failed`, a healthy one `ready`. */
import { describe, expect, it, vi } from 'vitest';
import { renderHook } from '@testing-library/react';
import { surfaceFixture } from '../testing';
import { useSurface } from './useSurface';

const failing = vi.hoisted(() => ({ on: false }));
vi.mock('../compute/useComputed', async (importOriginal) => {
    const actual = await importOriginal<typeof import('../compute/useComputed')>();
    return {
        ...actual,
        useComputed: ((kind: string, ...rest: unknown[]) => {
            const result = (actual.useComputed as (...a: unknown[]) => { value: unknown; pending: boolean; failed: boolean })(kind, ...rest);
            return failing.on && kind === 'surface' ? { ...result, value: null, failed: true } : result;
        }) as typeof actual.useComputed,
    };
});

describe('useSurface stationsStatus', () => {
    it('is ready once a small graph is folded', () => {
        failing.on = false;
        const { result } = renderHook(() => useSurface(surfaceFixture(), null));
        expect(result.current.stationsStatus).toBe('ready');
        expect(result.current.stations.stations.length).toBeGreaterThan(0);
    });

    it('regression: is failed, with no stations, when the fold throws', () => {
        failing.on = true;
        const { result } = renderHook(() => useSurface(surfaceFixture(), null));
        expect(result.current.stationsStatus).toBe('failed');
        expect(result.current.stations.stations).toEqual([]);
        failing.on = false;
    });
});
