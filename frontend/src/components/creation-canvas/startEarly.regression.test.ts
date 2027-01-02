// @vitest-environment jsdom
/** A World's files are asked for as soon as its route's module runs, and by no other route. */
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const failed = vi.hoisted(() => vi.fn());
vi.mock('@/lib/reportError', () => ({ recordedFailure: (what: string) => (error: unknown) => { failed(what, error); } }));

const { startEarly } = await import('./startEarly');

beforeEach(() => { failed.mockReset(); });
afterEach(() => { vi.unstubAllGlobals(); });

it('regression: the load starts in the call itself, and the answer comes when it is done', async () => {
  let arrive: () => void = () => {};
  const load = vi.fn(() => new Promise<void>((done) => { arrive = done; }));
  const here = vi.fn();
  const answer = startEarly('a World', load).then(here);
  expect(load).toHaveBeenCalledTimes(1);
  await Promise.resolve();
  expect(here).not.toHaveBeenCalled();
  arrive();
  await answer;
  expect(here).toHaveBeenCalledTimes(1);
});

it('records a load that failed, and still answers', async () => {
  const lost = new Error('no connection');
  await expect(startEarly('a World', () => Promise.reject(lost))).resolves.toBeUndefined();
  expect(failed).toHaveBeenCalledWith('a World', lost);
});

it('asks for nothing on the server, where there is no loader either', async () => {
  await startEarly('a World', undefined);
  vi.stubGlobal('window', undefined);
  const load = vi.fn(async () => undefined);
  await startEarly('a World', load);
  expect(load).not.toHaveBeenCalled();
});

/** The modules of the app that say `word`, tests aside. */
function modulesWith(word: string): string[] {
  const src = resolve(__dirname, '../..');
  const found = execFileSync('git', ['grep', '-l', '--untracked', '--fixed-strings', word, '--', '.'], { cwd: src, encoding: 'utf8' });
  return found.split('\n').filter((file) => file && !/\.test\.tsx?$/.test(file)).sort();
}

it('regression: only the routes of a World start one early', () => {
  expect(modulesWith('startEarly(')).toEqual([
    'app/create/CanvasWorldClient.tsx',
    'components/creation-canvas/SessionWorldAhead.tsx',
    'components/creation-canvas/startEarly.ts',
  ]);
  expect(modulesWith('/SessionWorldAhead\'')).toEqual(['app/create/[sessionId]/page.tsx']);
});
