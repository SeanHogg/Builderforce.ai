import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { CodeSurface } from './CodeSurface';
import type { CodeSurfaceLabels } from './labels';
import type { MonacoLoader, MonacoReactModule } from './monaco/useMonaco';

const labels: CodeSurfaceLabels = { loading: 'Loading editor', loadFailed: 'Could not load', retry: 'Retry' };
const lines = ['const a = 1;', 'function f() {', '  return a;', '}'];

/** A Monaco module of plain elements: what the surface asks of the library, and nothing it would have to download. */
const fakeMonaco = (): MonacoReactModule => ({
    default: (props: { path: string; value: string; language?: string; onChange: (v: string | undefined) => void }) => (
        <textarea data-fake-editor={props.path} data-language={props.language} value={props.value} onChange={(e) => props.onChange(e.target.value)} />
    ),
    DiffEditor: (props: { original: string; modified: string; options: { renderSideBySide: boolean } }) => (
        <div data-fake-diff data-side-by-side={String(props.options.renderSideBySide)}>{props.original}|{props.modified}</div>
    ),
});

describe('read mode', () => {
    it('draws every line with its number, tokenized and virtualized past the plain-row cap', () => {
        const { container } = render(<CodeSurface mode="read" path="a.ts" lines={lines} firstLine={10} />);
        expect(container.querySelector('[data-code-lines]')).not.toBeNull();
        const rows = [...container.querySelectorAll('[data-code-line]')];
        expect(rows.map((r) => r.getAttribute('data-code-line'))).toEqual(['10', '11', '12', '13']);
        expect(screen.getByText('const')).toBeTruthy();
        const long = Array.from({ length: 500 }, (_, i) => `line ${i}`);
        const big = render(<CodeSurface mode="read" path="b.ts" lines={long} firstLine={1} />);
        expect(big.container.querySelectorAll('[data-code-line]').length).toBeLessThan(long.length);
    });

    it('takes rails, lens lines, call badges, diff marks and a call line as decorations', () => {
        const { container } = render(
            <CodeSurface
                mode="read" path="a.ts" lines={lines} firstLine={1}
                rails={new Map([[2, { kind: 'method', color: 'red' }]])} railSpan={{ startLine: 3, endLine: 3 }}
                lens={new Map([[2, { ref: 'f', kind: 'method' }]])} renderLens={(l) => <i>{`lens of ${l.ref}`}</i>}
                badges={new Map([[3, <b key="b" data-badge>1</b>]])} badgeColumn callLine={3}
                marks={{ added: new Set([4]), removed: new Set([1]) }}
            />,
        );
        // The lens row sits above its definition's line.
        const order = [...container.querySelectorAll('[data-code-line], [data-code-lens]')].map((r) => r.getAttribute('data-code-line') ?? `lens:${r.getAttribute('data-code-lens')}`);
        expect(order).toEqual(['1', 'lens:f', '2', '3', '4']);
        expect(screen.getByText('lens of f')).toBeTruthy();
        expect(container.querySelector('[data-code-line="2"] > span:first-child')?.getAttribute('data-rail')).toBe('method');
        expect(container.querySelector('[data-code-line="3"] > span:first-child')?.hasAttribute('data-rail-on')).toBe(true);
        expect(container.querySelector('[data-code-line="3"] [data-badge]')).not.toBeNull();
        expect(container.querySelector('[data-code-line="3"]')?.hasAttribute('data-call-site')).toBe(true);
        expect(container.querySelector('[data-code-line="4"]')?.getAttribute('data-diff')).toBe('added');
        expect(container.querySelector('[data-code-line="1"]')?.getAttribute('data-diff')).toBe('removed');
    });

    it('reports a clicked line and Escape, and lets a host draw a token', () => {
        const onPickLine = vi.fn(), onOut = vi.fn();
        const { container } = render(
            <CodeSurface mode="read" path="a.ts" lines={lines} firstLine={1} onPickLine={onPickLine} onOut={onOut} renderToken={(t) => (t.text === 'return' ? <u data-drill>{t.text}</u> : undefined)} />,
        );
        fireEvent.click(container.querySelector('[data-code-line="3"]')!);
        expect(onPickLine).toHaveBeenCalledWith(3);
        fireEvent.keyDown(container.querySelector('[data-code-lines]')!, { key: 'Escape' });
        expect(onOut).toHaveBeenCalledTimes(1);
        expect(container.querySelector('[data-drill]')?.textContent).toBe('return');
    });
});

