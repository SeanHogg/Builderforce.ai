// @vitest-environment jsdom
/** A place's badge clears its plate by the plate's real height: the second "Open in the panel" line made it 38px, under a fixed 30. */
import { render } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { Projector } from '@builderforce/stage3d/kit';
import { StageBus } from '../anchor/stageBus';
import { AGENT_WORLD_COPY_EN as copy } from '../../viewSpec/agentWorldCopy';
import { setPlateHeights } from '../world/signs/plateHeights';
import { Handles } from './Handles';
import { target } from './targetFixture';

const projector: Projector = {
    width: 800, height: 600, key: 'k', pxPerWorld: 1,
    project(_x, _y, _z, out) { out[0] = 400; out[1] = 300; return true; },
};

describe('a badge above its plate', () => {
    it('regression: it stands clear of a one-row plate and of a taller one, following the measured height', () => {
        const bus = new StageBus();
        bus.frame(projector);
        const door = target('door', { key: 'canvas:launch', source: 'place', pin: [0, 0, 0], plate: 'landmark:launch' });
        const { container } = render(<Handles bus={bus} copy={copy} ports={{}} targets={[door]} live={() => [door]} picked={null} asked={new Set<string>()}
            hidden={false} onPick={vi.fn()} onOver={vi.fn()} onFocusKey={vi.fn()} onClear={vi.fn()} />);
        const bottom = () => parseFloat(container.querySelector<HTMLElement>('[data-handle="canvas:launch"]')!.style.top);
        // Not measured yet: clear of one row.
        expect(bottom()).toBeLessThan(300 - 25);
        for (const height of [25, 38, 62]) {
            expect(setPlateHeights(bus, new Map([['landmark:launch', height]]))).toBe(true);
            bus.frame(projector);
            expect(bottom(), `${height}px plate`).toBeLessThan(300 - height);
        }
        expect(setPlateHeights(bus, new Map([['landmark:launch', 62]]))).toBe(false);
    });
});
