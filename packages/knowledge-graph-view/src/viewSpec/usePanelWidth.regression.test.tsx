// @vitest-environment jsdom
/** regression: beside a wide panel and a docked chat the bar over the ground was squeezed to nothing, in a window of any width. */
import { render } from '@testing-library/react';
import { useRef } from 'react';
import { expect, it } from 'vitest';
import { BAR_WORDS, LEAST_BESIDE, PANEL_WIDTH, SHELL_BAR_MARGIN, usePanelWidth } from './usePanelWidth';

/** jsdom lays nothing out: each box is given its width. */
const wide = (width: number) => (el: HTMLElement | null) => { if (el) Object.defineProperty(el, 'offsetWidth', { value: width, configurable: true }); };

function World({ shell, panel, open = true }: { shell: number; panel: number; open?: boolean }) {
    const ref = useRef<HTMLDivElement | null>(null);
    usePanelWidth(ref, open);
    return <div data-canvas-shell="" data-testid="canvas"><div className="aw-shell" ref={wide(shell)}>
        <div ref={(el) => { ref.current = el; wide(panel)(el); }} />
    </div></div>;
}
const canvas = () => document.querySelector<HTMLElement>('[data-canvas-shell]')!;

it.each([
    ['too little is left beside it', 800 + LEAST_BESIDE - 1, true],
    ['a phone\'s width is left beside it', 800 + LEAST_BESIDE, false],
])('regression: the canvas says whether the panel fills the World: %s', (_when, shell, fills) => {
    const { rerender } = render(<World shell={shell} panel={800} />);
    expect(canvas().hasAttribute('data-panel-fills')).toBe(fills);
    expect(canvas().style.getPropertyValue(PANEL_WIDTH)).toBe('800px');
    rerender(<World shell={shell} panel={800} open={false} />);
    expect(canvas().hasAttribute('data-panel-fills')).toBe(false);
    expect(canvas().style.getPropertyValue(PANEL_WIDTH)).toBe('');
});

it.each([
    ['the whole World, its panel shut', BAR_WORDS, false, true],
    ['a World a docked chat left less of', BAR_WORDS - 1, false, false],
    ['what an open panel leaves', BAR_WORDS + 400, true, true],
    ['less than that', BAR_WORDS + 399, true, false],
])('regression: the bar has its words by the room it really has, not by the window: %s', (_where, shell, open, words) => {
    render(<World shell={shell} panel={400} open={open} />);
    expect(canvas().hasAttribute('data-bar-words')).toBe(words);
});

it('regression: a bar drawn in the shell itself keeps its margin too, and nothing is left behind', () => {
    function Hosted({ shell }: { shell: number }) {
        const ref = useRef<HTMLDivElement | null>(null);
        usePanelWidth(ref, false);
        return <div className="aw-shell" ref={wide(shell)}><div ref={ref} /></div>;
    }
    const shell = (width: number) => render(<Hosted shell={width} />).container.querySelector('.aw-shell')!;
    expect(shell(BAR_WORDS + SHELL_BAR_MARGIN).hasAttribute('data-bar-words')).toBe(true);
    expect(shell(BAR_WORDS + SHELL_BAR_MARGIN - 1).hasAttribute('data-bar-words')).toBe(false);
});
