import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { DEFAULT_KNOWLEDGE_GRAPH_LABELS as L } from '../../labels';
import { KG_CODE_STYLE } from '../../surface/ui/codeTones';
import type { SourceReader } from '../../types';
import { CodeLayer } from './CodeLayer';
import type { CodeTarget } from './codeText';

// A spy around the real reader: the layer must draw its lines through the ONE code editor's reader (AE-G060), not a reader of its own.
const seen = vi.hoisted(() => ({ props: [] as Array<{ style?: Record<string, unknown> }> }));
vi.mock('@builderforce/code-editor', async (importOriginal) => {
    const actual = await importOriginal<typeof import('@builderforce/code-editor')>();
    return { ...actual, ReadSurface: (props: Parameters<typeof actual.ReadSurface>[0]) => { seen.props.push(props as { style?: Record<string, unknown> }); return actual.ReadSurface(props); } };
});

const target: CodeTarget = { ref: 'src:sys::order.ts#place', name: 'place', path: 'order.ts', startLine: 1, endLine: 20 };
const reader: SourceReader = async () => ({ startLine: 1, lines: ['const a = 1;', 'a++;', 'return a;'], truncated: false });

describe('regression: the code pane is the ONE code editor\'s reader', () => {
    it('draws its lines through ReadSurface, with the compare marks as a decoration of it', async () => {
        const { container } = render(<CodeLayer target={target} reader={reader} labels={L} onClose={vi.fn()} marks={{ added: new Set([2]), removed: new Set() }} />);
        await screen.findByText('a++', { exact: false });
        expect(seen.props.length).toBeGreaterThan(0);
        expect(container.querySelector('[data-code-line="2"]')?.getAttribute('data-diff')).toBe('added');
    });

    it('says the code is not available, and draws no reader, when the read is refused', async () => {
        seen.props.length = 0;
        const refusing: SourceReader = async () => { throw new Error('refused'); };
        const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
        const { container } = render(<CodeLayer target={target} reader={refusing} labels={L} onClose={vi.fn()} />);
        await screen.findByText(L.surface.code.unavailable);
        expect(container.querySelector('[data-code-lines]')).toBeNull();
        expect(seen.props).toHaveLength(0);
        expect(error).toHaveBeenCalled();
        error.mockRestore();
    });

    it('regression: the reader takes the view\'s theme as the --bf-* tokens re-pointed at --kg-*, not a tones object', async () => {
        seen.props.length = 0;
        render(<CodeLayer target={target} reader={reader} labels={L} onClose={vi.fn()} />);
        await screen.findByText('a++', { exact: false });
        expect(seen.props.at(-1)?.style).toBe(KG_CODE_STYLE);
        const style = KG_CODE_STYLE as Record<string, string>;
        expect(style['--bf-text']).toBe('var(--kg-text)');
        expect(style['--bf-success']).toBe('var(--kg-diff-added)');
        expect(style['--bf-danger']).toBe('var(--kg-diff-removed)');
    });
});
