// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ChromeRectCache, measureChrome, type SizeWatch } from './chromeRects';

const box = { x0: 0, x1: 10, y0: 0, y1: 10 };

function cacheWith(measure = vi.fn(() => ({ boxes: [box], elements: [] as HTMLElement[] }))) {
    let resized = () => {};
    const watch = vi.fn((changed: () => void): SizeWatch => { resized = changed; return { watch: vi.fn(), stop: vi.fn() }; });
    return { cache: new ChromeRectCache(measure, watch), measure, resize: () => resized() };
}

afterEach(() => { document.body.innerHTML = ''; });

describe('the chrome rect cache', () => {
    it('regression: frames with the same projection reuse the chrome boxes after its second frame (the signs placed for it), not every frame', () => {
        const { cache, measure } = cacheWith();
        const container = document.createElement('div');
        expect(cache.get(container, 'c1')).toEqual([box]);
        cache.get(container, 'c1');
        cache.get(container, 'c1');
        cache.get(container, 'c1');
        expect(measure).toHaveBeenCalledTimes(2);
    });

    it('regression: a moved camera, a resized chrome element or an invalidation re-measures once', () => {
        const { cache, measure, resize } = cacheWith();
        const container = document.createElement('div');
        cache.get(container, 'c1');
        cache.get(container, 'c2');
        cache.get(container, 'c2');
        expect(measure).toHaveBeenCalledTimes(3);
        cache.get(container, 'c2');
        expect(measure).toHaveBeenCalledTimes(3);
        resize();
        cache.get(container, 'c2');
        cache.get(container, 'c2');
        cache.get(container, 'c2');
        expect(measure).toHaveBeenCalledTimes(5);
        cache.invalidate();
        cache.get(container, 'c2');
        expect(measure).toHaveBeenCalledTimes(6);
    });

    it('regression: the chrome is re-watched only when the measured elements change', () => {
        const hud = document.createElement('div');
        const watchSet = vi.fn();
        const measure = vi.fn(() => ({ boxes: [], elements: [hud] }));
        const cache = new ChromeRectCache(measure, () => ({ watch: watchSet, stop: vi.fn() }));
        const container = document.createElement('div');
        cache.get(container, 'c1');
        cache.get(container, 'c2');
        cache.get(container, 'c3');
        expect(measure).toHaveBeenCalledTimes(3);
        expect(watchSet).toHaveBeenCalledTimes(1);
    });

    it('measures the stage chrome outside the plates and skips hidden chrome', () => {
        document.body.innerHTML = '<div class="aw-stage"><div class="hud"></div><div hidden><div class="aw-sign"></div></div><div id="plates"><div class="hud"></div></div></div>';
        const container = document.getElementById('plates')!;
        const { elements } = measureChrome(container);
        expect(elements).toEqual([document.querySelector('.aw-stage > .hud')]);
    });

    it('regression: the top bar is watched too: a panel beside it moves what it holds without resizing any of it', () => {
        document.body.innerHTML = '<div class="aw-stage"><div class="aw-topbar"><div class="aw-modes"></div></div><div id="plates"></div></div>';
        const { elements } = measureChrome(document.getElementById('plates')!, '.aw-modes');
        expect(elements).toEqual([document.querySelector('.aw-modes'), document.querySelector('.aw-topbar')]);
    });
});
