// @vitest-environment jsdom
/** The HQ room's plate and the object panel: its open row says "Open in the panel", its other rows open through openPlace. */
import { cleanup, fireEvent, render, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Projector } from '@builderforce/stage3d/kit';
import { StageBus } from '../../anchor/stageBus';
import { AGENT_WORLD_COPY_EN as copy } from '../../../viewSpec/agentWorldCopy';
import type { AgentWorldRow } from '../../../viewSpec/agentWorldTypes';
import { SignsOverlay } from './WorldSigns';

const projector: Projector = {
    width: 800, height: 600, pxPerWorld: 1, key: 'k',
    project(_x, _y, _z, out) { out[0] = 400; out[1] = 300; return true; },
};
const busAt = () => { const bus = new StageBus(); bus.frame(projector); return bus; };

afterEach(cleanup);

describe('the HQ plate and the object panel', () => {
    it('regression: the HQ room\'s plate says "Open in the panel" on its open row and opens its other row through openPlace', () => {
        const openPlace = vi.fn(), focusPanel = vi.fn();
        const hq: AgentWorldRow[] = [{ id: 'canvas:chat', title: 'Chat', landmark: 'hq' }, { id: 'canvas:room', title: 'Room design', landmark: 'hq' }];
        render(<SignsOverlay bus={busAt()} places={hq} copy={copy} agents={[]} openPlace={openPlace} openId="canvas:chat" focusPanel={focusPanel} />);
        const plate = document.querySelector<HTMLElement>('[data-place="hq"]')!;
        fireEvent.click(within(plate).getByRole('button', { name: new RegExp(copy.signInPanel) }));
        expect(focusPanel).toHaveBeenCalledTimes(1);
        fireEvent.click(within(plate).getByRole('button', { name: 'Room design' }));
        expect(openPlace).toHaveBeenCalledWith('canvas:room');
    });
});
