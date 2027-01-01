import { describe, expect, it, vi } from 'vitest';
import type { SceneChrome } from '../worldGraph';
import { CAMPAIGN, campaignSource } from './interiorFixture';
import { frameOfPart, joinScene, levelOf, pathToPart, stepOfNode, subjectOfStep, verdictOf } from './interiorLevel';
import { interiorReducer, OUTSIDE } from './interiorState';

const source = campaignSource();
const level = (path: readonly string[] = []) => levelOf({ placeId: 'object:mail', path }, source.read('object:mail'), source);

describe('the level a person is on', () => {
    it('is the object, then a part with parts of its own, then nothing once it is gone', () => {
        expect(level()).toMatchObject({ name: 'Spring mail', parts: CAMPAIGN.parts });
        const inside = level(['audience'])!;
        expect(inside.name).toBe('Audience');
        expect(inside.parts.map(({ id }) => id)).toEqual(['audience:vip']);
        // Only the rules about what is in here; the flow stays the object's whole one.
        expect(inside.checks.map(({ rule }) => rule)).toEqual(['short']);
        expect(inside.diagram.edges).toHaveLength(2);
        expect(level(['subject'])).toBeNull();
        expect(levelOf({ placeId: 'object:mail', path: [] }, null, source)).toBeNull();
    });

    it('regression: a hop nobody counts is never a zero, and a counted zero is not "not measured"', () => {
        const [sent, visited] = level()!.diagram.edges;
        expect(sent).toMatchObject({ measured: true });
        expect(sent!.label).toContain('0');
        expect(visited).toMatchObject({ measured: false });
        expect(visited).not.toHaveProperty('count');
        expect(visited!.label).toContain('notMeasured');
    });

    it('enters a part that is another object, or holds parts; not a leaf', () => {
        expect(frameOfPart(level()!, 'page', source)).toEqual({ placeId: 'object:site', path: [] });
        expect(frameOfPart(level()!, 'audience', source)).toEqual({ placeId: 'object:mail', path: ['audience'] });
        expect(frameOfPart(level()!, 'subject', source)).toBeNull();
        expect(pathToPart(CAMPAIGN.parts, 'audience:vip')).toEqual(['audience', 'audience:vip']);
    });

    it('a step is about what it arrives at, and a node stands for the step that reaches it', () => {
        const { diagram } = level()!;
        expect(subjectOfStep(diagram, 0)?.partId).toBe('audience');
        expect(subjectOfStep(diagram, 1)?.partId).toBe('audience');
        expect(subjectOfStep(diagram, 9)).toBeNull();
        expect(stepOfNode(diagram, 'visit')).toBe(1);
        expect(stepOfNode(diagram, 'sender')).toBe(0);
        expect(stepOfNode(diagram, 'nobody')).toBeNull();
    });

    it('regression: an unknown rule outranks advice and a pass, and never reads as either', () => {
        expect(verdictOf(CAMPAIGN.checks, 'subject')).toBe('fail');
        expect(verdictOf(CAMPAIGN.checks, 'audience:vip')).toBe('advice');
        expect(verdictOf(CAMPAIGN.checks, 'audience')).toBeNull();
        const of = (...states: ('pass' | 'unknown')[]) => verdictOf(states.map((state, i) => ({ rule: `${i}`, state, label: { literal: '' }, partId: 'p' })), 'p');
        expect(of('pass', 'unknown')).toBe('unknown');
        expect(of('pass')).toBe('pass');
    });
});

describe('the one breadcrumb', () => {
    it('carries the code\'s crumbs on, and a crumb of either kind climbs to itself', () => {
        const climb = vi.fn(), climbTo = vi.fn();
        const outer = { crumbs: [{ depth: 0, name: 'City' }, { depth: 1, name: 'api' }], climb, diagram: null, showDiagram: () => false, code: true } satisfies SceneChrome;
        const scene = joinScene(outer, 'Home', ['Spring mail', 'Audience'], climbTo);
        expect(scene.crumbs.map(({ name }) => name)).toEqual(['City', 'api', 'Spring mail', 'Audience']);
        scene.climb(2);
        expect(climbTo).toHaveBeenLastCalledWith(1);
        expect(climb).not.toHaveBeenCalled();
        scene.climb(0);
        expect(climbTo).toHaveBeenLastCalledWith(0);
        expect(climb).toHaveBeenCalledWith(0);
    });

    it('starts from home where there is no city', () => {
        expect(joinScene(null, 'Home', ['Spring mail'], vi.fn()).crumbs.map(({ name }) => name)).toEqual(['Home', 'Spring mail']);
    });
});

describe('moving about', () => {
    const mail = { placeId: 'object:mail', path: [] }, site = { placeId: 'object:site', path: [] };
    const inMail = interiorReducer(OUTSIDE, { type: 'enter', from: 0, frame: mail });

    it('regression: two objects that are parts of each other do not make an endless path', () => {
        const there = interiorReducer(inMail, { type: 'enter', from: 1, frame: site });
        expect(there.frames).toEqual([mail, site]);
        expect(interiorReducer(there, { type: 'enter', from: 2, frame: mail }).frames).toEqual([mail]);
    });

    it('climbing out and changing tab let go of what was chosen and stop Play', () => {
        const playing = interiorReducer(interiorReducer(inMail, { type: 'step', step: 1, partId: 'page' }), { type: 'play', on: true });
        expect(playing).toMatchObject({ step: 1, chosen: 'page', playing: true });
        expect(interiorReducer(playing, { type: 'tab', tab: 'checks' })).toMatchObject({ step: null, chosen: null, playing: false });
        expect(interiorReducer(playing, { type: 'climb', frames: 0 })).toEqual(OUTSIDE);
        expect(interiorReducer(playing, { type: 'step', step: null, partId: null }).playing).toBe(false);
    });

    it('a check shows its part in the level that holds it', () => {
        const shown = interiorReducer({ ...inMail, tab: 'checks' }, { type: 'reveal', from: 1, partId: 'audience:vip', holders: ['audience'] });
        expect(shown).toMatchObject({ tab: 'parts', chosen: 'audience:vip', frames: [mail, { placeId: 'object:mail', path: ['audience'] }] });
        expect(interiorReducer(shown, { type: 'reveal', from: 2, partId: 'subject', holders: [] }).frames).toEqual([mail]);
    });
});
