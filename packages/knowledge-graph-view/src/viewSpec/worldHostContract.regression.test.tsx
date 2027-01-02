// @vitest-environment jsdom
/** What a host offers reaches the World; what it does not offer is explained where a person looks for it, and what it has to tell is drawn. */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { WorldActivityState } from '@builderforce/agent-world/stage';
import { AGENT_WORLD_COPY_EN as copy } from './agentWorldCopy';
import type { RecordedReplay } from './recordedReplay';
import { IN_PAGE_HEADER, WORLD_CAPABILITIES, heldHostProps, notOffered, worldAbsences, worldHostProps, type WorldHostContract } from './worldHostContract';
import { AgentWorldSurface } from './worldSurface';

const ROOM_TAB = <p>room tab</p>, AGENTS = <p>agents tab</p>, CONTROLS = <button type="button" data-header-part="share">Share</button>;
/** Stand-ins: the contract hands these on, it never looks inside them. */
const offered = {
    editing: { editable: true }, people: [], interior: {}, room: {}, roomTab: ROOM_TAB, recorded: {}, sessionAgents: AGENTS, controls: CONTROLS, sessions: { list: [], entered: null, taken: [] }, towns: [],
    build: { layout: { things: {}, scenery: {}, decor: {} }, canLayout: false, tool: null }, notices: [],
} as unknown as WorldHostContract;
const nothing = (notices: WorldHostContract['notices'] = []) =>
    ({ ...Object.fromEntries(WORLD_CAPABILITIES.map(name => [name, notOffered('signedOut')])), notices }) as unknown as WorldHostContract;

beforeEach(() => { sessionStorage.clear(); });
afterEach(cleanup);

describe('regression: the World\'s contract with its hosts', () => {
    it('regression: everything a host offers is a prop of the World, and nothing is said to be missing', () => {
        const props = worldHostProps(offered, { tabPanels: { chats: 'chats' } });
        expect(props).toMatchObject({ editing: offered.editing, people: [], interior: {}, room: {}, recorded: {}, notices: [] });
        expect(props.placePanels?.room).toBe(ROOM_TAB);
        expect(props.tabPanels).toEqual({ chats: 'chats', agents: AGENTS });
        expect(props.controls).toBe(CONTROLS);
        expect(props.sessions).toBe(offered.sessions);
        expect(props.towns).toBe(offered.towns);
        expect(props.build).toBe(offered.build);
        expect(props.absent).toBeUndefined();
    });

    it('regression: controls that stand in the page\'s own header are neither drawn twice nor told to be missing', () => {
        const props = worldHostProps({ ...offered, controls: IN_PAGE_HEADER });
        expect(props.controls).toBeUndefined();
        expect(props.absent).toBeUndefined();
    });

    it('regression: a capability that is not offered is explained where it is looked for, with the reason', () => {
        const props = worldHostProps(nothing());
        const at = { room: props.placePanels?.room, agents: props.tabPanels?.agents, timeline: props.absent?.timeline, more: props.absent?.more };
        const words = {
            room: [copy.offerEditing, copy.offerRoom, copy.offerRoomTab], agents: [copy.offerPeople, copy.offerSessionAgents],
            timeline: [copy.offerRecorded], more: [copy.offerInterior, copy.offerControls, copy.offerSessions, copy.offerTowns, copy.offerBuild],
        };
        for (const [place, names] of Object.entries(words)) {
            render(<>{at[place as keyof typeof at]}</>);
            const line = screen.getByTestId('agent-world-not-offered');
            expect(line.children, place).toHaveLength(1);
            expect(line.textContent, place).toContain(copy.absentSignedOut);
            for (const name of names) expect(line.textContent, place).toContain(name);
            cleanup();
        }
        expect(Object.values(words).flat()).toHaveLength(WORLD_CAPABILITIES.length);
    });

    it('a line for each reason, and a person who may only look is told so', () => {
        const contract = { ...offered, editing: { editable: false }, recorded: notOffered('draft') } as unknown as WorldHostContract;
        expect([...worldAbsences(contract)]).toEqual([['viewOnly', ['editing']], ['draft', ['recorded']]]);
        // The World can still be looked around in.
        expect(worldHostProps(contract).editing).toBe(contract.editing);
        render(<>{worldHostProps({ ...contract, roomTab: notOffered('viewOnly') }, { copy: { absentViewOnly: 'Nur ansehen.' } }).placePanels?.room}</>);
        expect(screen.getByTestId('agent-world-not-offered').textContent).toContain('Nur ansehen.');
    });
});

