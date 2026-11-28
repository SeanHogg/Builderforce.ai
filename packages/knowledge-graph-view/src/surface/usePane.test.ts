import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { Columns } from '../layout';
import { usePane, type PaneInput } from './usePane';

const input = (columns: Columns, over: Partial<PaneInput> = {}): PaneInput => ({
    columns, hasCode: true, hasAnswer: true, panel: null, wideCode: true, onWideCode: () => undefined, ...over,
});

describe('usePane at the three widths', () => {
    it('wide (>1200px): all three columns, no switch, the Answer a fixed column, the code toggle is the wide slot', () => {
        const onWideCode = vi.fn();
        const { result } = renderHook(() => usePane(input('wide', { onWideCode, wideCode: false })));
        expect(result.current).toMatchObject({ pane: 'picture', items: [], stage: true, answer: 'answer', codeShown: false });
        act(() => result.current.toggleCode());
        expect(onWideCode).toHaveBeenCalledTimes(1);
    });

    it('side (901..1200px): the picture plus ONE side column, the switch is Code | Answer and defaults to the Answer', () => {
        const { result } = renderHook(() => usePane(input('side')));
        expect(result.current).toMatchObject({ pane: 'answer', items: ['code', 'answer'], stage: true, answer: 'side', codeShown: false });
        act(() => result.current.setPane('code'));
        expect(result.current).toMatchObject({ pane: 'code', answer: false, codeShown: true });
        act(() => result.current.toggleCode());
        expect(result.current.pane).toBe('answer');
    });

    it('single (<=900px): one pane at a time, the switch has all three and defaults to the Picture; the Answer hides the stage', () => {
        const { result } = renderHook(() => usePane(input('single')));
        expect(result.current).toMatchObject({ pane: 'picture', items: ['code', 'picture', 'answer'], stage: true, answer: false });
        act(() => result.current.setPane('answer'));
        expect(result.current).toMatchObject({ pane: 'answer', stage: false, answer: 'pane' });
        act(() => result.current.setPane('code'));
        act(() => result.current.showPicture());
        expect(result.current.pane).toBe('picture');
    });

    it('a pane the view cannot show is not in the switch', () => {
        const { result } = renderHook(() => usePane(input('single', { hasCode: false, hasAnswer: false })));
        expect(result.current.items).toEqual(['picture']);
    });
});
