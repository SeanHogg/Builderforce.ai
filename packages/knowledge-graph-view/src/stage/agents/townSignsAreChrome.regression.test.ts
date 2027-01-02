// @vitest-environment jsdom
/** regression: an agent's plate keeps off the towns' signs ("Reach Town"), and is still drawn. */
import { afterEach, expect, it, vi } from 'vitest';
import { packPlates } from '@builderforce/agent-world/stage';
import { measureChrome } from './chromeRects';

afterEach(() => { document.body.innerHTML = ''; vi.restoreAllMocks(); });

it('regression: a town\'s sign is occupied space while it shows, and the plate over it moves clear of it', () => {
    document.body.innerHTML = '<div class="aw-stage"><div class="aw-place-plate" id="town"></div><div class="aw-place-plate" hidden></div><div id="plates"></div></div>';
    const town = document.getElementById('town')!;
    vi.spyOn(town, 'getBoundingClientRect').mockReturnValue({ left: 340, right: 460, top: 280, bottom: 310, width: 120, height: 30 } as DOMRect);
    const { boxes, elements } = measureChrome(document.getElementById('plates')!);
    expect(elements).toEqual([town]);
    expect(boxes).toEqual([{ x0: 340, x1: 460, y0: 280, y1: 310 }]);

    const lead = { id: 'cto', ax: 400, ay: 300, fy: 330, pw: 80, ph: 24, ew: 0, eh: 0, rank: 1, depth: 0 };
    const [plate] = packPlates([lead], { width: 800, height: 600 }, boxes, new Map(), { now: 0, ease: 1 });
    expect(plate!.top).toBeLessThanOrEqual(280);
});
