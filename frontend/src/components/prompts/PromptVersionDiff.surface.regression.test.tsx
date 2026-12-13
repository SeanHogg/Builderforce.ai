import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { PromptVersionDiff } from './PromptVersionDiff';

const seen = vi.hoisted(() => ({ props: [] as Array<Record<string, unknown>> }));
vi.mock('@builderforce/code-editor', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@builderforce/code-editor')>();
  return { ...actual, CodeSurface: (props: Record<string, unknown>) => { seen.props.push(props); return <div data-testid="code-surface" data-view={String(props.view)} />; } };
});
vi.mock('@/components/SlideOutPanel', () => ({ SlideOutPanel: ({ open, children }: { open: boolean; children: React.ReactNode }) => (open ? <div>{children}</div> : null) }));
vi.mock('@/components/Select', () => ({ Select: (props: React.SelectHTMLAttributes<HTMLSelectElement>) => <select {...props} /> }));
vi.mock('@/i18n/useFormat', () => ({ useFormat: () => ({ date: (d: string) => d }) }));
vi.mock('@/i18n/useErrorMessage', () => ({ useErrorMessage: () => (e: Error) => e.message }));
vi.mock('@/lib/builderforceApi', () => ({
  promptLibraryApi: {
    get: () => Promise.resolve({ versions: [
      { version: 1, body: 'a\nb', createdAt: '2026-01-01', notes: null },
      { version: 2, body: 'a\nB\nc', createdAt: '2026-01-02', notes: 'edit' },
    ] }),
  },
}));

describe('regression: prompt history\'s diff is the ONE code surface in diff mode', () => {
  it('hands the previous and current body to CodeSurface mode "diff" (no Monaco loader), and switches to the split view', async () => {
    render(<PromptVersionDiff promptId="p1" open onClose={vi.fn()} />);
    await waitFor(() => expect(screen.getByTestId('code-surface')).toBeTruthy());
    expect(seen.props.at(-1)).toMatchObject({ mode: 'diff', before: 'a\nb', after: 'a\nB\nc', view: 'unified' });
    expect(seen.props.at(-1)).not.toHaveProperty('loadMonaco');
    fireEvent.click(screen.getByText('promptHistory.split'));
    expect(seen.props.at(-1)).toMatchObject({ view: 'split' });
  });

  it('counts the summary chips from the one line diff (two lines added, one removed)', async () => {
    render(<PromptVersionDiff promptId="p1" open onClose={vi.fn()} />);
    expect(await screen.findByText(/\+2 promptHistory.added/)).toBeTruthy();
    expect(screen.getByText(/−1 promptHistory.removed/)).toBeTruthy();
  });
});
