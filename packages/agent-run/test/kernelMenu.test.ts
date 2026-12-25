/** The step menu's dispatch index (`kernelMenu.ts`): the same answers the per-call `includes` / `some` scans gave, built once per menu. */
import { describe, expect, it } from 'vitest';
import type { ToolSchema } from '@builderforce/agent-tools';
import { menuIndex } from '../src/kernelMenu.js';
import { REPORT_BLOCKER_TOOL } from '../src/policy/guards/forced/blocker.js';

const schema = (name: string): ToolSchema => ({ type: 'function', function: { name, description: name, parameters: { type: 'object', properties: {} } } }) as ToolSchema;

describe('menuIndex', () => {
  it('regression: answers what includes(REPORT_BLOCKER_TOOL) and some(name) answered', () => {
    const forced = [schema('edit_file'), schema('write_file'), REPORT_BLOCKER_TOOL];
    const plain = [schema('read_file'), schema('edit_file')];
    // A schema that only shares the blocker's NAME is not the blocker (the check compared by identity).
    const lookalike = [schema(REPORT_BLOCKER_TOOL.function.name)];
    for (const menu of [forced, plain, lookalike]) {
      const index = menuIndex(menu);
      expect(index.blocker).toBe(menu.includes(REPORT_BLOCKER_TOOL));
      for (const name of ['edit_file', 'write_file', 'read_file', 'run_command', REPORT_BLOCKER_TOOL.function.name]) {
        expect(index.names.has(name)).toBe(menu.some((tool) => tool.function.name === name));
      }
    }
  });

  it('indexes a menu once for every call of its step, and again only when it changed', () => {
    const menu = [schema('edit_file'), REPORT_BLOCKER_TOOL];
    const first = menuIndex(menu);
    for (let call = 0; call < 10; call += 1) expect(menuIndex(menu)).toBe(first);
    menu.push(schema('run_checks'));
    const grown = menuIndex(menu);
    expect(grown).not.toBe(first);
    expect(grown.names.has('run_checks')).toBe(true);
  });
});

describe('menuIndex staleness', () => {
  it('regression: a schema swapped for another at the same length is indexed again, never answered stale', () => {
    const menu = [schema('edit_file'), REPORT_BLOCKER_TOOL];
    const first = menuIndex(menu);
    expect(first.names.has('edit_file')).toBe(true);
    menu[0] = schema('run_command');
    const swapped = menuIndex(menu);
    expect(swapped.names.has('run_command')).toBe(true);
    expect(swapped.names.has('edit_file')).toBe(false);
    expect(swapped.blocker).toBe(true);
    menu[1] = schema('read_file');
    const unblocked = menuIndex(menu);
    expect(unblocked.blocker).toBe(false);
    expect(unblocked.names.has(REPORT_BLOCKER_TOOL.function.name)).toBe(false);
    // A fresh menu of other schemas at the same length answers its own names.
    const fresh = [schema('write_file'), REPORT_BLOCKER_TOOL];
    expect([...menuIndex(fresh).names]).toEqual(['write_file', REPORT_BLOCKER_TOOL.function.name]);
  });
});
