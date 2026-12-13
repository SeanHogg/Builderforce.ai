import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { diffLines } from '../diff';
import { HunkView } from './HunkView';
import { LightDiff } from './LightDiff';

describe('light diff', () => {
    it('draws the rows of the one diff algorithm, unified', () => {
        const { container } = render(<LightDiff rows={diffLines('a\nb', 'a\nB')} />);
        expect(container.querySelector('[data-code-diff="unified"]')).not.toBeNull();
        expect([...container.querySelectorAll('[data-diff-row]')].map((r) => r.getAttribute('data-diff-row'))).toEqual(['equal', 'remove', 'add']);
    });

    it('is side by side on request, pairing the removed and added line', () => {
        const { container } = render(<LightDiff rows={diffLines('a\nb', 'a\nB')} view="split" />);
        expect(container.querySelector('[data-code-diff="split"]')).not.toBeNull();
        expect(container.querySelectorAll('tr')).toHaveLength(2);
    });

    it('regression: the washes are the --bf-success / --bf-danger tokens, never literals', () => {
        const { container } = render(<LightDiff rows={diffLines('a\nb', 'a\nB')} />);
        expect((container.querySelector('[data-diff-row="add"]') as HTMLElement).style.background).toContain('var(--bf-success');
        expect((container.querySelector('[data-diff-row="remove"]') as HTMLElement).style.background).toContain('var(--bf-danger');
    });
});

describe('hunks', () => {
    it('draws a patch\'s hunks with their sign, text and both line numbers', () => {
        const { container } = render(<HunkView hunks={[{ header: '@@ -1,2 +1,2 @@', rows: [{ kind: 'context', text: 'a', oldLine: 1, newLine: 1 }, { kind: 'del', text: 'b', oldLine: 2 }, { kind: 'add', text: 'B', newLine: 2 }] }]} />);
        expect(screen.getByText('@@ -1,2 +1,2 @@')).toBeTruthy();
        expect([...container.querySelectorAll('[data-row]')].map((r) => r.getAttribute('data-row'))).toEqual(['context', 'del', 'add']);
        expect(container.querySelectorAll('[data-row="del"] td')[0]?.textContent).toBe('2');
    });
});
