import { describe, expect, it } from 'vitest';
import { renderStandardsSection, STANDARDS_SECTION_HEADING, standardsSection } from '@builderforce/agent-tools';
import { assembleOpening } from './openingSections';

/** The editor/browser opening carries the engineering standards when the owner run can change code (D8 §2.2). */
describe('assembleOpening standards', () => {
  const standards = renderStandardsSection();

  it('regression: with changesCode the block sits right after the workspace rules and before the host prompt', () => {
    const out = assembleOpening('HOST', { rules: 'Always write tests.' }, true);
    const rules = out.indexOf('Always write tests.');
    const block = out.indexOf(standards);
    expect(rules).toBeGreaterThanOrEqual(0);
    expect(block).toBeGreaterThan(rules);
    expect(out.indexOf('\n\nHOST')).toBe(block + standards.length);
  });

  it('regression: without changesCode the opening is unchanged', () => {
    const opening = { rules: 'Always write tests.' };
    expect(assembleOpening('HOST', opening, false)).toBe(assembleOpening('HOST', opening));
    expect(assembleOpening('HOST', opening)).not.toContain(standards);
    expect(assembleOpening('BASE', undefined)).toBe('BASE');
  });

  it('regression: with no opening the host prompt is the whole opening, byte for byte, even when changesCode (legacy contract)', () => {
    expect(assembleOpening('BASE', undefined, true)).toBe('BASE');
    expect(assembleOpening('', undefined, true)).toBe('');
  });

  it('regression: an empty opening ({}) opts a code-capable host into the block, ahead of the host prompt', () => {
    expect(assembleOpening('BASE', {}, true)).toBe(`${standards}\n\nBASE`);
    expect(assembleOpening('BASE', {}, false)).toBe('BASE');
  });

  it("regression: the workspace's .builderforce/standards.md replaces the registry's text, once, and never in the rules", () => {
    const out = assembleOpening('HOST', { rules: 'Always write tests.', standardsOverride: 'Use the house style.' }, true);
    expect(out).toContain(standardsSection('Use the house style.'));
    expect(out.split('Use the house style.').length - 1).toBe(1);
    expect(out).not.toContain(STANDARDS_SECTION_HEADING);
    expect(assembleOpening('HOST', { standardsOverride: 'Use the house style.' }, false)).not.toContain('Use the house style.');
  });
});
