// @vitest-environment jsdom
/** Full screen is drawn on <body>, outside the host's tree: the host's `themeClass` carries its CSS variables there. */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AGENT_WORLD_COPY_EN as copy } from './agentWorldCopy';
import { ObjectPanel } from './ObjectPanel';

afterEach(cleanup);

const fullScreen = (themeClass?: string) => {
    render(<ObjectPanel copy={copy} view={{ title: 'Notes', running: false, onClose: vi.fn(), ...(themeClass && { themeClass }) }} />);
    const panelClass = screen.getByTestId('agent-world-object').className;
    fireEvent.click(screen.getByTestId('agent-world-object-fullscreen'));
    return { panelClass, fullClass: screen.getByTestId('agent-world-object-full').className };
};

describe('the object panel\'s full screen keeps the host\'s colours', () => {
    it('regression: full screen carries the host\'s themeClass beside its own; the panel, inside the host, does not', () => {
        expect(fullScreen('host-palette')).toEqual({ panelClass: 'aw-object', fullClass: 'aw-objfull host-palette' });
    });

    it('regression: with no themeClass, full screen has only its own class', () => {
        expect(fullScreen().fullClass).toBe('aw-objfull');
    });
});
