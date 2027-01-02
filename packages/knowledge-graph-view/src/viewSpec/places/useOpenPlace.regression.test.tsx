// @vitest-environment jsdom
/** regression: what was opened last is in front in the one panel, and what it covers is back once that is closed. */
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { townPlaceRowId } from '../worldTowns';
import { useOpenPlace, type OpenPlaceInputs } from './useOpenPlace';
import { usePlaceInFront } from './usePlaceInFront';
import type { WorldPlaceView } from './worldPlaceView';

interface Panel { key?: string | undefined; others: readonly (string | undefined)[] }

describe('usePlaceInFront', () => {
    const mount = (initialProps: Panel) => renderHook(({ key, others }: Panel) => usePlaceInFront(key, others), { initialProps });

    it('regression: a place opened over an object covers it; an object opened after covers the place until it is closed', () => {
        const { result, rerender } = mount({ others: ['Room'] });
        expect(result.current.shown).toBe(false);
        rerender({ key: 'quality', others: ['Room'] });
        expect(result.current.shown).toBe(true);
        rerender({ key: 'quality', others: ['App'] });
        expect(result.current.shown).toBe(false);
        rerender({ key: 'quality', others: [undefined] });
        expect(result.current.shown).toBe(true);
    });

    it('regression: another place comes in front of what covered the last one', () => {
        const { result, rerender } = mount({ key: 'quality', others: [undefined] });
        rerender({ key: 'quality', others: ['App'] });
        rerender({ key: 'team', others: ['App'] });
        expect(result.current.shown).toBe(true);
    });

    it('is raised and lowered on request, and lowering with nothing behind shows it still', () => {
        const { result, rerender } = mount({ key: 'quality', others: ['App'] });
        act(() => result.current.lower());
        expect(result.current.shown).toBe(false);
        act(() => result.current.raise());
        expect(result.current.shown).toBe(true);
        act(() => result.current.lower());
        rerender({ key: 'quality', others: [undefined] });
        expect(result.current.shown).toBe(true);
    });
});

describe('useOpenPlace', () => {
    const onClose = vi.fn();
    const place = (over: Partial<WorldPlaceView> = {}): WorldPlaceView => ({ key: 'quality', place: 'quality', title: 'Quality', pageSlot: vi.fn(), onClose, ...over });
    const mount = (given: Partial<OpenPlaceInputs> = {}) => {
        const props: OpenPlaceInputs = { place: place(), others: [undefined], focusTab: undefined, open: true, choose: vi.fn(), surface: { current: null }, ...given };
        const hook = renderHook((next: OpenPlaceInputs) => useOpenPlace(next), { initialProps: props });
        return { ...hook, props };
    };

    it('regression: names its building only while a place with one is open', () => {
        const { result, rerender, props } = mount();
        expect([result.current.building, result.current.view?.title]).toEqual([townPlaceRowId('quality'), 'Quality']);
        rerender({ ...props, place: place({ key: '/soc2', place: undefined }) });
        expect(result.current.building).toBeUndefined();
        rerender({ ...props, place: undefined });
        expect([result.current.building, result.current.view, result.current.opened]).toEqual([undefined, undefined, undefined]);
    });

    it('regression: a tab asked for comes in front of it, its building stays lit, and pressing that brings it back', () => {
        const { result } = mount();
        act(() => result.current.ask('needsYou'));
        expect([result.current.front, result.current.view]).toEqual([true, undefined]);
        expect(result.current.building).toBe(townPlaceRowId('quality'));
        act(() => result.current.opened!.raise());
        expect([result.current.front, result.current.view?.title]).toEqual([false, 'Quality']);
        expect(onClose).not.toHaveBeenCalled();
    });

    it('takes the full width only while it is in front', () => {
        const { result } = mount({ place: place({ full: { on: true, toggle: vi.fn() } }) });
        expect(result.current.full).toBe(true);
        act(() => result.current.ask('needsYou'));
        expect(result.current.full).toBe(false);
    });

    it.each([
        ['all of it, when everything is to close', false, undefined, [1, 1]],
        ['nothing beside the ground, when only what covers it is', false, true, [0, 0]],
        ['the place alone at full width, when only what covers it is', true, true, [1, 0]],
    ] as const)('regression: closes %s', (_what, on, covering, closed) => {
        const placeClosed = vi.fn(), objectClosed = vi.fn();
        const { result } = mount({ place: place({ full: { on, toggle: vi.fn() }, onClose: placeClosed }) });
        act(() => result.current.close({ onClose: objectClosed }, covering));
        expect([placeClosed.mock.calls.length, objectClosed.mock.calls.length]).toEqual(closed);
    });

    it('uncovers what it stands over', () => {
        const { result } = mount({ others: ['App'] });
        expect(result.current.view?.title).toBe('Quality');
        act(() => result.current.uncover());
        expect(result.current.view).toBeUndefined();
    });
});
