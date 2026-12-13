import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { DEFAULT_KNOWLEDGE_GRAPH_LABELS as L } from '../../labels';
import { ChangeHunks } from './ChangeHunks';

const seen = vi.hoisted(() => ({ props: [] as Array<{ hunks?: unknown }> }));
vi.mock('@builderforce/code-editor', async (importOriginal) => {
    const actual = await importOriginal<typeof import('@builderforce/code-editor')>();
    return { ...actual, HunkView: (props: Parameters<typeof actual.HunkView>[0]) => { seen.props.push(props as { hunks?: unknown }); return actual.HunkView(props); } };
});

describe('regression: a change\'s diff is the ONE code editor\'s hunk view', () => {
    it('hands the hunks to HunkView and keeps the sign, the text and the header on screen', () => {
        const hunks = [{ header: '@@ -1,2 +1,2 @@', rows: [{ kind: 'context' as const, text: 'keep' }, { kind: 'del' as const, text: 'old' }, { kind: 'add' as const, text: 'new' }] }];
        const { container } = render(<ChangeHunks read={{ state: 'ready', hunks }} labels={L} />);
        expect(seen.props.at(-1)).toMatchObject({ hunks });
        expect(screen.getByTestId('kg-change-diff')).toBeTruthy();
        expect(screen.getByText('@@ -1,2 +1,2 @@')).toBeTruthy();
        expect([...container.querySelectorAll('[data-row]')].map((r) => r.getAttribute('data-row'))).toEqual(['context', 'del', 'add']);
        expect(screen.getByText('new')).toBeTruthy();
    });

    it('draws no hunks while loading, on a failed read, or with none', () => {
        seen.props.length = 0;
        render(<ChangeHunks read={{ state: 'loading' }} labels={L} />);
        render(<ChangeHunks read={{ state: 'failed' }} labels={L} />);
        render(<ChangeHunks read={{ state: 'ready', hunks: [] }} labels={L} />);
        expect(seen.props).toHaveLength(0);
    });
});
