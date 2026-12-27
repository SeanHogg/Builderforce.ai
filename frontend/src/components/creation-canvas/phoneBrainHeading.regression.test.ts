import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, it } from 'vitest';
import { mediaDeclarations } from '../../../../packages/knowledge-graph-view/src/testCss';

it('regression: the floating Brain launcher replaces the duplicate heading at the left of the phone prompt', () => {
  const phone = (file: string, selector: string) => mediaDeclarations(
    readFileSync(resolve(__dirname, 'styles', file), 'utf8'), '@media (max-width:767px)', selector);
  const pill = phone('brain.module.css', ":global([data-canvas-shell]:not([data-host='editor'])) .brainDockLauncher[data-prompt='float']");
  expect(pill).toContain('left:16px');
  expect(pill).toContain('right:auto');
  expect(phone('composer.module.css', ":global([data-canvas-shell]:not([data-host='editor']):has([data-testid='canvas-brain-launcher'][data-prompt='float'])) .promptChromeName")).toContain('visibility:hidden');
});
