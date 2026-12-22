// @vitest-environment jsdom
/** The header search lists files too, and a file pick lights its room (mockup `searchHits` / `runSearch`, M:3276-3288). */
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MAX_FILE_HITS, pickSearchFile, searchFileRows } from './searchFiles';
import { WorldSearchResults } from './WorldSearchResults';

const hit = (ref: string) => ({ ref, score: 1, tier: 'name' });

describe('searchFileRows', () => {
    it('regression: returns the files the graph search found, one row per file, named with their path as the hint', () => {
        expect(searchFileRows([hit('src:r::api/orders/service.ts'), hit('src:r::api/orders/service.ts#OrderService'), hit('src:r::web/Cart.tsx')])).toEqual([
            { ref: 'src:r::api/orders/service.ts', label: 'service.ts', hint: 'api/orders/service.ts' },
            { ref: 'src:r::web/Cart.tsx', label: 'Cart.tsx', hint: 'web/Cart.tsx' },
        ]);
    });

    it('stands a symbol hit for its file, skips a hit that is no file, and caps the list as the mockup does', () => {
        expect(searchFileRows([hit('src:r::a.ts#f'), hit('fact:note:1')])).toEqual([{ ref: 'src:r::a.ts', label: 'a.ts', hint: 'a.ts' }]);
        expect(searchFileRows(Array.from({ length: 12 }, (_, i) => hit(`src:r::f${i}.ts`)))).toHaveLength(MAX_FILE_HITS);
        expect(searchFileRows(null)).toEqual([]);
    });

    it('regression: a symbol-only hit\'s row carries its FILE\'s ref, so the pick focuses and selects the file, not `file#name`', () => {
        const [row] = searchFileRows([hit('src:r::api/orders/service.ts#OrderService')]);
        expect(row!.ref).toBe('src:r::api/orders/service.ts');
        const graph = { focusRefs: vi.fn(), select: vi.fn() };
        pickSearchFile(graph, row!.ref);
        expect(graph.focusRefs).toHaveBeenCalledWith(['src:r::api/orders/service.ts']);
        expect(graph.select).toHaveBeenCalledWith('src:r::api/orders/service.ts');
    });

    it('lights a picked file through the graph\'s focus path: focus it, then select it', () => {
        const graph = { focusRefs: vi.fn(), select: vi.fn() };
        pickSearchFile(graph, 'src:r::web/Cart.tsx');
        expect(graph.focusRefs).toHaveBeenCalledWith(['src:r::web/Cart.tsx']);
        expect(graph.select).toHaveBeenCalledWith('src:r::web/Cart.tsx');
    });
});

describe('WorldSearchResults', () => {
    const files = searchFileRows([hit('src:r::web/Cart.tsx')]);
    const places = [{ id: 'cart', title: 'Cart kiosk' }, { id: 'hq', title: 'HQ' }];

    it('regression: lists the matching places, then the files, and a file pick lights it and closes the list', () => {
        const onPickFile = vi.fn(), onPickPlace = vi.fn();
        const { rerender } = render(<WorldSearchResults needle="cart" places={places} files={files} onPickPlace={onPickPlace} onPickFile={onPickFile} />);
        expect(screen.getAllByRole('button').map((b) => b.textContent)).toEqual(['Cart kiosk', 'Cart.tsxweb/Cart.tsx']);
        fireEvent.click(screen.getByTestId('agent-world-search-file'));
        expect(onPickFile).toHaveBeenCalledWith('src:r::web/Cart.tsx');
        expect(screen.queryAllByRole('button')).toHaveLength(0);
        // New words open it again.
        rerender(<WorldSearchResults needle="cart k" places={places} files={files} onPickPlace={onPickPlace} onPickFile={onPickFile} />);
        expect(screen.getByTestId('agent-world-search-file')).toBeTruthy();
        fireEvent.click(screen.getByRole('button', { name: 'Cart kiosk' }));
        expect(onPickPlace).toHaveBeenCalledWith('cart');
    });

    it('lists places only when the stage cannot light a file', () => {
        render(<WorldSearchResults needle="cart" places={places} files={files} onPickPlace={vi.fn()} onPickFile={undefined} />);
        expect(screen.queryByTestId('agent-world-search-file')).toBeNull();
        expect(screen.getByRole('button', { name: 'Cart kiosk' })).toBeTruthy();
    });
});
