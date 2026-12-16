import { describe, expect, it } from 'vitest';
import { AGENT_COLOURS, laneColour } from './agentColours';
import {
    advanceScrub, agentLaneColour, agentToken, behindLabel, behindMs, budgetShare, cursorRatio, DIAMOND_PX, LANE_MAX_PX, laneRows, mmss, plotWidth, plotX, ratioAtX,
    timelineEnd, timelineModel, tokenColour,
} from './timelineLanes';

const style = (vars: Record<string, string>, color = '') => ({ getPropertyValue: (name: string) => vars[name] ?? '', color });

describe('timelineModel', () => {
    it('one lane per agent in join order, spanning its first to last event', () => {
        const model = timelineModel([{ agentId: 'b', ts: 50 }, { agentId: 'a', ts: 10 }, { agentId: 'b', ts: 90 }, { agentId: 'a', ts: 30 }], undefined);
        expect(model.lanes).toEqual([{ agentId: 'a', from: 10, to: 30 }, { agentId: 'b', from: 50, to: 90 }]);
        expect(model.ticks).toHaveLength(4);
        expect(model.start).toBe(10);
        expect(model.span).toBe(80);
        expect(model.session).toBe(true);
        expect(model.empty).toBe(false);
    });

    it('a wait gives an idle agent its own lane and widens the axis', () => {
        const model = timelineModel([{ agentId: 'a', ts: 10 }], undefined, [{ agentId: 'c', ts: 200 }]);
        expect(model.lanes.map(l => l.agentId)).toEqual(['a', 'c']);
        expect(timelineEnd(model)).toBe(200);
    });

    it('commits alone share the axis but are not a live session', () => {
        const model = timelineModel([], [{ sha: 'abc', title: 'One', at: '2026-01-01T00:00:00Z', refs: [] }, { sha: 'bad', title: 'Bad', at: 'not a date', refs: [] }]);
        expect(model.marks).toEqual([{ sha: 'abc', at: Date.parse('2026-01-01T00:00:00Z') }]);
        expect(model.session).toBe(false);
        expect(model.empty).toBe(false);
    });

    it('nothing at all is empty, on a 0..1 axis', () => {
        const model = timelineModel([], undefined, [], [Number.NaN]);
        expect(model).toMatchObject({ empty: true, session: false, start: 0, span: 1, flags: [] });
    });
});

describe('cursor and live playback', () => {
    const axis = { start: 1000, span: 1000 };

    it('the cursor follows the scrub, else the replayed commit, else the head', () => {
        expect(cursorRatio(axis, 1500)).toBe(0.5);
        expect(cursorRatio(axis, 5000)).toBe(1);
        expect(cursorRatio(axis, undefined, 1250)).toBe(0.25);
        expect(cursorRatio(axis, undefined)).toBe(1);
    });

    it('how far behind the head the scrub is', () => {
        expect(behindMs(axis, undefined)).toBe(0);
        expect(behindMs(axis, 1400)).toBe(600);
        expect(behindMs(axis, 9000)).toBe(0);
    });

    it('playback advances at the speed and stops at the head', () => {
        expect(advanceScrub(1000, 100, 1, 2000)).toBe(1100);
        expect(advanceScrub(1000, 100, 4, 2000)).toBe(1400);
        expect(advanceScrub(1000, -50, 2, 2000)).toBe(1000);
        expect(advanceScrub(1900, 100, 1, 2000)).toBeUndefined();
    });
});

describe('geometry', () => {
    it('maps moments and pointers onto the plot, a diamond in from each end', () => {
        const axis = { start: 0, span: 100 };
        expect(plotX(0, axis, 110)).toBe(DIAMOND_PX);
        expect(plotX(100, axis, 110)).toBe(110 - DIAMOND_PX);
        expect(ratioAtX(DIAMOND_PX, 110)).toBe(0);
        expect(ratioAtX(55, 110)).toBe(0.5);
        expect(ratioAtX(500, 110)).toBe(1);
        expect(plotWidth(0)).toBe(1);
    });

    it('lanes are at most the mockup height and shrink to fit above the axis', () => {
        const few = laneRows(2, 50);
        expect(few.bar).toBe(LANE_MAX_PX - 1);
        expect(few.y(1) - few.y(0)).toBe(LANE_MAX_PX);
        const many = laneRows(40, 50);
        expect(many.y(40)).toBeLessThanOrEqual(many.axis - DIAMOND_PX);
        expect(many.bar).toBeGreaterThanOrEqual(1);
    });
});

describe('colours', () => {
    it('an agent takes the stage token for its slot, else its lane colour', () => {
        const slot = agentToken('a');
        expect(slot).toMatch(/^--stage-agent-[1-7]$/);
        expect(agentToken('a')).toBe(slot);
        // Every lane slot maps onto one of the stage's seven agent tokens.
        expect(new Set(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j'].map(agentToken)).size).toBeLessThanOrEqual(AGENT_COLOURS.length);
        expect(agentLaneColour('a', style({ [slot]: ' rgb(1, 2, 3) ' }))).toBe('rgb(1, 2, 3)');
        expect(agentLaneColour('a', style({}))).toBe(laneColour('a'));
        expect(agentLaneColour('a')).toBe(laneColour('a'));
    });

    it('a token, else the element text colour, never a literal', () => {
        expect(tokenColour(style({ '--bf-danger': 'red' }), '--bf-danger')).toBe('red');
        expect(tokenColour(style({}, 'rgb(9, 9, 9)'), '--bf-danger')).toBe('rgb(9, 9, 9)');
        expect(tokenColour(style({}), '--bf-danger')).toBe('currentColor');
    });
});

describe('budget and clock', () => {
    it('the share spent, capped, and whether it is used up', () => {
        expect(budgetShare({ spent: 1.5, cap: 5, period: 'day' })).toEqual({ percent: 30, over: false });
        expect(budgetShare({ spent: 6, cap: 5, period: 'day' })).toEqual({ percent: 100, over: true });
        expect(budgetShare({ spent: 0, cap: 0, period: 'month' })).toEqual({ percent: 0, over: false });
    });

    it('minutes are not wrapped into hours, and the behind label drops the leading zero', () => {
        expect(mmss((586 * 60 + 57) * 1000)).toBe('586:57');
        expect(mmss(-5)).toBe('00:00');
        expect(behindLabel(42_000)).toBe('0:42');
        expect(behindLabel(60_000)).toBe('1:00');
    });
});
