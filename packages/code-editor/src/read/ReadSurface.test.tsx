import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { ReadSurface } from './ReadSurface';

const lines = ['const a = 1;', 'function f() {', '  return a;', '}'];

describe('read mode', () => {
    it('draws every line with its number, tokenized and virtualized past the plain-row cap', () => {
        const { container } = render(<ReadSurface lines={lines} firstLine={10} />);
        expect(container.querySelector('[data-code-lines]')).not.toBeNull();
        const rows = [...container.querySelectorAll('[data-code-line]')];
        expect(rows.map((r) => r.getAttribute('data-code-line'))).toEqual(['10', '11', '12', '13']);
        expect(screen.getByText('const')).toBeTruthy();
        const long = Array.from({ length: 500 }, (_, i) => `line ${i}`);
        const big = render(<ReadSurface lines={long} firstLine={1} />);
        expect(big.container.querySelectorAll('[data-code-line]').length).toBeLessThan(long.length);
    });

    it('takes rails, lens lines, call badges, diff marks and a call line as decorations', () => {
        const { container } = render(
            <ReadSurface
                lines={lines} firstLine={1}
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
            <ReadSurface lines={lines} firstLine={1} onPickLine={onPickLine} onOut={onOut} renderToken={(t) => (t.text === 'return' ? <u data-drill>{t.text}</u> : undefined)} />,
        );
        fireEvent.click(container.querySelector('[data-code-line="3"]')!);
        expect(onPickLine).toHaveBeenCalledWith(3);
        fireEvent.keyDown(container.querySelector('[data-code-lines]')!, { key: 'Escape' });
        expect(onOut).toHaveBeenCalledTimes(1);
        expect(container.querySelector('[data-drill]')?.textContent).toBe('return');
    });

    it('regression: colours are the design system\'s --bf-* tokens, and a host re-points them on the style it passes', () => {
        const { container } = render(<ReadSurface lines={lines} firstLine={1} marks={{ added: new Set([2]), removed: new Set() }} style={{ ['--bf-success' as string]: 'red' }} />);
        const root = container.querySelector('[data-code-lines]') as HTMLElement;
        expect(root.style.getPropertyValue('--bf-success')).toBe('red');
        expect(root.style.background).toContain('var(--bf-surface-2)');
        expect((container.querySelector('[data-code-line="2"]') as HTMLElement).style.boxShadow).toContain('var(--bf-success)');
    });
});
