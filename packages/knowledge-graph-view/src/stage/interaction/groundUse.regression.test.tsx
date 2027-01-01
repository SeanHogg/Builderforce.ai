// @vitest-environment jsdom
/** A tool in hand (the pen, or an object waiting for its spot): the objects' own controls step aside for the ground. */
import { render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { Projector } from '@builderforce/stage3d/kit';
import { AGENT_WORLD_COPY_EN as copy } from '../../viewSpec/agentWorldCopy';
import type { WorldEditing } from '../../viewSpec/worldEditing';
import type { StageBus } from '../anchor/stageBus';
import FIELD_CSS from '../world/field/field.css?raw';
import { groundUse } from './groundUse';
import { InteractionDom, type InteractionDomProps } from './InteractionDom';
import INTERACTION_CSS from './interaction.css?raw';
import { target } from './targetFixture';

const projector = { width: 800, height: 600, key: 'k', pxPerWorld: 10, project(x: number, y: number, z: number, out: Float64Array) { out[0] = 400 + x * 10; out[1] = 300 + z * 10 - y * 10; return true; } } as Projector;
const bus = { projector, onFrame: () => () => true } as unknown as StageBus;
const card = target('card', { key: 'a', source: 'place', ref: 'a' }), other = target('kiosk', { key: 'b', min: [20, 0, 0], max: [22, 3, 2] });
const roster = [card, other];

const props = (over: Partial<InteractionDomProps> = {}): InteractionDomProps => ({
    bus, copy, ports: { openPlace: vi.fn() }, roster, live: () => roster, picked: { key: 'a', how: 'pointer' }, hover: null, over: null, focus: null, mode: 'look',
    pointer: () => null, groundAt: () => null, onPick: vi.fn(), onOver: vi.fn(), onFocusKey: vi.fn(), onClear: vi.fn(), ...over,
});
const badge = (key: string) => document.querySelector<HTMLButtonElement>(`[data-handle="${key}"]`)!;

describe('a tool in hand', () => {
    it('regression: one rule says what the next press on the ground does, and an object waiting for its spot comes before the pen', () => {
        const placing = { name: 'Note' } as WorldEditing['placing'], pen = { stroke: vi.fn() } as unknown as WorldEditing['pen'];
        expect(groundUse({ placing, pen })).toBe('place');
        expect(groundUse({ placing: null, pen })).toBe('draw');
        expect(groundUse({ placing: null, pen: null })).toBeNull();
        expect(groundUse(undefined)).toBeNull();
    });

    it.each(['draw', 'place'] as const)('regression: the picked object has no bar over the ground while the next press is to %s, and keeps its badge', (use) => {
        const { rerender } = render(<InteractionDom {...props()} />);
        expect(screen.getByTestId('aw-actbar')).toBeTruthy();
        expect(badge('a').hidden).toBe(true);
        expect(screen.getByTestId('aw-handles').dataset.groundUse).toBeUndefined();
        rerender(<InteractionDom {...props({ use })} />);
        expect(screen.queryByTestId('aw-actbar')).toBeNull();
        expect(badge('a').hidden).toBe(false);
        expect(screen.getByTestId('aw-handles').dataset.groundUse).toBe(use);
    });

    it('regression: the badges and the open questions let the pointer through to the ground', () => {
        expect(INTERACTION_CSS).toMatch(/\.aw-handles\[data-ground-use\] \.aw-handle \{ pointer-events: none; \}/);
        expect(FIELD_CSS).toMatch(/\.aw-waiting\[data-ground-use\] \.aw-waiting__ask \{ pointer-events: none; \}/);
    });

    it('regression: the keyboard goes from the bar to the object\'s badge, and back to the bar when the tool is put away', async () => {
        const { rerender } = render(<InteractionDom {...props()} />);
        screen.getByTestId('aw-actbar').querySelector('button')!.focus();
        rerender(<InteractionDom {...props({ use: 'draw' })} />);
        await waitFor(() => expect(document.activeElement).toBe(badge('a')));
        rerender(<InteractionDom {...props({ use: 'draw', focus: 'a' })} />);
        rerender(<InteractionDom {...props({ focus: 'a' })} />);
        expect(screen.getByTestId('aw-actbar').contains(document.activeElement)).toBe(true);
    });

    it('regression: a focus that was somewhere else stays there', async () => {
        const page = (over: Partial<InteractionDomProps>) => <><input aria-label="Prompt" /><InteractionDom {...props(over)} /></>;
        const { rerender } = render(page({}));
        screen.getByLabelText('Prompt').focus();
        rerender(page({ use: 'draw' }));
        await new Promise((done) => { requestAnimationFrame(done); });
        expect(document.activeElement).toBe(screen.getByLabelText('Prompt'));
    });
});
