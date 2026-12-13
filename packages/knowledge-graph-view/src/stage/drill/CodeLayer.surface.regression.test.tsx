import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { DEFAULT_KNOWLEDGE_GRAPH_LABELS as L } from '../../labels';
import type { SourceReader } from '../../types';
import { CodeLayer } from './CodeLayer';
import type { CodeTarget } from './codeText';

// A spy around the real surface: the layer must draw its lines through the ONE code surface (AE-G060), not a reader of its own.
const seen = vi.hoisted(() => ({ modes: [] as string[] }));
vi.mock('@builderforce/code-editor', async (importOriginal) => {
    const actual = await importOriginal<typeof import('@builderforce/code-editor')>();
    return { ...actual, CodeSurface: (props: Parameters<typeof actual.CodeSurface>[0]) => { seen.modes.push(props.mode); return actual.CodeSurface(props); } };
});

const target: CodeTarget = { ref: 'src:sys::order.ts#place', name: 'place', path: 'order.ts', startLine: 1, endLine: 20 };
const reader: SourceReader = async () => ({ startLine: 1, lines: ['const a = 1;', 'a++;', 'return a;'], truncated: false });

describe('regression: the code pane is the ONE code surface in read mode', () => {
    it('draws its lines through CodeSurface mode "read", with the compare marks as a decoration of it', async () => {
        const { container } = render(<CodeLayer target={target} reader={reader} labels={L} onClose={vi.fn()} marks={{ added: new Set([2]), removed: new Set() }} />);
        await screen.findByText('a++', { exact: false });
        expect(seen.modes).toContain('read');
        expect(container.querySelector('[data-code-line="2"]')?.getAttribute('data-diff')).toBe('added');
    });

    it('says the code is not available, and draws no surface, when the read is refused', async () => {
        seen.modes.length = 0;
        const refusing: SourceReader = async () => { throw new Error('refused'); };
        const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
        const { container } = render(<CodeLayer target={target} reader={refusing} labels={L} onClose={vi.fn()} />);
        await screen.findByText(L.surface.code.unavailable);
        expect(container.querySelector('[data-code-lines]')).toBeNull();
        expect(error).toHaveBeenCalled();
        error.mockRestore();
    });
});