describe('edit mode', () => {
    it('shows the loading label, then the host-loaded editor on the model path, and reports changes', async () => {
        const onChange = vi.fn();
        const load: MonacoLoader = () => Promise.resolve(fakeMonaco());
        const { container } = render(<CodeSurface mode="edit" path="proj/a.ts" text="x" onChange={onChange} language="typescript" loadMonaco={load} labels={labels} />);
        expect(screen.getByRole('status').textContent).toBe('Loading editor');
        const editor = await waitFor(() => { const el = container.querySelector('[data-fake-editor]'); if (!el) throw new Error('not loaded'); return el as HTMLTextAreaElement; });
        expect(editor.getAttribute('data-fake-editor')).toBe('proj/a.ts');
        expect(editor.getAttribute('data-language')).toBe('typescript');
        fireEvent.change(editor, { target: { value: 'y' } });
        expect(onChange).toHaveBeenCalledWith('y');
    });

    it('reports a failed load (console) and offers a retry that loads again', async () => {
        const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
        const load = vi.fn<MonacoLoader>().mockRejectedValueOnce(new Error('chunk')).mockResolvedValue(fakeMonaco());
        const { container } = render(<CodeSurface mode="edit" path="a.ts" text="" onChange={vi.fn()} loadMonaco={load} labels={labels} />);
        expect((await screen.findByRole('alert')).textContent).toContain('Could not load');
        expect(error).toHaveBeenCalled();
        fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
        await waitFor(() => expect(container.querySelector('[data-fake-editor]')).not.toBeNull());
        expect(load).toHaveBeenCalledTimes(2);
        error.mockRestore();
    });
});

describe('diff mode', () => {
    it('is the light diff when the host has no Monaco, with the one diff algorithm behind it', () => {
        const { container } = render(<CodeSurface mode="diff" before={'a\nb'} after={'a\nB'} />);
        expect(container.querySelector('[data-code-diff="unified"]')).not.toBeNull();
        expect([...container.querySelectorAll('[data-diff-row]')].map((r) => r.getAttribute('data-diff-row'))).toEqual(['equal', 'remove', 'add']);
    });

    it('is side by side on request, pairing the removed and added line', () => {
        const { container } = render(<CodeSurface mode="diff" before={'a\nb'} after={'a\nB'} view="split" />);
        expect(container.querySelector('[data-code-diff="split"]')).not.toBeNull();
        expect(container.querySelectorAll('tr')).toHaveLength(2);
    });

    it('is Monaco\'s diff editor when the host hands a loader: side by side only when both sides exist', async () => {
        const load: MonacoLoader = () => Promise.resolve(fakeMonaco());
        const both = render(<CodeSurface mode="diff" before="a" after="b" loadMonaco={load} labels={labels} />);
        await waitFor(() => expect(both.container.querySelector('[data-fake-diff]')?.getAttribute('data-side-by-side')).toBe('true'));
        const created = render(<CodeSurface mode="diff" before={null} after="b" loadMonaco={load} labels={labels} />);
        await waitFor(() => expect(created.container.querySelector('[data-fake-diff]')?.getAttribute('data-side-by-side')).toBe('false'));
    });

    it('draws a patch\'s hunks with their sign, text and both line numbers', () => {
        const { container } = render(<CodeSurface mode="diff" hunks={[{ header: '@@ -1,2 +1,2 @@', rows: [{ kind: 'context', text: 'a', oldLine: 1, newLine: 1 }, { kind: 'del', text: 'b', oldLine: 2 }, { kind: 'add', text: 'B', newLine: 2 }] }]} />);
        expect(screen.getByText('@@ -1,2 +1,2 @@')).toBeTruthy();
        expect([...container.querySelectorAll('[data-row]')].map((r) => r.getAttribute('data-row'))).toEqual(['context', 'del', 'add']);
        expect(container.querySelectorAll('[data-row="del"] td')[0]?.textContent).toBe('2');
    });
});
