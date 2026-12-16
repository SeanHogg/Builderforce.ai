// @vitest-environment jsdom
/** WP-F: the signs layer's DOM (lot signs, place plates, the gate-anchored site sign) and its pure placement. */
import { fireEvent, render, screen, within } from '@testing-library/react';
import { useContext } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Projector } from '@builderforce/stage3d/kit';
import { StageBus } from '../../anchor/stageBus';
import { AgentWorldSurface } from '../../../viewSpec/AgentWorldSurface';
import { AGENT_WORLD_COPY_EN as copy } from '../../../viewSpec/agentWorldCopy';
import type { AgentWorldRow } from '../../../viewSpec/agentWorldTypes';
import { WorldGraphContext } from '../../../viewSpec/worldGraph';
import { siteLod } from '../../../viewSpec/SiteSign';
import { WORLD_LAYERS, layersFor } from '../worldLayers';
import { SignsOverlay, WorldSigns } from './WorldSigns';
import { keepOnStage, type PlacedSign } from './keepOnStage';
import { agentsOnLot, lotFiles } from './lotAnchors';

/** A camera that sees everything near: every point lands mid-stage. */
const projector = (pxPerWorld = 1): Projector => ({
    width: 800, height: 600, pxPerWorld, key: 'k' + pxPerWorld,
    project(_x, _y, _z, out) { out[0] = 400; out[1] = 300; return true; },
});
const busAt = (pxPerWorld = 1) => { const bus = new StageBus(); bus.frame(projector(pxPerWorld)); return bus; };
const shop: AgentWorldRow = { id: 'object:shop', title: 'shop-site', landmark: 'site', url: 'shop.builderforce.app' };
const lotState = { run: { 'object:shop': 'running' as const }, folders: { 'object:shop': [{ name: 'pages', files: 3 }, { name: 'styles', files: 3 }] } };
const builder = { id: 'a', role: 'Site builder', focus: 'shop-site/styles/theme.css' };

afterEach(() => vi.restoreAllMocks());

describe('website lot signs', () => {
    it('regression: a running lot sign says Running with its address, its files and the agents on it', () => {
        render(<SignsOverlay bus={busAt()} places={[shop]} lots={lotState} copy={copy} agents={[builder]} openPlace={vi.fn()} />);
        const sign = screen.getByRole('region', { name: 'shop-site' });
        expect(sign.hidden).toBe(false);
        expect(sign.dataset.run).toBe('running');
        expect(sign.textContent).toContain('Website');
        expect(sign.textContent).toContain('Running · shop.builderforce.app');
        expect(sign.textContent).toContain('6 files · 1 agent here');
        expect(within(sign).queryByRole('button', { name: /Expand and run/ })).toBeNull();
        expect(sign.hasAttribute('data-near')).toBe(true);
        expect(document.querySelector('[data-storey="object:shop|pages"]')!.textContent).toBe('pages/ · 3');
    });

    it('regression: a stopped lot sign offers Expand and run and Expand, both opening the lot in the panel', () => {
        const open = vi.fn();
        render(<SignsOverlay bus={busAt()} places={[shop]} copy={copy} agents={[]} openPlace={open} />);
        const sign = screen.getByRole('region', { name: 'shop-site' });
        expect(sign.dataset.run).toBe('stopped');
        expect(sign.textContent).toContain('Not running · Expand to run');
        fireEvent.click(within(sign).getByRole('button', { name: /Expand and run/ }));
        fireEvent.click(within(sign).getByRole('button', { name: 'Expand' }));
        expect(open).toHaveBeenCalledTimes(2);
        expect(open).toHaveBeenCalledWith('object:shop');
        expect(document.querySelector('[data-badge]')).toBeNull();
    });

    it('hides a sign that is too far to read and keeps the Running badge in its place', () => {
        render(<SignsOverlay bus={busAt(.1)} places={[shop]} lots={lotState} copy={copy} agents={[]} />);
        // A hidden element has no accessible name (dom-accessibility-api), so the sign is found by its lot, not by role and name.
        const sign = document.querySelector<HTMLElement>('[data-lot-sign="object:shop"]')!;
        expect(sign.getAttribute('aria-label')).toBe('shop-site');
        expect(sign.hidden).toBe(true);
        expect((document.querySelector('[data-badge="object:shop"]') as HTMLElement).hidden).toBe(false);
    });
});

