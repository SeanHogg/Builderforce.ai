import { describe, expect, it } from 'vitest';
import { renderHook } from '@testing-library/react';
import { Color, MeshBasicMaterial, MeshStandardMaterial } from 'three';
import { SHADOWED, WORLD_SURFACE, useUnlitMaterial, useWorldMaterial, worldMaterial } from './worldMaterial';

describe('worldMaterial', () => {
    it('is the design\'s lit standard material (roughness .75, metalness .04)', () => {
        const material = worldMaterial('rgb(255, 0, 0)');
        expect(material).toBeInstanceOf(MeshStandardMaterial);
        expect(material.roughness).toBe(WORLD_SURFACE.roughness);
        expect(material.metalness).toBe(WORLD_SURFACE.metalness);
        expect(material.color.equals(new Color('rgb(255, 0, 0)'))).toBe(true);
        expect(material.fog).toBe(true);
    });

    it('lets options override the surface', () => {
        expect(worldMaterial(undefined, { roughness: 1, vertexColors: true }).roughness).toBe(1);
        expect(worldMaterial(undefined, { vertexColors: true }).vertexColors).toBe(true);
    });

    it('casts and receives the sun\'s shadow', () => {
        expect(SHADOWED).toEqual({ castShadow: true, receiveShadow: true });
    });
});

describe('useWorldMaterial', () => {
    it('keeps one material across renders with equal options, rebuilds on a colour change and disposes the old one', () => {
        const { result, rerender, unmount } = renderHook(({ color }) => useWorldMaterial(color, { roughness: 1 }), { initialProps: { color: 'rgb(1, 2, 3)' } });
        const first = result.current;
        rerender({ color: 'rgb(1, 2, 3)' });
        expect(result.current).toBe(first);
        let disposed = 0;
        first.addEventListener('dispose', () => { disposed++; });
        rerender({ color: 'rgb(4, 5, 6)' });
        expect(result.current).not.toBe(first);
        expect(result.current.roughness).toBe(1);
        expect(disposed).toBe(1);
        unmount();
    });
});

describe('useUnlitMaterial', () => {
    it('takes no light, keeps one material across renders and disposes it with its owner', () => {
        const { result, rerender, unmount } = renderHook(() => useUnlitMaterial({ vertexColors: true }));
        const first = result.current;
        expect(first).toBeInstanceOf(MeshBasicMaterial);
        expect([first.vertexColors, first.fog]).toEqual([true, true]);
        rerender();
        expect(result.current).toBe(first);
        let disposed = 0;
        first.addEventListener('dispose', () => { disposed++; });
        unmount();
        expect(disposed).toBe(1);
    });
});
