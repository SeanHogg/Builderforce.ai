// @vitest-environment jsdom
/** The signs and the object panel: "Expand and run" runs, and the open object's sign and plate say "Open in the panel". */
import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { Projector } from '@builderforce/stage3d/kit';
import { StageBus } from '../../anchor/stageBus';
import { AGENT_WORLD_COPY_EN as copy } from '../../../viewSpec/agentWorldCopy';
import type { AgentWorldRow } from '../../../viewSpec/agentWorldTypes';
import { SignsOverlay, siteSignPorts } from './WorldSigns';

const projector: Projector = {
    width: 800, height: 600, pxPerWorld: 1, key: 'k',
    project(_x, _y, _z, out) { out[0] = 400; out[1] = 300; return true; },
};
const busAt = () => { const bus = new StageBus(); bus.frame(projector); return bus; };
const shop: AgentWorldRow = { id: 'object:shop', title: 'shop-site', landmark: 'site' };
const launch: AgentWorldRow = { id: 'canvas:launch', title: 'Launch', landmark: 'launch' };

describe('signs and the object panel', () => {
    it('regression: a stopped lot\'s "Expand and run" runs it through the site\'s place action; Expand only opens it', () => {
        const openPlace = vi.fn(), placeAction = vi.fn();
        render(<SignsOverlay bus={busAt()} places={[shop]} copy={copy} agents={[]} {...siteSignPorts({ openPlace, placeAction })} />);
        const sign = screen.getByRole('region', { name: 'shop-site' });
        fireEvent.click(within(sign).getByRole('button', { name: /Expand and run/ }));
        expect(placeAction).toHaveBeenCalledWith('object:shop', 'run');
        fireEvent.click(within(sign).getByRole('button', { name: 'Expand' }));
        expect(openPlace).toHaveBeenCalledWith('object:shop');
    });

    it('regression: the open lot\'s sign and the open landmark\'s plate say "Open in the panel" and bring the panel forward', () => {
        const openPlace = vi.fn(), focusPanel = vi.fn();
        render(<SignsOverlay bus={busAt()} places={[shop, launch]} copy={copy} agents={[]} openPlace={openPlace} openId="object:shop" focusPanel={focusPanel} />);
        const sign = screen.getByRole('region', { name: 'shop-site' });
        expect(within(sign).queryByRole('button', { name: /Expand/ })).toBeNull();
        fireEvent.click(within(sign).getByRole('button', { name: copy.signInPanel }));
        expect(focusPanel).toHaveBeenCalledTimes(1);
        // The launch pad is not the open object: its plate opens it.
        const plate = document.querySelector<HTMLElement>('[data-place="landmark:launch"]')!;
        fireEvent.click(within(plate).getByRole('button', { name: 'Launch' }));
        expect(openPlace).toHaveBeenCalledWith('canvas:launch');
    });

    it('regression: the open landmark\'s plate row says "Open in the panel" and focuses the panel', () => {
        const openPlace = vi.fn(), focusPanel = vi.fn();
        render(<SignsOverlay bus={busAt()} places={[launch]} copy={copy} agents={[]} openPlace={openPlace} openId="canvas:launch" focusPanel={focusPanel} />);
        const plate = document.querySelector<HTMLElement>('[data-place="landmark:launch"]')!;
        const row = within(plate).getByRole('button');
        expect(row.textContent).toContain(copy.signInPanel);
        fireEvent.click(row);
        expect(focusPanel).toHaveBeenCalledTimes(1);
        expect(openPlace).not.toHaveBeenCalled();
    });
});
