import { describe, expect, it } from 'vitest';
import { AGENT_WORLD_COPY_EN as copy } from '../agentWorldCopy';
import type { SessionStep } from './sessionDesk';
import { aimText, groundText, problemText, reasonOf, stepText } from './sessionWords';

const rect = { x: 0, y: 0, w: 14.4, h: 10 };
const session = { id: 's', name: 'Launch', rect };

describe('what the World says of a session in hand', () => {
    it('regression: names what is in the way; a session the person is not in has no name', () => {
        const said = (refusal: Parameters<typeof reasonOf>[0]) => groundText(reasonOf(refusal), copy);
        expect(said({ reason: 'taken', by: session })).toBe('Overlaps Launch');
        expect(said({ reason: 'taken', by: { ...session, name: null } })).toBe(copy.groundOthers);
        expect(said({ reason: 'taken', by: { ...session, name: 'Make Town', site: 'town' } })).toBe(copy.groundTown);
        expect([said({ reason: 'water' }), said({ reason: 'edge' })]).toEqual([copy.groundWater, copy.groundEdge]);
    });

    it('the outline tells its size, what it stops at, or why it may not stand there', () => {
        expect(aimText({ area: rect, refusal: null }, copy)).toBe('14 × 10');
        expect(aimText({ area: rect, refusal: null, stoppedBy: { reason: 'taken', by: session } }, copy)).toBe('14 × 10 · Stops here: Overlaps Launch');
        expect(aimText({ area: rect, refusal: { reason: 'water' } }, copy)).toBe(copy.groundWater);
    });

    it('a refusal points to the green ground only while that is on show', () => {
        const problem = { code: 'ground', why: { reason: 'water' } } as const;
        expect(problemText(problem, copy)).toBe(copy.groundWater);
        expect(problemText(problem, copy, true)).toBe(`${copy.groundWater}. Choose green ground.`);
        expect(problemText({ code: 'session_running' }, copy, true)).toBe(copy.sessionRunningProblem);
    });

    it('regression: says it when the plan has no room, and when somebody is editing an object that would go', () => {
        expect(problemText({ code: 'planLimit' }, copy)).toBe(copy.sessionPlanLimit);
        expect(problemText({ code: 'session_object_held' }, copy)).toBe(copy.sessionObjectHeld);
    });

    it('every step that can be taken back is told by its session\'s name', () => {
        const of = { id: 'a', title: 'Plan' }, before = null;
        const steps: SessionStep[] = [
            { ...of, kind: 'moved', before }, { ...of, kind: 'resized', before }, { ...of, kind: 'takenOff', before }, { ...of, kind: 'edited', name: 'Old', before },
            { ...of, kind: 'merged', mergeId: 'm' }, { ...of, kind: 'archived' }, { ...of, kind: 'deleted' },
        ];
        const told = steps.map((step) => stepText(step, copy));
        for (const text of told) expect(text).toContain('Plan');
        expect(new Set(told).size).toBe(steps.length);
    });
});
