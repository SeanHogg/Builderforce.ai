// @vitest-environment jsdom
/** The stage's Esc: it claims (prevents) a key it handled, and leaves one it had nothing for to the world shell's later steps. */
import { cleanup, render } from '@testing-library/react';
import { useRef } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useStageEscape } from './useStageEscape';

afterEach(cleanup);

function Box({ onEscape }: { onEscape: () => boolean | void }) {
    const box = useRef<HTMLDivElement>(null);
    useStageEscape(box, onEscape);
    return <div ref={box} />;
}

const escape = () => {
    const event = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
    window.dispatchEvent(event);
    return event;
};

describe('useStageEscape', () => {
    it('prevents a key the stage handled', () => {
        const onEscape = vi.fn();
        render(<Box onEscape={onEscape} />);
        expect(escape().defaultPrevented).toBe(true);
        expect(onEscape).toHaveBeenCalledTimes(1);
    });

    it('regression: a key the stage had nothing for (false) is left unclaimed for the shell (focus chat → blueprint → view)', () => {
        const onEscape = vi.fn(() => false);
        render(<Box onEscape={onEscape} />);
        expect(escape().defaultPrevented).toBe(false);
        expect(onEscape).toHaveBeenCalledTimes(1);
    });

    it('skips a key a pane already took', () => {
        const onEscape = vi.fn();
        render(<Box onEscape={onEscape} />);
        const event = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
        event.preventDefault();
        window.dispatchEvent(event);
        expect(onEscape).not.toHaveBeenCalled();
    });
});
