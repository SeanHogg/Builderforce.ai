// @vitest-environment jsdom
/**
 * The object panel's full screen is ONE layer of the host's Escape stack (`pushEscapeLayer`), not a capture listener ahead
 * of it: a layer opened over full screen peels first, Esc then leaves full screen, and focus moves into the dialog and back.
 */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { pushEscapeLayer } from '@builderforce/stage3d/kit';
import { AGENT_WORLD_COPY_EN as copy } from './agentWorldCopy';
import { ObjectPanel } from './ObjectPanel';

afterEach(cleanup);

const escape = () => act(() => { fireEvent.keyDown(window, { key: 'Escape' }); });

describe('the object panel\'s full screen on the Escape stack', () => {
    it('regression: a layer opened over full screen takes Esc first; the next Esc leaves full screen and nothing under it', () => {
        const under = vi.fn();
        const popUnder = pushEscapeLayer(under);
        render(<ObjectPanel copy={copy} view={{ title: 'shop-site', running: false, onClose: vi.fn() }} />);
        fireEvent.click(screen.getByTestId('agent-world-object-fullscreen'));
        const over = vi.fn();
        const popOver = pushEscapeLayer(over);
        escape();
        expect(over).toHaveBeenCalledTimes(1);
        expect(screen.getByTestId('agent-world-object-full')).toBeTruthy();
        popOver();
        escape();
        expect(screen.queryByTestId('agent-world-object-full')).toBeNull();
        expect(under).not.toHaveBeenCalled();
        popUnder();
    });

    it('regression: full screen is a modal dialog that takes focus, and gives it back to Full screen on close', () => {
        render(<ObjectPanel copy={copy} view={{ title: 'shop-site', running: false, onClose: vi.fn() }} />);
        screen.getByTestId('agent-world-object-fullscreen').focus();
        fireEvent.click(screen.getByTestId('agent-world-object-fullscreen'));
        const dialog = screen.getByTestId('agent-world-object-full');
        expect(dialog.getAttribute('aria-modal')).toBe('true');
        expect(document.activeElement).toBe(dialog);
        escape();
        expect(document.activeElement).toBe(screen.getByTestId('agent-world-object-fullscreen'));
    });

    it('regression: full screen is drawn on <body>, over the site header, and its X leaves it', () => {
        render(<ObjectPanel copy={copy} view={{ title: 'shop-site', running: false, onClose: vi.fn() }} />);
        fireEvent.click(screen.getByTestId('agent-world-object-fullscreen'));
        expect(screen.getByTestId('agent-world-object-full').parentElement).toBe(document.body);
        fireEvent.click(screen.getByRole('button', { name: copy.exitFullScreen }));
        expect(screen.queryByTestId('agent-world-object-full')).toBeNull();
        expect(document.activeElement).toBe(screen.getByTestId('agent-world-object-fullscreen'));
    });
});
