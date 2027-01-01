// @vitest-environment jsdom
/**
 * AE-G105: the ONE object panel's host-slot mode — what the web Canvas needs to draw its open app through the shared panel
 * instead of a panel of its own: a page frame the host lays its kept-alive element over, the readings, the host's own address
 * row and foot items, and the publish flow's pressed state.
 */
import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AGENT_WORLD_COPY_EN as copy } from './agentWorldCopy';
import { ObjectPanel } from './ObjectPanel';
import type { ObjectViewModel } from './objectViewModel';

afterEach(() => vi.restoreAllMocks());

const view = (extra: Partial<ObjectViewModel> = {}): ObjectViewModel => ({ title: 'shop-site', running: false, onClose: vi.fn(), ...extra });

describe('regression: the shared object panel carries a host\'s kept-alive page', () => {
    it('regression: a host slot is an empty page frame handed to the host, never veiled, and re-handed on full screen and back', () => {
        const bodySlot = vi.fn();
        render(<ObjectPanel copy={copy} view={view({ bodySlot, runnable: true, onRun: vi.fn() })} />);
        const frame = screen.getByTestId('agent-world-object-slot');
        expect(frame.childElementCount).toBe(0);
        expect(bodySlot).toHaveBeenLastCalledWith(frame);
        // The host's page reports its own state: the panel draws no "Not running" veil over it.
        expect(screen.queryByTestId('agent-world-object-veil')).toBeNull();
        fireEvent.click(screen.getByTestId('agent-world-object-fullscreen'));
        const full = screen.getByTestId('agent-world-object-full');
        const fullFrame = within(full).getByTestId('agent-world-object-slot');
        // The panel's frame was let go (React detaches a callback ref with null; it may pass more arguments).
        expect(bodySlot.mock.calls.some(([frame]) => frame == null)).toBe(true);
        expect(bodySlot).toHaveBeenLastCalledWith(fullFrame);
        fireEvent.keyDown(window, { key: 'Escape' });
        expect(screen.queryByTestId('agent-world-object-full')).toBeNull();
        expect(bodySlot).toHaveBeenLastCalledWith(screen.getByTestId('agent-world-object-slot'));
    });

    it('regression: the readings sit in the header, the lit one pressed, and a press goes to the host', () => {
        const onChange = vi.fn();
        render(<ObjectPanel copy={copy} view={view({ readings: { tabs: [{ id: 'preview', label: 'Preview' }, { id: 'code', label: 'Code' }], active: 'preview', onChange } })} />);
        const readings = screen.getByTestId('agent-world-object-readings');
        expect(readings.closest('.aw-ohead')).not.toBeNull();
        expect(readings.getAttribute('aria-label')).toBe(copy.readings);
        expect(within(readings).getByRole('button', { name: 'Preview' }).getAttribute('aria-pressed')).toBe('true');
        fireEvent.click(within(readings).getByRole('button', { name: 'Code' }));
        expect(onChange).toHaveBeenCalledWith('code');
    });

    it('regression: a host address row replaces the panel\'s own, and the host\'s foot items lead the foot before the note', () => {
        render(<ObjectPanel copy={copy} view={view({ url: 'https://shop.example', toolbar: <div data-testid="host-row">row</div>, foot: <button type="button">Problems (2)</button> })} />);
        const bar = screen.getByTestId('agent-world-object-bar');
        expect(within(bar).getByTestId('host-row')).toBeTruthy();
        expect(within(bar).queryByTestId('agent-world-object-address')).toBeNull();
        expect(within(bar).queryByTestId('agent-world-object-newtab')).toBeNull();
        expect(screen.getByTestId('agent-world-object').querySelector('.aw-ohead [data-testid="host-row"]')).toBeNull();
        const foot = screen.getByTestId('agent-world-object-foot');
        expect(within(foot).getByRole('button', { name: 'Problems (2)' })).toBeTruthy();
        expect(within(foot).getByTestId('agent-world-object-note').textContent).toBe(copy.objectNote);
    });

    it('regression: Open in a new tab says why it is disabled while nothing is live, and opens the live address once it is', () => {
        const open = vi.spyOn(window, 'open').mockImplementation(() => null);
        const { rerender } = render(<ObjectPanel copy={copy} view={view()} />);
        const button = () => screen.getByTestId('agent-world-object-newtab') as HTMLButtonElement;
        expect(button().getAttribute('aria-disabled')).toBe('true');
        expect(button().title).toBe(copy.openNewTabUnavailable);
        rerender(<ObjectPanel copy={copy} view={view({ url: 'https://shop.example', running: true })} />);
        expect(button().getAttribute('aria-disabled')).toBeNull();
        fireEvent.click(button());
        expect(open).toHaveBeenCalledWith('https://shop.example/', '_blank', 'noopener,noreferrer');
    });

    it('regression: Publish reads pressed while the host\'s publish flow is open', () => {
        const onPublish = vi.fn();
        const { rerender } = render(<ObjectPanel copy={copy} view={view({ onPublish, publishActive: false })} />);
        expect(screen.getByTestId('agent-world-object-publish').getAttribute('aria-pressed')).toBe('false');
        rerender(<ObjectPanel copy={copy} view={view({ onPublish, publishActive: true })} />);
        expect(screen.getByTestId('agent-world-object-publish').getAttribute('aria-pressed')).toBe('true');
        fireEvent.click(screen.getByTestId('agent-world-object-publish'));
        expect(onPublish).toHaveBeenCalledTimes(1);
    });

    it('regression: a host\'s run status sits in the address row; a host-slot page gets no device switch (its host sizes it)', () => {
        const { unmount } = render(<ObjectPanel copy={copy} view={view({ bodySlot: vi.fn(), status: 'Failed to start' })} />);
        expect(within(screen.getByTestId('agent-world-object-bar')).getByTestId('agent-world-object-status').textContent).toBe('Failed to start');
        expect(screen.queryByRole('group', { name: copy.device })).toBeNull();
        unmount();
        render(<ObjectPanel copy={copy} view={view()} />);
        expect(screen.getByRole('group', { name: copy.device })).not.toBeNull();
        expect(screen.queryByTestId('agent-world-object-status')).toBeNull();
    });
});
