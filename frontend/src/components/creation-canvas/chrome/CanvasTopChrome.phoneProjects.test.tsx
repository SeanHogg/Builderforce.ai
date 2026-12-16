import { useEffect } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, screen, within } from '@testing-library/react';
import { CanvasSurfaceProvider } from '../canvasSurfaceContext';
import { renderWithPhase } from '../phase/testPhaseProvider';
import { CanvasTopChrome } from './CanvasTopChrome';
import { useWorldProjectSitesSink, WorldHeaderToolsProvider } from './worldHeaderTools';

vi.mock('next-intl', async () => (await import('@/test/realCatalogTranslations'))
  .realCatalogIntlMock((await import('@/i18n/messages/en.json')).default as Record<string, unknown>));
vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams(''), useRouter: () => ({ push: vi.fn() }) }));
vi.mock('@/components/navigation/useRecentBoards', () => ({ useRecentBoards: () => ({ entries: [], loading: false, failed: false }) }));
vi.mock('@/components/navigation/useNewCanvas', () => ({ useNewCanvas: () => ({ newCanvas: vi.fn() }) }));

const selectRoot = vi.fn();

/** Stands in for the World: it publishes its sites the way `usePublishProjectSites` does. */
function FakeWorldSites() {
  const sink = useWorldProjectSitesSink();
  useEffect(() => {
    sink?.({ heading: 'Sites in this project', sites: [{ rootId: 'r1', title: 'shop' }], current: 'r1', selectRoot });
    return () => sink?.(null);
  }, [sink]);
  return null;
}

function phoneChrome(worldTools: boolean, handlers: { onShare: () => void; onExit: () => void }) {
  return (
    <WorldHeaderToolsProvider>
      <CanvasSurfaceProvider value="knowledge">
        <CanvasTopChrome
          worldTools={worldTools}
          phoneViewport
          topChromeRef={() => {}}
          title="Shop"
          surface="knowledge"
          setSurface={vi.fn()}
          collapsed={false}
          roster={[]}
          share={{ available: true, disabled: false, run: handlers.onShare } as never}
          inviteMenu={null}
          boardMenu={null}
          onExitToLibrary={handlers.onExit}
          notice=""
          sessionId="s1"
        />
      </CanvasSurfaceProvider>
      <FakeWorldSites />
    </WorldHeaderToolsProvider>
  );
}

const pickerName = 'Switch app (current: Shop)';

describe('CanvasTopChrome — the World\'s project picker on a phone', () => {
  it('regression: on a phone with the World on screen the project picker sits in the app bar and lists sites, Share and Back', () => {
    const onShare = vi.fn();
    const onExit = vi.fn();
    renderWithPhase(phoneChrome(true, { onShare, onExit }), { phase: 'idea', signals: {} });
    const bar = screen.getByTestId('canvas-app-bar');
    const trigger = within(bar).getByRole('button', { name: pickerName });
    // ONE picker: the desktop header (and its picker) is not mounted on a phone.
    expect(screen.getAllByRole('button', { name: pickerName })).toHaveLength(1);
    // Compact: the app bar already shows the title, so the trigger does not repeat it.
    expect(trigger).not.toHaveTextContent('Shop');
    fireEvent.click(trigger);
    const menu = screen.getByRole('dialog', { name: pickerName });
    expect(within(within(menu).getByTestId('project-switcher-sites')).getByRole('button', { name: 'shop' })).toBeInTheDocument();
    fireEvent.click(within(menu).getByTestId('project-switcher-share'));
    expect(onShare).toHaveBeenCalledTimes(1);
    fireEvent.click(trigger);
    fireEvent.click(within(screen.getByRole('dialog', { name: pickerName })).getByRole('button', { name: 'Back to your library' }));
    expect(onExit).toHaveBeenCalledTimes(1);
  });

  it('regression: on a phone off the World there is no project picker in the app bar', () => {
    renderWithPhase(phoneChrome(false, { onShare: vi.fn(), onExit: vi.fn() }), { phase: 'idea', signals: {} });
    expect(screen.queryByRole('button', { name: pickerName })).toBeNull();
    expect(screen.queryByTestId('project-switcher-compact')).toBeNull();
  });
});
