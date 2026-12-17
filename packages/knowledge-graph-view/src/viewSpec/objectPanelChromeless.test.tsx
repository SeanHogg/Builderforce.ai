// @vitest-environment jsdom
/** A host surface that is not a page (Insights, Ideas, a document…) in the ONE object panel: header and body only. */
import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { AGENT_WORLD_COPY_EN as copy } from './agentWorldCopy';
import type { ObjectViewModel } from './agentWorldTypes';
import { ObjectPanel } from './ObjectPanel';

const surface = (extra: Partial<ObjectViewModel> = {}): ObjectViewModel => ({
    title: 'Insights', body: <section data-testid="surface-body">insights</section>, running: false, runnable: false, chromeless: true,
    onClose: vi.fn(), ...extra,
});

describe('regression: a chromeless object (a host surface) in the object panel', () => {
    it('regression: draws the header (title, Full screen, X) and the body, and no address row, device switch or foot', () => {
        const v = surface();
        render(<ObjectPanel copy={copy} view={v} />);
        const panel = screen.getByTestId('agent-world-object');
        const head = panel.querySelector('.aw-ohead') as HTMLElement;
        expect(within(head).getByText('Insights')).toBeTruthy();
        expect(within(head).getByTestId('agent-world-object-fullscreen')).toBeTruthy();
        expect(screen.queryByTestId('agent-world-object-bar')).toBeNull();
        expect(screen.queryByTestId('agent-world-object-address')).toBeNull();
        expect(screen.queryByRole('group', { name: copy.device })).toBeNull();
        expect(screen.queryByTestId('agent-world-object-foot')).toBeNull();
        expect(screen.queryByTestId('agent-world-object-veil')).toBeNull();
        fireEvent.click(within(head).getByTestId('agent-world-object-close'));
        expect(v.onClose).toHaveBeenCalledTimes(1);
    });

    it('regression: the surface is the panel body itself (its direct child), so it can fill the panel', () => {
        render(<ObjectPanel copy={copy} view={surface()} />);
        const body = screen.getByTestId('surface-body');
        expect(body.parentElement?.classList.contains('aw-obody')).toBe(true);
        expect(body.parentElement?.parentElement).toBe(screen.getByTestId('agent-world-object'));
    });

    it('regression: the host surface\'s own controls and status ride a slim bar (no address row, device switch or foot)', () => {
        render(<ObjectPanel copy={copy} view={surface({ toolbar: <select aria-label="Window" />, status: 'Live' })} />);
        const bar = screen.getByTestId('agent-world-object-bar');
        expect(bar.getAttribute('data-slim')).toBe('true');
        expect(within(bar).getByRole('combobox', { name: 'Window' })).toBeTruthy();
        expect(within(bar).getByTestId('agent-world-object-status').textContent).toBe('Live');
        expect(screen.queryByTestId('agent-world-object-address')).toBeNull();
        expect(screen.queryByRole('group', { name: copy.device })).toBeNull();
        expect(screen.queryByTestId('agent-world-object-foot')).toBeNull();
    });

    it('regression: a page (not chromeless) still draws its address row and foot', () => {
        render(<ObjectPanel copy={copy} view={surface({ chromeless: undefined })} />);
        expect(screen.getByTestId('agent-world-object-bar')).toBeTruthy();
        expect(screen.getByTestId('agent-world-object-foot')).toBeTruthy();
    });
});