describe('place plates', () => {
    it('regression: a landmark\'s rows are ONE plate pinned at its label anchor, and the landmarks draw no interim labels', () => {
        const open = vi.fn();
        render(<SignsOverlay bus={busAt()} places={[{ id: 'tour', title: 'Present', landmark: 'launch' }]} copy={copy} agents={[]} openPlace={open} />);
        const plate = document.querySelector<HTMLElement>('[data-place="landmark:launch"]')!;
        expect(plate.hidden).toBe(false);
        fireEvent.click(within(plate).getByRole('button', { name: 'Present' }));
        expect(open).toHaveBeenCalledWith('tour');
        expect(document.querySelector('.aw-site-label')).toBeNull();
    });
});

describe('site sign at the gate', () => {
    function GateStage() {
        const graph = useContext(WorldGraphContext);
        return <SignsOverlay bus={busAt()} places={[]} copy={copy} agents={[]} {...(graph ? { publishSiteSign: graph.publishSiteSign } : {})} />;
    }

    it('regression: the shell\'s one site sign portals into the gate anchor the signs layer publishes, and back on unmount', () => {
        const view = render(<AgentWorldSurface site={{ status: 'idle' }} stage={<GateStage />} />);
        expect(screen.getAllByTestId('agent-world-site-sign')).toHaveLength(1);
        expect(screen.getByTestId('agent-world-sign-anchor').contains(screen.getByTestId('agent-world-site-sign'))).toBe(true);
        expect(screen.getByTestId('agent-world-site-sign').dataset.tone).toBe('info');
        view.rerender(<AgentWorldSurface site={{ status: 'idle' }} stage={<div />} />);
        expect(screen.getAllByTestId('agent-world-site-sign')).toHaveLength(1);
        expect(screen.queryByTestId('agent-world-sign-anchor')).toBeNull();
    });

    it('fills the street level-of-detail pips as a load reads its files', () => {
        expect(siteLod({ status: 'ready' })).toBe(3);
        expect(siteLod({ status: 'loading', filesDone: 5, filesTotal: 10 })).toBe(2);
        expect(siteLod({ status: 'error' })).toBe(0);
    });

    it('is a world-scope layer registered once', () => {
        expect(WORLD_LAYERS.filter(layer => layer.id === 'signs')).toEqual([{ id: 'signs', scope: 'world', Component: WorldSigns }]);
        expect(layersFor(false).some(layer => layer.id === 'signs')).toBe(false);
    });
});

describe('keepOnStage', () => {
    it('keeps a sign off the edges, below the HUD row and off a sign already placed', () => {
        const placed: PlacedSign[] = [];
        expect(keepOnStage({ x: 5, y: 20, ok: true }, { width: 100, height: 40 }, 800, placed)).toEqual({ x: 58, y: 96 });
        expect(keepOnStage({ x: 60, y: 96, ok: true }, { width: 100, height: 40 }, 800, placed)).toEqual({ x: 60, y: 144 });
        expect(keepOnStage({ x: 790, y: 300, ok: true }, { width: 100, height: 40 }, 800, [])!.x).toBe(800 - 58 - 60);
        expect(keepOnStage({ x: 400, y: 900, ok: true }, { width: 100, height: 40 }, 800, [], { bottom: 600 })!.y).toBe(592);
        expect(keepOnStage({ x: 400, y: 300, ok: false }, { width: 100, height: 40 }, 800, [])).toBeNull();
    });

    it('counts a lot\'s files and the agents working under its folder', () => {
        expect(lotFiles(lotState, 'object:shop')).toBe(6);
        expect(lotFiles({}, 'object:shop')).toBeUndefined();
        expect(agentsOnLot(shop, [builder, { focus: 'docs/a.md' }, {}])).toBe(1);
    });
});
