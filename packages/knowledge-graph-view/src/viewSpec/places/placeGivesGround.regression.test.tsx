// @vitest-environment jsdom
/** regression: what is done on the ground needs the ground open, so the place over it is closed then, by its host's own close. */
import { act, fireEvent, render, screen } from '@testing-library/react';
import { DESIGN_LAYOUT } from '@builderforce/creation-canvas-contract';
import { useContext, useEffect, useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildTool, editingOf } from '../../stage/world/build/buildHand.test-util';
import { AgentWorldSurface } from '../AgentWorldSurface';
import type { WorldBuild } from '../build/worldBuild';
import { managedSessions } from '../sessions/managedSessions.test-util';
import type { FocusTab } from '../usePanelFront';
import { NARROW_VIEWS_QUERY } from '../WorldViewsMenu';
import { WorldGraphContext, type RigChrome } from '../worldGraph';

const focus = vi.fn(), placeClosed = vi.fn(), objectClosed = vi.fn();
afterEach(() => { vi.unstubAllGlobals(); vi.clearAllMocks(); sessionStorage.clear(); localStorage.clear(); });

const RIG: RigChrome = { nav: vi.fn(), heading: 0, depth: 1, focus };
/** A stage that draws: it publishes its rig once, like the real one. */
function DrawnStage() {
    const publishRig = useContext(WorldGraphContext)?.publishRig;
    useEffect(() => { publishRig?.(RIG); }, [publishRig]);
    return <div />;
}
const STAGE = <DrawnStage />, EDITING = editingOf();
const BUILD_OFF: WorldBuild = { layout: DESIGN_LAYOUT, canLayout: true, tool: null }, BUILD_ON: WorldBuild = { ...BUILD_OFF, tool: buildTool() };

interface HostProps {
    sessions: ReturnType<typeof managedSessions>;
    /** The place has the full width. */
    wide?: boolean;
    withPlace?: boolean;
    withObject?: boolean;
    build?: WorldBuild;
    focusTab?: FocusTab;
}

function Host({ sessions, wide = false, withPlace = true, withObject = false, build = BUILD_OFF, focusTab }: HostProps) {
    const [place, setPlace] = useState(withPlace), [object, setObject] = useState(withObject);
    return <AgentWorldSurface stage={STAGE} initiallyOpen={false} sessions={sessions} editing={EDITING} build={build} {...(focusTab && { focusTab })}
        {...(place && { place: { key: 'quality', title: 'Quality', pageSlot: () => {}, full: { on: wide, toggle: () => {} }, onClose: () => { placeClosed(); setPlace(false); } } })}
        objectView={object ? { title: 'Room', running: false, body: <p>room</p>, onClose: () => { objectClosed(); setObject(false); } } : undefined} />;
}

const phone = () => vi.stubGlobal('matchMedia', (query: string) => ({ matches: query === NARROW_VIEWS_QUERY, media: query, addEventListener: () => {}, removeEventListener: () => {} }));
const isOpen = () => screen.getByTestId('agent-world-surface').getAttribute('data-open') === 'true';
const closes = () => [placeClosed.mock.calls.length, objectClosed.mock.calls.length];

/** The ways a person begins something on the ground. */
const BEGIN = {
    'Build': (given: HostProps) => { const { rerender } = render(<Host {...given} />); return () => rerender(<Host {...given} build={BUILD_ON} />); },
    'placing a session': (given: HostProps) => { render(<Host {...given} />); return task(given, { kind: 'place', title: 'New', hue: 10 }); },
    'moving a session': (given: HostProps) => { render(<Host {...given} />); return task(given, { kind: 'move', id: '2' }); },
    'resizing a session': (given: HostProps) => { render(<Host {...given} />); return task(given, { kind: 'resize', id: '2' }); },
};
const WAYS = Object.keys(BEGIN) as (keyof typeof BEGIN)[];

function task({ sessions }: HostProps, next: Parameters<ReturnType<typeof managedSessions>['manage']['desk']['start']>[0]) {
    act(() => { sessions.manage.desk.showGround(); });
    return () => act(() => sessions.manage.desk.start(next));
}

describe('something begun on the ground while a place is open', () => {
    it.each(WAYS)('regression: on a phone, %s closes the place', (way) => {
        phone();
        const begin = BEGIN[way]({ sessions: managedSessions() });
        expect([isOpen(), closes()]).toEqual([true, [0, 0]]);
        begin();
        expect([isOpen(), closes()]).toEqual([false, [1, 0]]);
    });

    it.each(WAYS)('regression: on a desktop, %s closes a place at full width', (way) => {
        const begin = BEGIN[way]({ sessions: managedSessions(), wide: true });
        expect([isOpen(), closes()]).toEqual([true, [0, 0]]);
        begin();
        expect([isOpen(), closes()]).toEqual([false, [1, 0]]);
    });

    it.each(WAYS)('on a desktop, %s leaves a place beside the ground open', (way) => {
        BEGIN[way]({ sessions: managedSessions() })();
        expect([isOpen(), closes()]).toEqual([true, [0, 0]]);
    });

    it('regression: on a phone the object behind the place goes with it', () => {
        phone();
        BEGIN['Build']({ sessions: managedSessions(), withObject: true })();
        expect([isOpen(), closes()]).toEqual([false, [1, 1]]);
    });
});

describe('a flight from the World map in front of what is open', () => {
    const flyFrom = (given: Omit<HostProps, 'sessions'>) => {
        const sessions = managedSessions();
        const { rerender } = render(<Host sessions={sessions} {...given} />);
        rerender(<Host sessions={sessions} {...given} focusTab={{ tab: 'map', nonce: 1 }} />);
        fireEvent.click(screen.getByTestId('agent-world-map').querySelector('[data-map-session="2"]')!);
        expect(focus).toHaveBeenCalledTimes(1);
    };

    it.each([
        ['place', { withPlace: true }, [1, 0]],
        ['object', { withPlace: false, withObject: true }, [0, 1]],
    ] as const)('regression: on a phone the covered %s is not in front again over the flight', (_what, given, closed) => {
        phone();
        flyFrom(given);
        expect([isOpen(), closes()]).toEqual([false, closed]);
    });

    it('on a desktop the map and the place behind it stay open', () => {
        flyFrom({});
        expect(screen.getByTestId('agent-world-map')).toBeTruthy();
        expect([isOpen(), closes()]).toEqual([true, [0, 0]]);
    });
});
