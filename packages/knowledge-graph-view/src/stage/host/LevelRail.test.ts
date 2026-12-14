// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { DEFAULT_KNOWLEDGE_GRAPH_LABELS } from '../../labels';
import { RUNG_CLASS, RUNG_COMPONENT, RUNG_LAYER } from '../drill/levelRung';
import { useLevelRail } from './LevelRail';

it('regression: architecture cameras address their original levels across the World floor rung', () => {
    const toBand = vi.fn();
    const props = { zoom: DEFAULT_KNOWLEDGE_GRAPH_LABELS.surface.zoom, sequence: false, architecture: true,
        band: 1, linePicked: false, rung: RUNG_LAYER, into: null, backTo: null, selected: null, toBand };
    const { result, rerender } = renderHook(useLevelRail, { initialProps: props });
    expect(result.current.levels).toEqual(['system', 'component', 'class', 'method', 'line']);
    expect(result.current.levels[result.current.current]).toBe('component');
    act(() => result.current.go(2));
    expect(toBand).toHaveBeenCalledWith(RUNG_CLASS);
    rerender({ ...props, architecture: false, rung: RUNG_COMPONENT });
    expect(result.current.levels[result.current.current]).toBe('building');
    act(() => result.current.go(3));
    expect(toBand).toHaveBeenLastCalledWith(RUNG_LAYER);
});
