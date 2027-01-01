// @vitest-environment jsdom
/** The object bar's host actions: a chip only where the host lets it, and deleting only from the collapsed Danger zone. */
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { Projector } from '@builderforce/stage3d/kit';
import { AGENT_WORLD_COPY_EN as copy } from '../../viewSpec/agentWorldCopy';
import type { StageBus } from '../anchor/stageBus';
import { ActionBar } from './ActionBar';
import { actionLabel, barActions, type ActionPorts } from './affordances';
import { target } from './targetFixture';

const projector = { width: 800, height: 600, key: 'k', pxPerWorld: 1, project(_x: number, _y: number, _z: number, out: Float64Array) { out[0] = 400; out[1] = 300; return true; } } as Projector;
const bus = { projector, onFrame: () => () => true } as unknown as StageBus;
const card = target('card', { source: 'place' });

describe('the object bar', () => {
    it('regression: without an editing host a card offers Open only', () => {
        expect(barActions(card, { openPlace: vi.fn() })).toEqual(['open']);
    });

    it('regression: a hidden object offers Show, any other Hide', () => {
        const ports = (hidden: boolean): ActionPorts => ({ object: { actions: () => ({ hide: vi.fn() }), locked: () => false, hidden: () => hidden } });
        expect(actionLabel('hide', card, ports(true), copy)).toBe('Show');
        expect(actionLabel('hide', card, ports(false), copy)).toBe('Hide');
    });

    it('regression: a locked object says Unlock, and Delete waits in the collapsed Danger zone', () => {
        const lock = vi.fn(), remove = vi.fn();
        const ports: ActionPorts = { object: { actions: () => ({ lock, delete: remove }), locked: () => true } };
        const { container } = render(<ActionBar bus={bus} copy={copy} ports={ports} target={card} live={() => card} focusFirst={false} onClose={vi.fn()} />);
        fireEvent.click(screen.getByText('Unlock'));
        expect(lock).toHaveBeenCalledTimes(1);
        const zone = container.querySelector('details')!;
        expect(zone.open).toBe(false);
        expect(zone.querySelector('summary')!.textContent).toBe('Danger zone');
        fireEvent.click(zone.querySelector('[data-act="delete"]')!);
        expect(remove).toHaveBeenCalledTimes(1);
    });
});
