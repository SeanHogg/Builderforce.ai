import { expect, test, type Page } from '@playwright/test';

const harness = new URL('../../../.universalcode/designs/visualizer/index.html', import.meta.url);
const canvas = '[data-stage="webgl"][data-stage-ready="true"] canvas[data-stage-painted-at]';

interface Measurements {
  longTasks: { start: number; end: number; duration: number }[];
  cloneSlices: number[];
  completedLoads: number;
  firstPaint?: number;
  frames: number[];
  trackFrames: boolean;
}

declare global {
  interface Window { knowledgeHarness: Measurements }
}

async function instrument(page: Page): Promise<void> {
  await page.addInitScript((selector) => {
    const state: Measurements = window.knowledgeHarness = { longTasks: [], cloneSlices: [], completedLoads: 0, frames: [], trackFrames: false };
    const post = Worker.prototype.postMessage;
    Worker.prototype.postMessage = function (this: Worker, message: { type?: string }, options?: Transferable[] | StructuredSerializeOptions) {
      const started = performance.now();
      if (Array.isArray(options)) post.call(this, message, { transfer: options });
      else post.call(this, message, options);
      if (message?.type?.startsWith('load-')) state.cloneSlices.push(performance.now() - started);
      if (message?.type === 'load-end') state.completedLoads++;
    };
    new PerformanceObserver((entries) => {
      for (const { startTime, duration } of entries.getEntries()) {
        state.longTasks.push({ start: startTime, end: startTime + duration, duration });
      }
    }).observe({ type: 'longtask', buffered: true });
    new MutationObserver(() => {
      const paintedAt = document.querySelector<HTMLElement>(selector)?.dataset.stagePaintedAt;
      if (paintedAt) state.firstPaint ??= Number(paintedAt);
    }).observe(document, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-stage-painted-at'] });
    const frame = (at: number) => {
      if (state.trackFrames) state.frames.push(at);
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  }, canvas);
}

async function paintedAfter(page: Page, time: number): Promise<number> {
  const handle = await page.waitForFunction(({ selector, start }) => {
    const paintedAt = Number(document.querySelector<HTMLElement>(selector)?.dataset.stagePaintedAt);
    return paintedAt > start ? paintedAt : false;
  }, { selector: canvas, start: time }, { timeout: 30_000 });
  return await handle.jsonValue() as number;
}

/** Since when everything is drawn: a World is painted first, and then built in steps. */
async function whole(page: Page): Promise<number> {
  const handle = await page.waitForFunction((selector) => Number(document.querySelector<HTMLElement>(selector)?.dataset.stageBuiltAt) || false, canvas, { timeout: 30_000 });
  return await handle.jsonValue() as number;
}

test('synthetic workspace startup, camera switches and gestures', async ({ page }, info) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await instrument(page);
  await page.goto(`${harness.href}?fixture=performance`);
  await paintedAfter(page, 0);
  const builtAt = await whole(page);
  const load = await page.evaluate((built) => {
    const firstPaint = window.knowledgeHarness.firstPaint!;
    const arrival = performance.getEntriesByName('knowledge-graph:arrived')[0]!.startTime;
    const parseMs = performance.getEntriesByName('knowledge-graph:parse')[0]!.duration;
    const { longTasks, cloneSlices, completedLoads } = window.knowledgeHarness;
    return {
      firstFrameMs: firstPaint - arrival,
      parseMs,
      cloneMaxMs: Math.max(0, ...cloneSlices),
      cloneSlices: cloneSlices.length,
      completedLoads,
      builtMs: built - arrival,
      longTasks: longTasks.filter(({ start, end, duration }) => duration > 50 && end >= arrival && start <= built),
    };
  }, builtAt);
  await info.attach('graph load', { body: JSON.stringify(load), contentType: 'application/json' });
  console.info('Knowledge graph load', load);
  expect.soft(load.firstFrameMs).toBeLessThanOrEqual(1_000);
  expect.soft(load.parseMs).toBeLessThanOrEqual(50);
  expect.soft(load.cloneSlices).toBeGreaterThan(0);
  expect.soft(load.completedLoads).toBeGreaterThan(0);
  expect.soft(load.cloneMaxMs).toBeLessThanOrEqual(50);
  expect.soft(load.longTasks).toEqual([]);

  const cameras = page.getByRole('group', { name: 'View', exact: true }).getByRole('button');
  await expect(cameras).toHaveCount(11);
  const timings: Record<string, number> = {};
  for (const button of await cameras.all()) {
    const name = (await button.getAttribute('aria-label')) ?? (await button.innerText());
    if (name === 'List' || await button.getAttribute('aria-pressed') === 'true') continue;
    // Read the time in the click handler so Playwright input latency stays out of the measurement.
    await button.evaluate((element) => element.addEventListener('click', () => performance.mark('camera-request'), { once: true }));
    await button.click();
    const requested = await page.evaluate(() => performance.getEntriesByName('camera-request').at(-1)!.startTime);
    timings[name] = await paintedAfter(page, requested) - requested;
    expect.soft(timings[name], name).toBeLessThanOrEqual(300);
  }
  await info.attach('camera switch milliseconds', { body: JSON.stringify(timings), contentType: 'application/json' });
  console.info('Knowledge graph camera switches', timings);
  expect(Object.keys(timings)).toHaveLength(9);

  const orbit = page.getByRole('group', { name: 'View', exact: true }).getByRole('button', { name: '3D', exact: true });
  const beforeOrbit = await page.evaluate(() => performance.now());
  await orbit.click();
  await paintedAfter(page, beforeOrbit);
  const stage = page.locator('[data-stage="webgl"][data-stage-ready="true"]');
  const rect = await stage.boundingBox();
  expect(rect).toBeTruthy();
  const x = rect!.x + rect!.width / 2, y = rect!.y + Math.min(rect!.height / 3, 240);
  await page.evaluate(() => { window.knowledgeHarness.trackFrames = true; });
  await page.mouse.move(x, y);
  await page.mouse.down({ button: 'right' });
  await page.mouse.move(x + 80, y + 35, { steps: 16 });
  await page.mouse.up({ button: 'right' });
  await page.mouse.wheel(0, -280);
  await page.mouse.down();
  await page.mouse.move(x - 65, y + 110, { steps: 24 });
  await page.mouse.up();
  const intervals = await page.evaluate(() => {
    window.knowledgeHarness.trackFrames = false;
    const frames = window.knowledgeHarness.frames;
    return frames.slice(1).map((at, index) => at - frames[index]!).sort((a, b) => a - b);
  });
  const p95Ms = intervals[Math.ceil(intervals.length * 0.95) - 1];
  await info.attach('gesture frames', { body: JSON.stringify({ intervals, p95Ms }), contentType: 'application/json' });
  console.info('Knowledge graph gestures', { frames: intervals.length, p95Ms });
  expect(intervals.length).toBeGreaterThan(20);
  expect(p95Ms).toBeLessThanOrEqual(1000 / 60 + 1);
  await page.getByRole('group', { name: 'View', exact: true }).getByRole('button', { name: 'List', exact: true }).click();
  await expect(page.locator(canvas)).toHaveCount(0);
});

for (const colorScheme of ['light', 'dark'] as const) {
  for (const deviceScaleFactor of [1, 2]) {
    test(`360 px preview, ${colorScheme}, DPR ${deviceScaleFactor}`, async ({ browser }, info) => {
      const page = await browser.newPage({ viewport: { width: 360, height: 820 }, colorScheme, deviceScaleFactor, reducedMotion: 'reduce' });
      try {
        await page.goto(harness.href);
        await paintedAfter(page, 0);
        await whole(page);
        await page.evaluate(() => document.fonts.ready.then(() => undefined));
        await page.screenshot({ path: info.outputPath('visualizer.png'), fullPage: true });
      } finally {
        await page.close();
      }
    });
  }
}
