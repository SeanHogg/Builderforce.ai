// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { followElements } from './followElements';

/** The size observers that are on, and what each watches. */
let sizes: { watched: Element[]; resized: () => void }[] = [];
let root: HTMLElement;
const changed = vi.fn();
let stop = (): void => undefined;

beforeEach(() => {
  vi.useFakeTimers();
  sizes = [];
  vi.stubGlobal('ResizeObserver', class {
    private readonly entry: (typeof sizes)[number];
    constructor(callback: (entries: unknown[]) => void) { this.entry = { watched: [], resized: () => callback([]) }; sizes.push(this.entry); }
    observe(element: Element) { this.entry.watched.push(element); }
    disconnect() { sizes = sizes.filter((entry) => entry !== this.entry); }
  });
  changed.mockReset();
  root = document.body.appendChild(document.createElement('div'));
  stop = followElements(root, '.prompt', changed);
});
afterEach(() => { stop(); root.remove(); vi.unstubAllGlobals(); vi.useRealTimers(); });

/** Lets the observers speak, and a frame pass. */
const settle = async () => { await Promise.resolve(); await vi.advanceTimersByTimeAsync(50); };
const add = (className: string) => {
  const element = document.createElement('div');
  element.className = className;
  return root.appendChild(element);
};

it('tells of one that appears late, and of one that goes', async () => {
  const prompt = add('prompt');
  await settle();
  expect(changed).toHaveBeenCalledTimes(1);
  expect(sizes.map(({ watched }) => watched)).toEqual([[root, prompt]]);
  prompt.remove();
  await settle();
  expect(changed).toHaveBeenCalledTimes(2);
  expect(sizes.map(({ watched }) => watched)).toEqual([[root]]);
});

it('tells of one that is dragged, once a frame, and of one that grows', async () => {
  const prompt = add('prompt');
  await settle();
  changed.mockClear();
  prompt.style.top = '10px';
  await Promise.resolve();
  prompt.style.top = '20px';
  await settle();
  expect(changed).toHaveBeenCalledTimes(1);
  sizes[0]!.resized();
  await settle();
  expect(changed).toHaveBeenCalledTimes(2);
});

it('says nothing of anything else inside, and nothing once it is stopped', async () => {
  add('other').style.top = '10px';
  await settle();
  expect(changed).not.toHaveBeenCalled();
  stop();
  add('prompt');
  await settle();
  expect(changed).not.toHaveBeenCalled();
  expect(sizes).toEqual([]);
});
