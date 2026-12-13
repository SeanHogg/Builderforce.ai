// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ChangeTree } from './ChangeTree';
import { buildChangeGraph } from './changeGraph';
import { parseUnifiedDiff } from './diffModel';
import { MODIFIED, changeSet } from './diffFixtures.test-util';

// A spy around the real surface: the Changes view's rows must come from the ONE code surface in diff mode (AE-G060).
const seen = vi.hoisted(() => ({ props: [] as Array<{ mode: string; hunks?: unknown[] }> }));
vi.mock('@builderforce/code-editor', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@builderforce/code-editor')>();
  return { ...actual, CodeSurface: (props: Parameters<typeof actual.CodeSurface>[0]) => { seen.props.push(props as { mode: string; hunks?: unknown[] }); return actual.CodeSurface(props); } };
});

describe('regression: the Changes view draws its hunks through the ONE code surface in diff mode', () => {
  it('hands the parsed hunks to CodeSurface and renders each row\'s sign, text and both line numbers', () => {
    const graph = buildChangeGraph(changeSet(['src/app/run.ts', 'modified', false]), parseUnifiedDiff(MODIFIED), []);
    const { container } = render(<ChangeTree graph={graph} labels={{}} hasEverWritten />);
    const call = seen.props.at(-1)!;
    expect(call.mode).toBe('diff');
    expect(call.hunks?.length).toBeGreaterThan(0);
    const kinds = [...container.querySelectorAll('[data-row]')].map((row) => row.getAttribute('data-row'));
    expect(kinds).toContain('add');
    expect(kinds).toContain('context');
    // The line numbers are columns of the row, as the Source Control view numbers them.
    const numbered = container.querySelector('[data-row="context"] td');
    expect(numbered?.textContent).toMatch(/^\d+$/);
  });

  it('says there is nothing to show, and draws no surface, for a file with no diff', () => {
    seen.props.length = 0;
    const graph = buildChangeGraph(changeSet(['notes.txt', 'untracked', false]), parseUnifiedDiff(''), []);
    render(<ChangeTree graph={graph} labels={{}} hasEverWritten />);
    expect(screen.getByText('No diff to show (untracked file).')).toBeTruthy();
    expect(seen.props).toHaveLength(0);
  });
});
