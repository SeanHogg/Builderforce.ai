import { expect, it } from 'vitest';
import { scanTexts } from './engine.js';
import { supportingFile } from './projectRules.mjs';
import { generatedCopyStatus } from '../run-delta/analysis/generatedCopies.mjs';
import { isDuplicateCandidatePath } from '../run-delta/analysis/duplicateScope.js';

it('reports a closed cycle in import order', async () => {
  const rows = await scanTexts(new Map([
    ['a.ts', "import './c';"],
    ['b.ts', "import './a';"],
    ['c.ts', "import './b';"],
  ]), 'repo', ['cycle']);
  expect(rows).toHaveLength(1);
  expect(rows[0]?.message).toContain('chain=a.ts -> c.ts -> b.ts -> a.ts');
});

it('retains the canvas prompt even with long lines', () => {
  expect(supportingFile('frontend/src/lib/canvasAiSystemPrompt.ts')).toBe(true);
});

it('checks drift separately while measuring the original implementation', () => {
  const source = 'packages/bfi-web/threads/bfi_web.js';
  const path = 'frontend/public/bfi-threads/bfi_web.js';
  expect(isDuplicateCandidatePath(source)).toBe(true);
  expect(isDuplicateCandidatePath(path)).toBe(false);
  const texts = new Map([[source, 'a\n'], [path, 'a\r\n']]);
  expect(generatedCopyStatus(texts)[0]?.status).toBe('matches');
  texts.set(path, 'b');
  expect(generatedCopyStatus(texts)[0]?.status).toBe('differs');
});

it('uses the entire component even when the identity only lists a sample', async () => {
  const files = Array.from({ length: 175 }, (_, i) => 'm' + i + '.ts');
  const texts = new Map(files.map((file, i) => [file, "import './" + files[(i + 1) % files.length] + "';"]));
  const rows = await scanTexts(texts, 'repo', ['cycle']);
  expect(rows[0]?.message).toContain([...files, files[0]].join(' -> '));
});
