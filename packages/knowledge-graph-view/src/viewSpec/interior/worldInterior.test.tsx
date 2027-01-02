// @vitest-environment jsdom
/**
 * Going inside an object in the World, through the shell itself: Enter → the breadcrumb, the three readings, a step, a check and
 * its Fix, and out again. jsdom has no WebGL, so this is also the whole of it on a phone and where the World cannot be drawn.
 */
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { useContext, useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { WorkspaceSiteContext, type WorkspaceSiteValue } from '../../stage/world/hq/siteContext';
import { AGENT_WORLD_COPY_EN as copy } from '../agentWorldCopy';
import { AgentWorldSurface } from '../AgentWorldSurface';
import type { ObjectViewModel } from '../objectViewModel';
import { campaignSource } from './interiorFixture';
import type { InteriorSource } from './interiorSource';
import { PLAY_STEP_MS } from './useWorldInterior';

afterEach(() => { cleanup(); vi.useRealTimers(); });

let world: WorkspaceSiteValue | null = null;
function PlacesProbe() {
    world = useContext(WorkspaceSiteContext);
    return null;
}

const places = [{ id: 'object:mail', title: 'Spring mail', landmark: 'card' as const }, { id: 'object:site', title: 'Shop', landmark: 'site' as const }];

function Host({ interior, onPlace = () => {} }: { interior: InteriorSource; onPlace?: (id: string) => void }) {
    const [view, setView] = useState<ObjectViewModel>();
    return <AgentWorldSurface stage={<PlacesProbe />} places={places} interior={interior}
        onPlace={(id) => { onPlace(id); setView({ title: `panel of ${id}`, running: false, chromeless: true, onClose: () => setView(undefined) }); }}
        {...(view && { objectView: view })} />;
}

const inside = () => screen.getByTestId('agent-world-inside');
const tab = (name: string) => fireEvent.click(within(screen.getByRole('tablist', { name: copy.insideTabs })).getByRole('tab', { name }));
const press = (name: string | RegExp) => fireEvent.click(within(inside()).getByRole('button', { name }));
const crumbs = () => screen.queryByTestId('agent-world-crumbs')?.textContent ?? '';
const escape = () => fireEvent.keyDown(window, { key: 'Escape' });
const enter = (interior = campaignSource(), onPlace?: (id: string) => void) => {
    render(<Host interior={interior} {...(onPlace && { onPlace })} />);
    act(() => world!.interior!.enter('object:mail'));
};

describe('going in and out', () => {
    it('regression: Enter shows the object\'s parts, names it in the breadcrumb and puts the World out of reach', () => {
        enter();
        expect(screen.getByText('Subject')).toBeTruthy();
        expect(crumbs()).toContain('Spring mail');
        const stage = document.querySelector('.aw-stage')!;
        expect(stage.hasAttribute('data-inside')).toBe(true);
        expect(stage.querySelector('.aw-stage__content')!.hasAttribute('inert')).toBe(true);
    });

    it('regression: the interior tabs share the panel header and remain usable in full screen', () => {
        enter();
        const tabs = () => screen.getByRole('tablist', { name: copy.insideTabs });
        const expand = screen.getByTestId('agent-world-object-fullscreen');
        expect(expand.closest('.aw-ohead')?.contains(tabs())).toBe(true);
        expect(inside().contains(tabs())).toBe(false);
        fireEvent.click(expand);
        tab(copy.insideChecks);
        expect(within(inside()).getByRole('tabpanel', { name: copy.insideChecks })).toBeTruthy();
        fireEvent.click(screen.getByRole('button', { name: copy.exitFullScreen }));
        expect(within(tabs()).getByRole('tab', { name: copy.insideChecks }).getAttribute('aria-selected')).toBe('true');
    });

    it('goes on into a part, and Esc comes back one step at a time', () => {
        enter();
        press(`${copy.actEnter} Audience`);
        expect(crumbs()).toContain('Audience');
        expect(screen.getByText('Regulars')).toBeTruthy();
        escape();
        expect(crumbs()).not.toContain('Audience');
        escape();
        expect(screen.queryByTestId('agent-world-inside')).toBeNull();
        expect(document.querySelector('.aw-stage')!.hasAttribute('data-inside')).toBe(false);
    });

    it('a part that is another object is entered as that object, and home leaves them all', () => {
        enter();
        press(`${copy.actEnter} Landing page`);
        expect(crumbs()).toContain('Shop');
        expect(screen.getByText(copy.insideNoParts)).toBeTruthy();
        fireEvent.click(within(screen.getByTestId('agent-world-crumbs')).getByRole('button', { name: copy.home }));
        expect(screen.queryByTestId('agent-world-inside')).toBeNull();
    });

    it('regression: the open object\'s own panel has Enter too, so nothing depends on the 3D world', () => {
        render(<Host interior={campaignSource()} />);
        act(() => world!.openPlace('object:mail'));
        fireEvent.click(screen.getByTestId('agent-world-object-enter'));
        expect(inside()).toBeTruthy();
        escape();
        // In the panel: the header names the open object too.
        expect(screen.getByText('panel of object:mail', { selector: 'b' })).toBeTruthy();
    });

    it('an object deleted while a person is inside it leaves them in the World', () => {
        const { rerender } = render(<Host interior={campaignSource()} />);
        act(() => world!.interior!.enter('object:mail'));
        rerender(<Host interior={campaignSource({ read: () => null })} />);
        expect(screen.queryByTestId('agent-world-inside')).toBeNull();
    });

    it('a World whose host registers nothing has no way in', () => {
        render(<AgentWorldSurface stage={<PlacesProbe />} places={places} onPlace={() => {}} />);
        expect(world!.interior).toBeUndefined();
    });
});

describe('the flow', () => {
    it('a step opens its part, and an unmeasured hop says so', () => {
        enter();
        tab(copy.insideFlow);
        const steps = within(inside()).getAllByRole('listitem');
        expect(steps.map((step) => step.dataset.measured)).toEqual(['true', 'false']);
        expect(screen.getByText(copy.insideFlowKey)).toBeTruthy();
        press(/Sender → Reader/);
        expect(screen.getByRole('group', { name: 'Audience' })).toBeTruthy();
    });

    it('Play walks the steps and stops at the last', () => {
        vi.useFakeTimers();
        enter();
        tab(copy.insideFlow);
        press(copy.play);
        const current = () => inside().querySelector('[aria-current="step"]')?.getAttribute('data-step');
        expect(current()).toBe('0');
        act(() => { vi.advanceTimersByTime(PLAY_STEP_MS); });
        expect(current()).toBe('1');
        act(() => { vi.advanceTimersByTime(PLAY_STEP_MS); });
        expect(within(inside()).getByRole('button', { name: copy.play }).getAttribute('aria-pressed')).toBe('false');
    });
});

describe('the checks', () => {
    it('regression: pass, fail, unknown and advice each say which they are', () => {
        enter();
        tab(copy.insideChecks);
        const verdicts = [...inside().querySelectorAll('[data-rule]')].map((row) => [row.getAttribute('data-rule'), row.getAttribute('data-verdict')]);
        expect(verdicts).toEqual([['subject', 'fail'], ['sender', 'unknown'], ['page', 'pass'], ['short', 'advice']]);
        // Nothing to fix on a pass, an unknown, or a part with no editor.
        expect(within(inside()).getAllByText(copy.insideFix)).toHaveLength(1);
    });

    it('regression: Fix opens the part\'s own editor, ready to type', () => {
        const editor = vi.fn((_place: string, field: string, label: string) => <input aria-label={label} data-field={field} />);
        enter(campaignSource({ editor }));
        tab(copy.insideChecks);
        press('Fix Subject');
        expect(editor).toHaveBeenCalledWith('object:mail', 'subject', 'Subject');
        expect(document.activeElement).toBe(screen.getByRole('textbox', { name: 'Subject' }));
    });

    it('a field with no editor here opens the object\'s own panel, and Esc comes back inside', () => {
        const onPlace = vi.fn();
        enter(campaignSource(), onPlace);
        press(/Subject/);
        press('Open Spring mail');
        expect(onPlace).toHaveBeenCalledWith('object:mail');
        // In the panel: the header names the open object too.
        expect(screen.getByText('panel of object:mail', { selector: 'b' })).toBeTruthy();
        escape();
        expect(inside()).toBeTruthy();
    });
});

describe('the server half', () => {
    it('regression: the anatomy shows at once, a failed read offers Retry, and what it answers is read back', async () => {
        const load = vi.fn().mockRejectedValueOnce(new Error('down')).mockResolvedValue({ sent: 3 });
        const read = vi.fn(campaignSource().read);
        enter(campaignSource({ load, read }));
        expect(screen.getByText('Subject')).toBeTruthy();
        expect(within(inside()).getByRole('status').textContent).toContain(copy.insideReading);
        const alert = await within(inside()).findByRole('alert');
        expect(alert.textContent).toContain(copy.insideReadFailed);
        expect(read).toHaveBeenLastCalledWith('object:mail', undefined);
        fireEvent.click(within(alert).getByRole('button', { name: copy.retry }));
        await waitFor(() => expect(read).toHaveBeenLastCalledWith('object:mail', { sent: 3 }));
        expect(within(inside()).queryByRole('alert')).toBeNull();
    });

    it('Check again reads it again; a board edit does not', async () => {
        const load = vi.fn().mockResolvedValue({});
        const { rerender } = render(<Host interior={campaignSource({ load })} />);
        act(() => world!.interior!.enter('object:mail'));
        await waitFor(() => expect(load).toHaveBeenCalledTimes(1));
        await act(async () => { rerender(<Host interior={campaignSource({ load })} />); });
        expect(load).toHaveBeenCalledTimes(1);
        tab(copy.insideChecks);
        await act(async () => { press(copy.insideCheckAgain); });
        expect(load).toHaveBeenCalledTimes(2);
    });
});
