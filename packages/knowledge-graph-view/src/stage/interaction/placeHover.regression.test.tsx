// @vitest-environment jsdom
/**
 * Issue 6 (the Canvas World vs its mockup): hovering a place object showed no card — the tooltip only followed a badge
 * under the pointer or a stage mark, never the place's own object — and its badge sat on the object's top, under its name
 * plate. In the mockup (M:2849-2852, `verbLine` M:2914) every object hovers by a ray through its hit box with
 * "<Name>" / "<verb> · click for its actions", and its pin chip ("Open") stands above its name plate.
 */
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Ray, Vector3 } from 'three';
import type { Projector } from '@builderforce/stage3d/kit';
import type { StageBus } from '../anchor/stageBus';
import { AGENT_WORLD_COPY_EN as copy } from '../../viewSpec/agentWorldCopy';
import type { AgentWorldRow } from '../../viewSpec/agentWorldTypes';
import { placeAnchors } from '../world/placeAnchors';
import { kindOfPlace } from '../world/placeRegistry';
import { fitHandles, modesFor, plateClearance } from './handleLayout';
import { hoverTargetOn } from './hoverPick';
import { anchorOf, badgeAnchorOf, pinToPlates } from './targets';
import { target, viewAt } from './targetFixture';
import { WorldTooltip } from './WorldTooltip';

const projector = { width: 800, height: 600, key: 'k', pxPerWorld: 10, project(_x: number, _y: number, _z: number, out: number[]) { out[0] = 400; out[1] = 300; return true; } } as unknown as Projector;
const bus = { projector, proxyRoot: null, onFrame: () => () => true, onSettle: () => () => true } as unknown as StageBus;
const pointer = () => ({ x: 10, y: 10 });

/** A ray straight down onto (x, z). */
const down = (x: number, z: number) => new Ray(new Vector3(x, 100, z), new Vector3(0, -1, 0));

describe('hovering a place object', () => {
    it('regression: the hover card of a place reads its name, then "Open · click for its actions"', () => {
        const launch: AgentWorldRow = { id: 'canvas:launch', title: 'Launch', landmark: 'launch' };
        const t = target(kindOfPlace(launch), { key: launch.id, ref: launch.id, source: 'place', name: launch.title });
        render(<WorldTooltip bus={bus} copy={copy} ports={{ openPlace: () => {} }} target={t} pointer={pointer} />);
        const tip = screen.getByTestId('aw-tip');
        expect(tip.querySelector('.aw-tip__name')!.textContent).toBe('Launch');
        expect(tip.querySelector('.aw-tip__verb')!.textContent).toBe(`${copy.actOpen} · ${copy.handleHint}`);
        expect(tip.querySelector('.aw-tip__verb')!.textContent).toBe('Open · click for its actions');
    });

    it('regression: the pointer over a place object hovers it (a ray through its box), not only its badge', () => {
        const kiosk = target('kiosk', { key: 'canvas:app', source: 'place', min: [10, 0, 10], max: [14, 4, 12] });
        const building = target('building', { key: 'node:api', source: 'mark', min: [-2, 0, -2], max: [2, 9, 2] });
        expect(hoverTargetOn(down(12, 11), [building, kiosk])?.key).toBe('canvas:app');
        expect(hoverTargetOn(down(30, 30), [building, kiosk])).toBeNull();
        // A stage mark is the stage picker's: never hovered through here.
        expect(hoverTargetOn(down(0, 0), [building, kiosk])).toBeNull();
    });

    it('regression: an agent or a piece inside the HQ room hovers itself, not the room round it (one rule for places and agents)', () => {
        const hq = target('door', { key: 'canvas:chat', source: 'place', min: [-10, 0, -8], max: [10, 6, 8] });
        const agent = target('agent', { key: 'agent:a', source: 'agent', min: [-1, 0, -1], max: [1, 3, 1] });
        expect(hoverTargetOn(down(0, 0), [hq, agent])?.key).toBe('agent:a');
        expect(hoverTargetOn(down(6, 6), [hq, agent])?.key).toBe('canvas:chat');
    });
});

describe('the pin chip above the name plate', () => {
    const places: AgentWorldRow[] = [
        { id: 'canvas:launch', title: 'Launch', landmark: 'launch' },
        { id: 'tour', title: 'Presentation', landmark: 'launch' },
        { id: 'canvas:app', title: 'App', landmark: 'app' },
    ];

    it('regression: a place\'s badge pins on its plate\'s anchor; anything else on its object\'s top', () => {
        const anchors = placeAnchors(places);
        const launch = target('door', { key: 'canvas:launch', ref: 'canvas:launch', source: 'place' });
        const app = target('app', { key: 'canvas:app', ref: 'canvas:app', source: 'place' });
        const agent = target('agent', { key: 'agent:a', ref: 'a', source: 'agent' });
        const [pinnedLaunch, pinnedApp, plainAgent] = pinToPlates([launch, app, agent], anchors);
        expect(pinnedLaunch!.pin).toEqual(anchors.find((a) => a.id === 'landmark:launch')!.label);
        expect(pinnedApp!.pin).toEqual(anchors.find((a) => a.id === 'kiosk:canvas:app')!.label);
        expect(badgeAnchorOf(pinnedLaunch!)).toEqual(pinnedLaunch!.pin);
        expect(plainAgent!.pin).toBeUndefined();
        expect(badgeAnchorOf(plainAgent!)).toEqual(anchorOf(plainAgent!));
    });

    it('regression: a pinned badge stands clear above its plate', () => {
        const view = viewAt(39);
        const [plain] = fitHandles([{ key: 'a', x: 400, y: 300, verbWidth: 60, asked: true }], view);
        const [pinned] = fitHandles([{ key: 'a', x: 400, y: 300, verbWidth: 60, asked: true, lift: plateClearance() }], view);
        expect(pinned!.top).toBe(300 - plateClearance());
        expect(pinned!.top).toBeLessThan(plain!.top);
    });

    it('regression: the badge zoom bands are the mockup\'s camera distances (icon from rig.r 58 in, verbs from 40 in), not a dot at the opening view', () => {
        // The mockup opens at rig.r 52, and reads the distance alone: a short stage shows the same badges as a tall one.
        for (const height of [600, 900]) {
            expect(modesFor(viewAt(52, height), false, 0), `${height}px`).toEqual(['icon', 'dot']);
            expect(modesFor(viewAt(57.9, height), false, 0), `${height}px`).toEqual(['icon', 'dot']);
            expect(modesFor(viewAt(58.1, height), false, 0), `${height}px`).toEqual(['dot']);
            expect(modesFor(viewAt(40.1, height), false, 0), `${height}px`).toEqual(['icon', 'dot']);
            expect(modesFor(viewAt(39.9, height), false, 2)[0], `${height}px`).toBe('verb');
            expect(modesFor(viewAt(39.9, height), false, 3)[0], `${height}px`).toBe('icon');
            const [opening] = fitHandles([{ key: 'a', x: 400, y: 300, verbWidth: 60, asked: false }], viewAt(52, height));
            expect(opening!.mode, `${height}px`).toBe('icon');
        }
    });
});
