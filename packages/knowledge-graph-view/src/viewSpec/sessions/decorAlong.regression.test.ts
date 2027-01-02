/** regression: what people put on a session's ground goes along with every move of it, and the outline is refused where it cannot. */
import { describe, expect, it, vi } from 'vitest';
import { DESIGN_LAYOUT, patchedLayout, type Decoration, type WorldLayout } from '@builderforce/creation-canvas-contract';
import { AGENT_WORLD_COPY_EN as copy } from '../agentWorldCopy';
import type { ChangeLayout } from '../build/worldBuild';
import { withDecorations } from './decorAlong';
import { areaOf, managedSessions } from './managedSessions.test-util';
import { settleHere } from './sessionActions';
import type { SessionAim } from './sessionDesk';
import { middleOf } from './sessionMoves';
import { aimText, whyNotThere } from './sessionWords';

const all = managedSessions(), home = areaOf(all, '1'), one = middleOf(home), two = middleOf(areaOf(all, '2'));
const BY = { x: two.x - one.x, z: two.z - one.z };
const aimBy = (dx: number, dz: number, wider = 0): SessionAim => ({ area: { x: home.x + dx, y: home.y + dz, w: home.w + wider, h: home.h }, refusal: null });

/** Session 1 alone with a lamp in its middle. It goes where it is put, and the ground keeps what it is told. */
function world(more: Readonly<Record<string, Decoration>> = {}) {
    const sessions = managedSessions(), { desk } = sessions.manage;
    sessions.list = sessions.list.filter(({ id }) => id === '1');
    let layout: WorldLayout = { ...DESIGN_LAYOUT, decor: { 'd-in': { kind: 'lamp', ...one }, ...more } };
    sessions.setArea.mockImplementation(async (id, area) => {
        if (area && !('off' in area)) sessions.list = sessions.list.map((entry) => (entry.id === id ? { ...entry, stand: { on: 'ground', auto: false, area } } : entry));
        return { ok: true };
    });
    const change = vi.fn<ChangeLayout>((patch) => { layout = patchedLayout(layout, patch); });
    desk.decorations = { now: () => layout, change };
    return { sessions, desk, change, lamp: () => layout.decor['d-in']!, put: (x: number) => { layout = patchedLayout(layout, { decor: { 'd-in': { kind: 'lamp', x, z: one.z } } }); } };
}

describe('a session that is moved', () => {
    it.each(['move', 'resize'] as const)('regression: takes its decorations along the second time as well (%s)', async (kind) => {
        const { sessions, change, lamp } = world(), task = { kind, id: '1' };
        expect(await settleHere(sessions, task, aimBy(BY.x, BY.z))).toBe(true);
        expect(change).toHaveBeenLastCalledWith(expect.anything(), true);
        expect([lamp().x, lamp().z]).toEqual([expect.closeTo(two.x, 1), expect.closeTo(two.z, 1)]);
        expect(await settleHere(sessions, task, aimBy(0, 0))).toBe(true);
        expect(change).toHaveBeenCalledTimes(2);
        expect([lamp().x, lamp().z]).toEqual([expect.closeTo(one.x, 1), expect.closeTo(one.z, 1)]);
    });

    it('regression: takes them from where they stand once it is moved, not from where they stood before', async () => {
        const { sessions, lamp, put } = world(), write = sessions.setArea.getMockImplementation()!;
        sessions.setArea.mockImplementationOnce(async (id, area) => { put(one.x + 1); return write(id, area); });
        await settleHere(sessions, { kind: 'move', id: '1' }, aimBy(BY.x, BY.z));
        expect(lamp().x).toBeCloseTo(two.x + 1, 1);
    });

    it('regression: leaves them when it only gets another size, and where the person may not change the ground', async () => {
        const wider = world();
        expect(await settleHere(wider.sessions, { kind: 'resize', id: '1' }, aimBy(0, 0, 2))).toBe(true);
        expect(wider.change).not.toHaveBeenCalled();
        const guest = world();
        guest.desk.decorations = null;
        expect(await settleHere(guest.sessions, { kind: 'move', id: '1' }, aimBy(BY.x, BY.z))).toBe(true);
        expect(guest.change).not.toHaveBeenCalled();
    });
});

describe('the outline of a session with decorations', () => {
    it('regression: is refused where they cannot follow, in words, and nothing is moved there', async () => {
        const { sessions, desk, change } = world({ 'd-there': { kind: 'pine', ...two } }), aim = withDecorations(aimBy(BY.x, BY.z), home, desk, copy);
        expect(whyNotThere(aim)).toEqual({ reason: 'along', text: copy.buildOverlapsDecor });
        expect(aimText(aim, copy)).toBe(copy.buildOverlapsDecor);
        expect(await settleHere(sessions, { kind: 'move', id: '1' }, aim)).toBe(false);
        expect(sessions.setArea).not.toHaveBeenCalled();
        expect(change).not.toHaveBeenCalled();
    });

    it('regression: is as it was where they can, and where nobody asks for them', () => {
        const { desk } = world(), aim = aimBy(BY.x, BY.z);
        expect(withDecorations(aim, home, desk, copy)).toBe(aim);
        desk.decorations = null;
        expect(withDecorations(aim, home, desk, copy)).toBe(aim);
    });
});
