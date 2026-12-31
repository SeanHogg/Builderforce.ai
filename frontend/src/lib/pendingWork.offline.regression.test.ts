import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/**
 * A board opens offline from the files an online visit to the canvas library left on the device. Each
 * `import()` of a module nothing else on that page loads is a file that is missing offline, and one
 * missing file fails every board verb.
 */
const source = readFileSync(new URL('./pendingWork.ts', import.meta.url), 'utf8').replace(/\r\n/g, '\n');

function bodyOf(start: string): string {
  const from = source.indexOf(start);
  expect(from, `${start} is in pendingWork.ts`).toBeGreaterThan(-1);
  return source.slice(from, source.indexOf('\n}\n', from));
}
const loadedOnUse = (body: string): string[] => [...body.matchAll(/import\('([^']+)'\)/g)].map((match) => match[1]!);

const LIBRARY = [
  '@/domains/canvas/infrastructure/localFirst/studioBoards',
  '@/lib/localFirst/studioRuntime',
  '@/lib/creationCheckpoints',
];

describe('boards on a device that is offline', () => {
  it('regression: the board verbs load only what the canvas library has already downloaded', () => {
    expect(loadedOnUse(bodyOf('async function bindBoards()'))).toEqual(LIBRARY);
  });

  it('regression: opening a held board while signed in needs no further download to bind it', () => {
    const needed = loadedOnUse(bodyOf('export function bindLocalBoard('));
    expect(needed.filter((file) => !LIBRARY.includes(file))).toEqual([]);
  });
});
