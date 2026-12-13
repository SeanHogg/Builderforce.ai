import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { FileChangeViewer } from './FileChangeViewer';

const seen = vi.hoisted(() => ({ props: [] as Array<Record<string, unknown>>, content: { current: null as unknown } }));
vi.mock('@builderforce/code-editor', () => ({
  MonacoDiff: (props: Record<string, unknown>) => { seen.props.push(props); return <div data-testid="code-diff" />; },
}));
vi.mock('@/lib/builderforceApi', () => ({ runtimeApi: { taskFileContent: () => Promise.resolve(seen.content.current) } }));
vi.mock('@/components/ChunkErrorBoundary', () => ({ ChunkErrorBoundary: ({ children }: { children: React.ReactNode }) => <>{children}</> }));
vi.mock('@/lib/apiClient', () => ({ faultMessage: (_e: unknown, fallback: string) => fallback }));

describe('regression: FileChangeViewer is the ONE code editor\'s Monaco diff', () => {
  beforeEach(() => { seen.props.length = 0; });

  it('shows a modified file as base vs current through MonacoDiff with the app\'s Monaco loader', async () => {
    seen.content.current = { bound: true, base: 'old', current: 'new', baseTruncated: false, currentTruncated: true };
    render(<FileChangeViewer taskId={5} path="src/a.ts" />);
    expect(await screen.findByTestId('code-diff')).toBeTruthy();
    const props = seen.props.at(-1)!;
    expect(props).toMatchObject({ before: 'old', after: 'new', language: 'typescript' });
    expect(typeof props.load).toBe('function');
    render(props.loading as React.ReactElement);
    expect(screen.getByText('fileChangeViewer.loadingEditor')).toBeTruthy();
    expect(screen.getByText('fileChangeViewer.truncated')).toBeTruthy();
  });

  it('passes a created file as an absent base, and draws no diff when the task has no repo bound', async () => {
    seen.content.current = { bound: true, base: null, current: 'fresh' };
    const created = render(<FileChangeViewer taskId={5} path="src/new.ts" />);
    await screen.findByTestId('code-diff');
    expect(seen.props.at(-1)).toMatchObject({ before: null, after: 'fresh' });
    created.unmount();
    seen.props.length = 0;
    seen.content.current = { bound: false, reason: 'no repo' };
    render(<FileChangeViewer taskId={5} path="src/a.ts" />);
    expect(await screen.findByText(/fileChangeViewer.cannotShow/)).toBeTruthy();
    expect(seen.props).toHaveLength(0);
  });
});