describe('regression: in the World itself', () => {
    it('regression: no missing capability is a standing line; recorded days are explained where a time is picked', () => {
        const world: WorldActivityState = { agents: [{ id: 'a', role: 'A', source: 'chat', state: 'idle', lead: false, executive: false, runs: 0, tokens: 0, spentMc: 0, actions: 0 }], asks: [] };
        render(<AgentWorldSurface worldState={world} rewind={() => world} {...worldHostProps({ ...offered, interior: notOffered('failed'), recorded: notOffered('draft'), room: notOffered('draft'), editing: notOffered('draft') })} />);
        const line = screen.getAllByTestId('agent-world-not-offered').find(({ textContent }) => textContent?.includes(copy.offerRecorded))!;
        expect(line.closest('[hidden]')).not.toBeNull();
        fireEvent.click(screen.getByRole('button', { name: copy.replaySource }));
        expect(line.closest('[hidden]')).toBeNull();
    });

    it('regression: the session\'s controls stand in the World\'s header', () => {
        render(<AgentWorldSurface {...worldHostProps({ ...nothing(), controls: CONTROLS })} />);
        const header = within(screen.getByTestId('agent-world-header'));
        expect(header.getAllByRole('button', { name: 'Share' })).toHaveLength(1);
    });

    it('regression: an edit that was not saved is told over the World, and its button tries again', () => {
        const run = vi.fn();
        render(<AgentWorldSurface {...worldHostProps(nothing([{ id: 'save', tone: 'problem', text: 'Not saved.', actions: [{ id: 'retry', label: 'Try again', run }] }]))} />);
        const notice = within(screen.getByTestId('agent-world-notices')).getByRole('alert');
        expect(notice.textContent).toContain('Not saved.');
        fireEvent.click(within(notice).getByRole('button', { name: 'Try again' }));
        expect(run).toHaveBeenCalledOnce();
    });

    it('regression: what there is to decide is opened from its notice', () => {
        render(<AgentWorldSurface {...worldHostProps(nothing([{ id: 'conflicts', tone: 'problem', text: 'Two versions.', actions: [], review: { label: 'Choose', body: <p>both versions</p> } }]))} />);
        expect(screen.queryByText('both versions')).toBeNull();
        fireEvent.click(screen.getByRole('button', { name: 'Choose' }));
        expect(screen.getByText('both versions')).toBeTruthy();
    });

    it('regression: with nothing to tell there is no box for it', () => {
        render(<AgentWorldSurface {...worldHostProps(nothing())} />);
        expect(screen.queryByTestId('agent-world-notices')).toBeNull();
    });
});

it('regression: a World with no session on show keeps its ground as it is laid out, and nothing of the session or the tool', () => {
    const layout = {}, build = { layout, canLayout: true, tool: { mode: 'object' } };
    const held = heldHostProps(worldHostProps({ ...offered, build, recorded: notOffered('draft'), notices: [{ id: 'save', tone: 'problem', text: 'Not saved.', actions: [] }] } as unknown as WorldHostContract));
    expect(held).toEqual(expect.objectContaining({ notices: [], sessions: offered.sessions, towns: offered.towns, build: { layout, canLayout: false, tool: null } }));
    expect(held.build?.layout).toBe(layout);
    expect(Object.keys(held).sort()).toEqual(['build', 'notices', 'sessions', 'towns']);
    expect(Object.keys(heldHostProps(worldHostProps(nothing())))).toEqual(['notices']);
});

it('regression: recorded days that are offered are passed on as they are', () => {
    const recorded = { read: vi.fn() } as unknown as RecordedReplay;
    expect(worldHostProps({ ...offered, recorded }).recorded).toBe(recorded);
});
