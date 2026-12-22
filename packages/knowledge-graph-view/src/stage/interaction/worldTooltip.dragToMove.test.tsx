// @vitest-environment jsdom
/** M:4549: hovering a piece in Design mode reads its name, then "Drag to move"; any other object keeps its primary verb. */
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { Projector } from '@builderforce/stage3d/kit';
import type { StageBus } from '../anchor/stageBus';
import { AGENT_WORLD_COPY_EN as copy } from '../../viewSpec/agentWorldCopy';
import { target } from './targetFixture';
import { WorldTooltip } from './WorldTooltip';

const projector = { width: 800, height: 600, key: 'k', pxPerWorld: 10, project(_x: number, _y: number, _z: number, out: number[]) { out[0] = 400; out[1] = 300; return true; } } as unknown as Projector;
const bus = { projector, proxyRoot: null, onFrame: () => () => true, onSettle: () => () => true } as unknown as StageBus;
const pointer = () => ({ x: 10, y: 10 });

describe('the hover tip on a piece', () => {
    it('regression: a piece Design mode can move says "Drag to move"', () => {
        const piece = target('furniture', { name: 'Desk', tag: { key: 'furniture:desk-1', kind: 'furniture', name: 'Desk', move: () => {} } });
        render(<WorldTooltip bus={bus} copy={copy} ports={{}} target={piece} pointer={pointer} />);
        expect(screen.getByTestId('aw-tip').textContent).toBe(`Desk${copy.dragToMove}`);
    });

    it('keeps the primary verb on an object that cannot be moved', () => {
        render(<WorldTooltip bus={bus} copy={copy} ports={{}} target={target('kiosk', { name: 'Insights' })} pointer={pointer} />);
        expect(screen.getByTestId('aw-tip').textContent).toContain(copy.handleHint);
    });
});
