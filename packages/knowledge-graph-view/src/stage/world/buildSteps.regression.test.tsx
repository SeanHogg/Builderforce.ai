/** regression: a World was built in one task of several seconds. It is built in steps, goes on being drawn meanwhile, and ends as it was. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { WARMUP_MOST_MS } from '../shaderWarmup';
import { GROUND_STEP, SCENERY_STEP, TOWN_STEP, WHOLE_BUILT, WHOLE_WORLD, stepOf, type Built } from './buildSteps';
import { WORLD_LAYERS } from './worldLayers';

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

/** What a page has shown is kept for the page, so each test has one of its own. */
async function freshPage() {
    vi.resetModules();
    const { StagedBuild } = await import('./stagedBuild'), { NOTHING_BUILT, WHOLE_BUILT } = await import('./buildSteps');
    /** A stage that puts a step's layers into the scene when it is told to, with shaders that are ready when it says so. */
    return (world = true, steps = true) => {
        const at = { built: NOTHING_BUILT, ready: true, whole: false }, compiled: (number | 'scene')[] = [];
        const build = new StagedBuild({
            shaders: (of) => ({ compile: () => { compiled.push(of); return [of]; }, isReady: () => at.ready }),
            invalidate: () => undefined,
            changed: (built) => { at.built = built; },
            whole: (yes) => { at.whole = yes; },
            failed: (error) => { throw error; },
        });
        const commit = (built: Built = steps ? at.built : WHOLE_BUILT) => build.stands(built);
        build.show(world, steps);
        /** One frame; whether it was drawn. */
        const frame = () => { const drawn = build.mayDraw(); if (drawn) build.drawn(); return drawn; };
        return { build, at, compiled, commit, frame, idle: () => vi.advanceTimersByTime(1) };
    };
}

it('regression: the ground and the sessions come first, then the towns, and every layer has a step', () => {
    const standing = (step: number) => WORLD_LAYERS.filter((layer) => stepOf(layer) <= step).map(({ id }) => id);
    expect(standing(GROUND_STEP)).toEqual(expect.arrayContaining(['hq-room', 'terrain', 'session-areas']));
    expect(standing(GROUND_STEP)).not.toContain('towns');
    expect(standing(TOWN_STEP)).toEqual(expect.arrayContaining(['towns', 'landmarks']));
    expect(standing(WHOLE_WORLD)).toEqual(WORLD_LAYERS.map(({ id }) => id));
});

it('regression: only the first frame is held; a later step waits hidden while the stage goes on drawing', async () => {
    const { at, compiled, commit, frame, idle } = (await freshPage())();
    expect(frame()).toBe(false);
    at.ready = false;
    commit();
    expect(frame()).toBe(false);
    at.ready = true;
    vi.advanceTimersByTime(20);
    expect(frame()).toBe(false);
    expect(at.built).toEqual({ mounted: GROUND_STEP, shown: GROUND_STEP });
    commit();
    expect(frame()).toBe(true);
    idle(); commit();
    expect(at.built).toEqual({ mounted: TOWN_STEP, shown: GROUND_STEP });
    at.ready = false;
    expect([frame(), frame()]).toEqual([true, true]);
    expect(at.built.shown).toBe(GROUND_STEP);
    at.ready = true;
    vi.advanceTimersByTime(20);
    frame(); commit();
    expect(at.built).toEqual({ mounted: TOWN_STEP, shown: TOWN_STEP });
    frame(); idle(); commit(); frame(); commit();
    expect(at.built).toEqual({ mounted: SCENERY_STEP, shown: SCENERY_STEP });
    expect(at.whole).toBe(false);
    frame();
    expect(at.whole).toBe(true);
    expect(compiled).toEqual(['scene', TOWN_STEP, SCENERY_STEP]);
});

it('regression: a frame without a step\'s layers in it does not count for that step, so two never come in one task', async () => {
    const { at, commit, frame, idle } = (await freshPage())();
    commit(); frame(); commit(); frame(); idle(); commit(); frame();
    expect(at.built).toEqual({ mounted: TOWN_STEP, shown: TOWN_STEP });
    // The stage draws before the towns' commit has come.
    expect([frame(), frame()]).toEqual([true, true]);
    idle();
    expect(at.built.mounted).toBe(TOWN_STEP);
    commit(); frame();
    expect(at.built.mounted).toBe(TOWN_STEP);
    idle();
    expect(at.built.mounted).toBe(SCENERY_STEP);
});

it('regression: a project\'s city in the place of the empty lot is built in as many tasks, and comes on show as a whole', async () => {
    const page = await freshPage(), lot = page();
    lot.commit(); lot.frame(); lot.commit(); lot.frame();
    lot.build.stands(null);
    lot.build.dispose();
    const city = page(), steps: number[] = [];
    for (let step = GROUND_STEP; step <= WHOLE_WORLD; step++) {
        city.commit();
        steps.push(city.at.built.mounted);
        expect(city.at.built.shown).toBe(-1);
        expect(city.frame()).toBe(false);
        city.idle();
    }
    expect(steps).toEqual([GROUND_STEP, TOWN_STEP, SCENERY_STEP]);
    expect(city.at.built).toEqual(WHOLE_BUILT);
    city.commit();
    expect(city.frame()).toBe(true);
    expect(city.at.whole).toBe(true);
});

it('regression: a view that is no World, and a World in one step, are whole with their first frame', async () => {
    const page = await freshPage(), map = page(false), plain = page(true, false);
    expect([map.frame(), map.at.whole]).toEqual([true, true]);
    expect(plain.frame()).toBe(false);
    plain.commit();
    expect([plain.frame(), plain.at.whole]).toEqual([true, true]);
});

it('regression: a view that turns into the World while nothing is built goes on being drawn, and is whole only after its steps', async () => {
    const { build, at, commit, frame, idle } = (await freshPage())(false);
    frame();
    build.show(true, true);
    expect([frame(), at.whole]).toEqual([true, false]);
    at.ready = false;
    commit();
    expect([frame(), at.built.shown]).toEqual([true, -1]);
    at.ready = true;
    vi.advanceTimersByTime(20);
    for (let step = GROUND_STEP; step <= WHOLE_WORLD; step++) { expect(frame()).toBe(true); commit(); frame(); idle(); commit(); }
    expect([at.built, at.whole]).toEqual([WHOLE_BUILT, true]);
});

it('a World whose layers never come holds its first frame no longer than the limit', async () => {
    const { frame } = (await freshPage())();
    expect(frame()).toBe(false);
    vi.advanceTimersByTime(WARMUP_MOST_MS);
    expect(frame()).toBe(true);
});

it('regression: a stage that goes away while its shaders compile, or before its next step, leaves nothing running', async () => {
    const page = await freshPage(), compiling = page();
    compiling.at.ready = false;
    compiling.commit(); compiling.frame();
    expect(vi.getTimerCount()).toBeGreaterThan(0);
    compiling.build.dispose();
    expect(vi.getTimerCount()).toBe(0);
    const waiting = page();
    waiting.commit(); waiting.frame(); waiting.commit(); waiting.frame();
    waiting.build.dispose();
    expect(vi.getTimerCount()).toBe(0);
    expect(waiting.at.built.mounted).toBe(GROUND_STEP);
});
