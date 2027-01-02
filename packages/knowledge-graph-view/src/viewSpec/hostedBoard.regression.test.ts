/** A host that draws the World itself always fills the whole contract, with its board or with the reason there is none. */
import { describe, expect, it, vi } from 'vitest';
import { AGENT_WORLD_COPY_EN as copy } from './agentWorldCopy';
import { hostedWorldContract, placesOfBoth, type BoardPhase, type BoardState, type BoardWorld, type WorldGround } from './hostedBoard';
import type { WorldSessions } from './sessions/worldSessions';
import { WORLD_CAPABILITIES, worldAbsences } from './worldHostContract';

const REASONS: Record<BoardPhase, string> = { none: 'noSession', connecting: 'connecting', ready: 'connecting', failed: 'unreachable', signedOut: 'signedOut', crashed: 'failed' };
const run = vi.fn();
const stateOf = (phase: BoardPhase): BoardState =>
    (phase === 'failed' || phase === 'signedOut' ? { phase, action: { label: 'Do it', run } } : { phase });

describe('hostedWorldContract', () => {
    it.each(Object.entries(REASONS) as [BoardPhase, string][])('regression: with no board (%s) every capability of it names the reason', (phase, reason) => {
        const contract = hostedWorldContract(null, stateOf(phase));
        expect(Object.keys(contract).sort()).toEqual([...WORLD_CAPABILITIES, 'notices'].sort());
        expect([...worldAbsences(contract)]).toEqual([[reason, [...WORLD_CAPABILITIES]]]);
    });

    it('regression: where the person can do something about it, the World says so with the button for it', () => {
        expect(hostedWorldContract(null, stateOf('connecting')).notices).toEqual([]);
        for (const phase of ['failed', 'signedOut'] as const) {
            const [notice] = hostedWorldContract(null, stateOf(phase)).notices;
            expect(notice!.text).toBe(phase === 'failed' ? copy.absentUnreachable : copy.absentSignedOut);
            expect(notice!.actions).toEqual([{ id: phase, label: 'Do it', run }]);
        }
        expect(hostedWorldContract(null, stateOf('failed'), { absentUnreachable: 'Nicht erreichbar.' }).notices[0]!.text).toBe('Nicht erreichbar.');
    });

    it('regression: what the host knows better than the words for its phase is what is said', () => {
        const state: BoardState = { phase: 'failed', text: 'Signed in to another workspace.', action: { label: 'Do it', run } };
        expect(hostedWorldContract(null, state).notices).toEqual([{ id: 'board', tone: 'problem', text: 'Signed in to another workspace.', actions: [{ id: 'failed', label: 'Do it', run }] }]);
    });

    it('regression: the sessions and the towns stand without a board too; sessions that cannot be read name the reason', () => {
        const towns: WorldGround['towns'] = [], sessions = { list: [], entered: null } as unknown as WorldSessions;
        const build: WorldGround['build'] = { layout: { things: {}, scenery: {}, decor: {} }, canLayout: false, tool: null };
        const contract = hostedWorldContract(null, stateOf('signedOut'), {}, { towns, sessions, build, flight: {} });
        expect(contract.towns).toBe(towns);
        // So does what the workspace laid out.
        expect(contract.build).toBe(build);
        expect(contract.sessions).toBe(sessions);
        expect([...worldAbsences(contract)]).toEqual([['signedOut', WORLD_CAPABILITIES.filter(name => name !== 'sessions' && name !== 'towns' && name !== 'build')]]);
        expect(hostedWorldContract(null, stateOf('failed'), {}, { towns, sessions: null, build, flight: {} }).sessions).toEqual({ notOffered: 'unreachable' });
    });

    it('regression: what the header has of the whole World\'s own stands there while there is no board', () => {
        const controls = 'build button' as unknown as NonNullable<WorldGround['controls']>;
        const ground = { towns: [], sessions: null, build: { layout: { things: {}, scenery: {}, decor: {} }, canLayout: true, tool: null }, flight: {} };
        expect(hostedWorldContract(null, stateOf('none'), {}, { ...ground, controls }).controls).toBe(controls);
        expect(hostedWorldContract(null, stateOf('none'), {}, ground).controls).toEqual({ notOffered: 'noSession' });
    });

    it('regression: with the board every capability is the board\'s, its office and what it has to tell too', () => {
        const offered = { editing: { editable: true }, people: [], interior: {}, room: {}, roomTab: 'tab', recorded: {}, sessionAgents: 'agents', controls: 'controls', build: {}, notices: [] };
        const contract = hostedWorldContract({ contract: offered } as unknown as BoardWorld, { phase: 'ready' });
        expect(contract).toBe(offered);
        expect(worldAbsences(contract).size).toBe(0);
    });
});

describe('placesOfBoth', () => {
    const pages = [{ id: 'canvas:health', title: 'Health', landmark: 'insights' as const }];

    it('regression: one landmark for what both have, and every object of the board', () => {
        const places = [
            { id: 'canvas:insights', title: 'Insights', landmark: 'insights' as const },
            { id: 'canvas:health', title: 'Again' },
            { id: 'object:a', title: 'A', landmark: 'insights' as const, object: {} as never },
            { id: 'object:b', title: 'B' },
        ];
        const both = placesOfBoth(pages, { places, privateIds: new Set(['object:b']) });
        expect(both.map(({ id }) => id)).toEqual(['canvas:health', 'object:a', 'object:b']);
        expect(both[0]).toBe(pages[0]);
        // An exported World goes without its name.
        expect(both[2]).toMatchObject({ private: true });
        expect(both[1]).not.toHaveProperty('private');
    });
});
