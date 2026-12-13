import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { FileChangeViewer } from './FileChangeViewer';

const seen = vi.hoisted(() => ({ props: [] as Array<Record<string, unknown>>, content: { current: null as unknown } }));
vi.mock('@builderforce/code-editor', () => ({
  CodeSurface: (props: Record<string, unknown>) => { seen.props.push(props); return <div data-testid="code-surface" data-mode={String(props.mode)} />; },
}));
vi.mock('@/lib/builderforceApi', () => ({ runtimeApi: { taskFileContent: () => Promise.resolve(seen.content.current) } }));
vi.mock('@/lib/apiClient', () => ({ faultMessage: (_e: unknown, fallback: string) => fallback }));

describe('regression: FileChangeViewer is the ONE code surface in diff mode', () => {
  beforeEach(() => { seen.props.length = 0; });

  it('shows a modified file as base vs current through CodeSurface mode "diff" with the Monaco loader', async () => {
    seen.content.current = { bound: true, base: 'old', current: 'new', baseTruncated: false, currentTruncated: true };
    render(<FileChangeViewer taskId={5} path="src/a.ts" />);
    expect(await screen.findByTestId('code-surface')).toBeTruthy();
    const props = seen.props.at(-1)!;
    expect(props).toMatchObject({ mode: 'diff', before: 'old', after: 'new', language: 'typescript' });
    expect(typeof props.loadMonaco).toBe('function');
    expect(screen.getByText('fileChangeViewer.truncated')).toBeTruthy();
  });

  it('passes a created file as an absent base, and draws no surface when the task has no repo bound', async () => {
    seen.content.current = { bound: true, base: null, current: 'fresh' };
    const created = render(<FileChangeViewer taskId={5} path="src/new.ts" />);
    await screen.findByTestId('code-surface');
    expect(seen.props.at(-1)).toMatchObject({ before: null, after: 'fresh' });
    created.unmount();
    seen.props.length = 0;
    seen.content.current = { bound: false, reason: 'no repo' };
    render(<FileChangeViewer taskId={5} path="src/a.ts" />);
    expect(await screen.findByText(/fileChangeViewer.cannotShow/)).toBeTruthy();
    expect(seen.props).toHaveLength(0);
  });
});
