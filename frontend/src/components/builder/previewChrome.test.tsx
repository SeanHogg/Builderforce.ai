// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, renderHook, screen } from '@testing-library/react';

vi.mock('next-intl', async () => (await import('@/test/realCatalogTranslations'))
  .realCatalogIntlMock((await import('@/i18n/messages/en.json')).default as Record<string, unknown>));
vi.mock('@/components/PreviewFrame', () => ({ PreviewFrame: ({ url }: { url?: string }) => <div data-testid="frame">{url ?? ''}</div> }));
vi.mock('./usePreviewFreshness', () => ({ usePreviewFreshness: () => ({ updatedAt: null, now: 0 }) }));
vi.mock('./PreviewStatus', () => ({ PreviewStatus: () => null }));
vi.mock('./PreviewChangeToast', () => ({ PreviewChangeToast: () => null }));
const sendCommand = vi.hoisted(() => vi.fn());
vi.mock('@/lib/workspace/workspaceCommands', () => ({ sendWorkspaceCommand: sendCommand, useWorkspaceCommands: () => undefined }));

import { recordBuildFailure } from '@/lib/buildDiagnostics';
import { PreviewPane } from './PreviewPane';
import { PreviewToolbar } from './PreviewToolbar';
import { ProblemsFootItem } from './ProblemsFootItem';
import { usePreviewChrome } from './usePreviewChrome';

const edit = { armed: false, arm: vi.fn(), unresolved: false, frameRef: { current: null } } as never;
const base = { projectId: 9 as never, projectName: 'site', url: 'https://p.example/', phase: 'live' as const, runnable: true, onRestart: vi.fn(), edit, framing: 'frame' as const };

describe('usePreviewChrome', () => {
  it('keeps the same chrome object while nothing it shows changes, so a header that hosts it does not republish', () => {
    const { result, rerender } = renderHook((props: typeof base) => usePreviewChrome(props), { initialProps: base });
    const first = result.current;
    rerender({ ...base, onRestart: vi.fn(), edit: { ...(edit as object) } as never });
    expect(result.current).toBe(first);
  });
});

describe('regression: the preview toolbar lives in ONE place', () => {
  it('draws the toolbar above the preview by default (Studio)', () => {
    render(<PreviewPane {...base} step={null} />);
    expect(screen.getAllByTestId('preview-toolbar')).toHaveLength(1);
  });

  it('draws none above the preview when the host (the object panel header) owns it, and the host draws exactly one', () => {
    const Host = () => {
      const chrome = usePreviewChrome(base);
      return <><PreviewToolbar chrome={chrome} /><PreviewPane {...base} step={null} chrome={chrome} hostedToolbar /></>;
    };
    render(<Host />);
    expect(screen.getAllByTestId('preview-toolbar')).toHaveLength(1);
    expect(screen.getByTestId('frame')).toBeInTheDocument();
  });

  it('the hosted toolbar still drives the pane: Select to edit arms the editor', () => {
    const arm = vi.fn();
    const Host = () => {
      const chrome = usePreviewChrome({ ...base, edit: { ...(edit as object), arm } as never });
      return <PreviewToolbar chrome={chrome} />;
    };
    render(<Host />);
    fireEvent.click(screen.getByRole('button', { name: /visualEdit/ }));
    expect(arm).toHaveBeenCalledWith(true);
  });
});

describe('regression: Problems (n) reads the workspace\'s own source', () => {
  it('shows the count recorded for the project and opens the workspace Problems tab', () => {
    recordBuildFailure(42 as never, { source: 'build', message: 'boom', detail: 'x' });
    render(<ProblemsFootItem projectId={42 as never} />);
    const item = screen.getByRole('button', { name: /problemsCount/ });
    fireEvent.click(item);
    expect(sendCommand).toHaveBeenCalledWith(42, { type: 'showPanel', panel: 'problems' });
  });
});
