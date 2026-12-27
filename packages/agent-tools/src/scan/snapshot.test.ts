import { expect, it } from 'vitest';
import { scanTexts } from './engine.js';

it('measures a cold runtime cycle and ignores a type-only return edge', async () => {
  const files = new Map([['src/a.ts', "import './b.js'"], ['src/b.ts', "import './a.js'"]]);
  expect(await scanTexts(files, 'repo', ['cycle'])).toMatchObject([{ analyzer: 'knowledge', ruleId: 'cycle' }]);
  files.set('src/b.ts', "import type { A } from './a.js'");
  expect(await scanTexts(files, 'repo', ['cycle'])).toEqual([]);
  files.set('src/b.ts', "import { type A } from './a.js'");
  expect(await scanTexts(files, 'repo', ['cycle'])).toEqual([]);
});

it('shares guard findings with the read-only scan and respects project and rule filters', async () => {
  const files = new Map([
    ['api/src/a.ts', 'try { c.req.json() } catch {}'],
    ['api/src/b.test.ts', 'c.req.json()'],
    ['frontend/src/x.tsx', 'window.alert("Hi")'],
    ['scripts/a.ts', 'fs.readFileSync(path)'],
  ]);
  const rows = await scanTexts(files, 'repo', ['check:unvalidated-bodies', 'empty-catch', 'check:native-dialogs', 'sync-io']);
  expect(rows.map(r => r.ruleId).sort()).toEqual(['check:native-dialogs', 'check:unvalidated-bodies', 'empty-catch']);
  expect(rows.every(r => r.line === 1 && r.analyzer === 'guard')).toBe(true);
});
