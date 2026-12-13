import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import en from '@/i18n/messages/en.json';
import { FileChangeViewer } from './FileChangeViewer';

// The global mock echoes keys; this asserts the REAL English catalog, so a deleted key fails (a mocked t cannot).
vi.unmock('next-intl');

const seen = vi.hoisted(() => ({ props: [] as Array<Record<string, unknown>> }));
vi.mock('@builderforce/code-editor', () => ({
  MonacoDiff: (props: Record<string, unknown>) => { seen.props.push(props); return <div data-testid="code-diff" />; },
}));
vi.mock('@/lib/builderforceApi', () => ({
  runtimeApi: { taskFileContent: () => Promise.resolve({ bound: true, base: 'old', current: 'new' }) },
}));
vi.mock('@/components/ChunkErrorBoundary', () => ({ ChunkErrorBoundary: ({ children }: { children: React.ReactNode }) => <>{children}</> }));

describe('regression: FileChangeViewer strings come from the real catalog', () => {
  it('shows "Loading editor…" from fileChangeViewer.loadingEditor while Monaco loads', async () => {
    render(
      <NextIntlClientProvider locale="en" messages={en}>
        <FileChangeViewer taskId={5} path="src/a.ts" />
      </NextIntlClientProvider>,
    );
    await screen.findByTestId('code-diff');
    const loading = seen.props.at(-1)!.loading as React.ReactElement;
    render(<NextIntlClientProvider locale="en" messages={en}>{loading}</NextIntlClientProvider>);
    expect(screen.getByText('Loading editor…')).toBeTruthy();
    expect(en.fileChangeViewer.loadingEditor).toBe('Loading editor…');
  });
});
