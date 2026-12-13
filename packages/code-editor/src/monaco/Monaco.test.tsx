import { Component, type ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MonacoDiff, MonacoEdit, type MonacoLoader, type MonacoReactModule } from './Monaco';

/** A Monaco module of plain elements: what the surface asks of the library, and nothing it would have to download. */
const fakeMonaco = (): MonacoReactModule => ({
    default: (props: { path: string; value: string; language?: string; onChange: (v: string | undefined) => void }) => (
        <textarea data-fake-editor={props.path} data-language={props.language} value={props.value} onChange={(e) => props.onChange(e.target.value)} />
    ),
    DiffEditor: (props: { original: string; modified: string; options: { renderSideBySide: boolean } }) => (
        <div data-fake-diff data-side-by-side={String(props.options.renderSideBySide)}>{props.original}|{props.modified}</div>
    ),
});

/** The host's boundary stand-in (the web's `ChunkErrorBoundary`): a failed load must reach it. */
class Boundary extends Component<{ children: ReactNode }, { error: Error | null }> {
    state = { error: null as Error | null };
    static getDerivedStateFromError(error: Error) { return { error }; }
    render() { return this.state.error ? <p role="alert">{this.state.error.message}</p> : this.props.children; }
}

describe('edit', () => {
    it('shows the loading node, then the host-loaded editor on the model path, and reports changes', async () => {
        const onChange = vi.fn();
        const load: MonacoLoader = () => Promise.resolve(fakeMonaco());
        const { container } = render(<MonacoEdit path="proj/a.ts" text="x" onChange={onChange} language="typescript" load={load} loading={<p role="status">Loading editor</p>} />);
        expect(screen.getByRole('status').textContent).toBe('Loading editor');
        const editor = await waitFor(() => { const el = container.querySelector('[data-fake-editor]'); if (!el) throw new Error('not loaded'); return el as HTMLTextAreaElement; });
        expect(editor.getAttribute('data-fake-editor')).toBe('proj/a.ts');
        expect(editor.getAttribute('data-language')).toBe('typescript');
        fireEvent.change(editor, { target: { value: 'y' } });
        expect(onChange).toHaveBeenCalledWith('y');
    });

    it('regression: a failed load is thrown to the host\'s boundary, not swallowed or retried here', async () => {
        const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
        const load = vi.fn<MonacoLoader>().mockRejectedValue(new Error('chunk'));
        render(<Boundary><MonacoEdit path="a.ts" text="" onChange={vi.fn()} load={load} loading={null} /></Boundary>);
        expect((await screen.findByRole('alert')).textContent).toBe('chunk');
        expect(load).toHaveBeenCalledTimes(1);
        error.mockRestore();
    });
});

describe('diff', () => {
    it('is Monaco\'s diff editor: side by side only when both sides exist', async () => {
        const load: MonacoLoader = () => Promise.resolve(fakeMonaco());
        const both = render(<MonacoDiff before="a" after="b" load={load} loading={null} />);
        await waitFor(() => expect(both.container.querySelector('[data-fake-diff]')?.getAttribute('data-side-by-side')).toBe('true'));
        const created = render(<MonacoDiff before={null} after="b" load={load} loading={null} />);
        await waitFor(() => expect(created.container.querySelector('[data-fake-diff]')?.getAttribute('data-side-by-side')).toBe('false'));
    });
});
