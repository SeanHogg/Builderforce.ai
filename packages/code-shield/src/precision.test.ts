import { expect, it } from 'vitest';
import { scanText } from './engine.js';

it('distinguishes evaluation documentation from executable calls', () => {
  const content = ['/** model eval (optional) */', ' * judge eval (score)', '// eval(x)', '/* model */ eval(x)'].join('\n');
  expect(scanText({ path: 'model.ts', content }, 'pr-diff').map(f => f.line)).toEqual([4]);
});

it('keeps command execution distinct from database statements', () => {
  const content = ['this.db.exec(`DROP TABLE ${name}`)', 'pg.exec(`BEGIN; ${query}`)', 'child.exec(`echo ${value}`)'].join('\n');
  expect(scanText({ path: 'db.ts', content }, 'pr-diff').filter(f => f.ruleId === 'sast.shell-injection').map(f => f.line)).toEqual([3]);
});
